import { Router } from 'express';
import { z } from 'zod';
import { Buyer } from '../../models/Buyer.js';
import { Project } from '../../models/Project.js';
import { Lot } from '../../models/Lot.js';
import { Lead } from '../../models/Lead.js';
import { DOCUMENT_KINDS } from '../../data/constants.js';
import { asyncHandler, HttpError, assertId, paging, escapeRegex } from '../../utils/http.js';
import { validate } from '../../middleware/validate.js';
import { adminDocuments, wrapUpload } from '../../middleware/upload.js';
import { audit } from '../../services/audit.js';
import { nextRef } from '../../services/refs.js';
import { uploadPrivateDocument, privateDownloadUrl, deletePrivateDocument } from '../../services/media.js';
import { sendEmail, emailReady, clientWhatsapp, accessMessage } from '../../services/notify.js';

// Acquéreurs et accès à l'espace « Mon chantier »
const router = Router();

// Sans valeurs par défaut : une modification partielle ne doit rien effacer
const buyerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(40).regex(/^[+0-9 ().-]+$/, 'Numéro invalide'),
  email: z.union([z.literal(''), z.string().trim().email('E-mail invalide').max(160)]).optional(),
  country: z.string().trim().max(80).optional(),
  lang: z.enum(['fr', 'en']).optional(),
  projectId: z.string(),
  lotId: z.string().nullable().optional(),
  leadId: z.string().nullable().optional(),
  payments: z.object({
    total: z.number().int().min(0).max(1000).optional(),
    paid: z.number().int().min(0).max(1000).optional(),
    nextDueDate: z.coerce.date().nullable().optional(),
    note: z.string().trim().max(300).optional(),
  }).optional(),
  sendAccessByEmail: z.boolean().optional(),
});

async function attachLot(buyer, lotId) {
  if (!lotId) {
    if (buyer.lot) await Lot.updateOne({ _id: buyer.lot, buyer: buyer._id }, { $set: { buyer: null } });
    buyer.lot = null;
    return;
  }
  const lot = await Lot.findOne({ _id: assertId(lotId), project: buyer.project });
  if (!lot) throw new HttpError(400, 'Ce lot n’appartient pas au projet choisi');
  if (lot.buyer && String(lot.buyer) !== String(buyer._id)) throw new HttpError(400, `Le lot ${lot.ref} est déjà attribué à un autre acquéreur`);
  if (buyer.lot && String(buyer.lot) !== String(lot._id)) await Lot.updateOne({ _id: buyer.lot, buyer: buyer._id }, { $set: { buyer: null } });
  lot.buyer = buyer._id;
  if (lot.status === 'disponible' || lot.status === 'option') { lot.status = 'reserve'; lot.statusChangedAt = new Date(); }
  await lot.save();
  buyer.lot = lot._id;
}

// Code personnel : créé automatiquement, montré une seule fois à l'équipe, envoyé par WhatsApp (clic) et par e-mail (si configuré)
async function deliverAccess(buyer, code, sendByEmail) {
  const project = await Project.findById(buyer.project).select('title').lean();
  const title = project?.title?.[buyer.lang] || project?.title?.fr || '';
  const text = accessMessage(buyer, code, title, buyer.lang);
  let emailed = false;
  if (sendByEmail && buyer.email) {
    emailed = await sendEmail({ to: buyer.email, name: buyer.name, subject: buyer.lang === 'en' ? 'Your Lasarre Immo buyer area' : 'Votre espace acquéreur Lasarre Immo', text });
  }
  return { code, emailed, whatsapp: clientWhatsapp(buyer.phone, text) };
}

router.get('/', asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query, { defaultLimit: 25 });
  const q = {};
  if (req.query.project) q.project = assertId(req.query.project);
  if (req.query.active === '0') q.active = false;
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(String(req.query.q).slice(0, 60)), 'i');
    q.$or = [{ ref: rx }, { name: rx }, { phone: rx }, { email: rx }];
  }
  const [items, total] = await Promise.all([
    Buyer.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('project', 'title slug progress').populate('lot', 'ref typology floor').lean(),
    Buyer.countDocuments(q),
  ]);
  res.json({ items: items.map((b) => ({ ...b, documents: b.documents?.length || 0 })), total, page, pages: Math.ceil(total / limit), emailReady: emailReady() });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const buyer = await Buyer.findById(assertId(req.params.id)).select('+logins').populate('project', 'title slug progress steps').populate('lot').lean();
  if (!buyer) throw new HttpError(404, 'Acquéreur introuvable');
  res.json({ buyer: { ...buyer, logins: (buyer.logins || []).slice().reverse() }, emailReady: emailReady() });
}));

router.post('/', validate(buyerSchema), asyncHandler(async (req, res) => {
  const { projectId, lotId, leadId, sendAccessByEmail, ...data } = req.body;
  const project = await Project.findById(assertId(projectId));
  if (!project) throw new HttpError(400, 'Projet introuvable');
  const buyer = new Buyer({ ...data, project: project._id, ref: await nextRef('buyer'), lead: leadId ? assertId(leadId) : null });
  const code = await buyer.setCode();
  await buyer.save();
  try {
    await attachLot(buyer, lotId);
    await buyer.save();
  } catch (err) {
    await buyer.deleteOne();
    throw err;
  }
  if (buyer.lead) await Lead.updateOne({ _id: buyer.lead }, { $set: { status: 'reserve' } });
  await audit(req, 'acquereur_cree', 'Buyer', buyer._id, `${buyer.ref} · ${buyer.name}`);
  res.status(201).json({ buyer, access: await deliverAccess(buyer, code, sendAccessByEmail !== false) });
}));

router.put('/:id', validate(buyerSchema.partial().omit({ sendAccessByEmail: true }).extend({ active: z.boolean().optional() })), asyncHandler(async (req, res) => {
  const buyer = await Buyer.findById(assertId(req.params.id));
  if (!buyer) throw new HttpError(404, 'Acquéreur introuvable');
  const { projectId, lotId, leadId, active, payments, ...data } = req.body;
  void leadId;
  Object.assign(buyer, data);
  if (payments) buyer.payments = { ...(buyer.payments?.toObject?.() || {}), ...payments };
  if (projectId && String(projectId) !== String(buyer.project)) {
    if (!(await Project.exists({ _id: assertId(projectId) }))) throw new HttpError(400, 'Projet introuvable');
    await attachLot(buyer, null);
    buyer.project = projectId;
  }
  if (lotId !== undefined) await attachLot(buyer, lotId);
  if (active !== undefined && active !== buyer.active) {
    buyer.active = active;
    if (!active) buyer.codeVersion += 1; // l'accès est coupé tout de suite
    await audit(req, active ? 'acquereur_reactive' : 'acquereur_bloque', 'Buyer', buyer._id, buyer.ref);
  }
  await buyer.save();
  await audit(req, 'acquereur_modifie', 'Buyer', buyer._id, buyer.ref);
  res.json({ buyer });
}));

// Nouveau code personnel (code perdu ou à changer) : l'ancien ne fonctionne plus immédiatement
router.post('/:id/code', validate(z.object({ sendByEmail: z.boolean().optional().default(true) })), asyncHandler(async (req, res) => {
  const buyer = await Buyer.findById(assertId(req.params.id));
  if (!buyer) throw new HttpError(404, 'Acquéreur introuvable');
  const code = await buyer.setCode();
  await buyer.save();
  await audit(req, 'acquereur_nouveau_code', 'Buyer', buyer._id, buyer.ref);
  res.json({ access: await deliverAccess(buyer, code, req.body.sendByEmail) });
}));

// ----- Documents privés -----

router.post('/:id/documents', wrapUpload(adminDocuments), asyncHandler(async (req, res) => {
  const buyer = await Buyer.findById(assertId(req.params.id));
  if (!buyer) throw new HttpError(404, 'Acquéreur introuvable');
  if (!req.files?.length) throw new HttpError(400, 'Aucun fichier reçu');
  const kind = DOCUMENT_KINDS.includes(req.body?.kind) ? req.body.kind : 'autre';
  const baseTitle = String(req.body?.title || '').trim().slice(0, 140);
  for (const [i, file] of req.files.entries()) {
    const up = await uploadPrivateDocument(file, `acquereurs/${buyer.ref}`);
    buyer.documents.push({ ...up, kind, title: baseTitle ? (req.files.length > 1 ? `${baseTitle} (${i + 1})` : baseTitle) : String(file.originalname || 'Document').slice(0, 140), uploadedBy: req.user.name });
  }
  await buyer.save();
  await audit(req, 'documents_ajoutes', 'Buyer', buyer._id, `${req.files.length} document(s) · ${buyer.ref}`);
  res.status(201).json({ documents: buyer.documents });
}));

router.get('/:id/documents/:docId', asyncHandler(async (req, res) => {
  const buyer = await Buyer.findById(assertId(req.params.id));
  const doc = buyer?.documents.id(assertId(req.params.docId));
  if (!doc) throw new HttpError(404, 'Document introuvable');
  res.json({ url: privateDownloadUrl(doc) });
}));

router.delete('/:id/documents/:docId', asyncHandler(async (req, res) => {
  const buyer = await Buyer.findById(assertId(req.params.id));
  const doc = buyer?.documents.id(assertId(req.params.docId));
  if (!doc) throw new HttpError(404, 'Document introuvable');
  await deletePrivateDocument(doc);
  doc.deleteOne();
  await buyer.save();
  await audit(req, 'document_supprime', 'Buyer', buyer._id, buyer.ref);
  res.json({ documents: buyer.documents });
}));

router.post('/:id/notes', validate(z.object({ text: z.string().trim().min(1).max(2000) })), asyncHandler(async (req, res) => {
  const buyer = await Buyer.findById(assertId(req.params.id));
  if (!buyer) throw new HttpError(404, 'Acquéreur introuvable');
  buyer.notes.push({ text: req.body.text, by: req.user._id, byName: req.user.name });
  await buyer.save();
  res.status(201).json({ notes: buyer.notes });
}));

export default router;
