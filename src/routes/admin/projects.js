import { Router } from 'express';
import { z } from 'zod';
import { Project } from '../../models/Project.js';
import { Lot } from '../../models/Lot.js';
import { Lead } from '../../models/Lead.js';
import { Buyer } from '../../models/Buyer.js';
import { Update } from '../../models/Update.js';
import {
  PROJECT_GROUPS, PROJECT_TYPES, PROJECT_PHASES, OFFER_MODES, LOT_STATUSES, LOT_TYPOLOGIES, STEP_STATUSES, DEFAULT_STEPS,
} from '../../data/constants.js';
import { asyncHandler, HttpError, assertId, paging, escapeRegex } from '../../utils/http.js';
import { validate } from '../../middleware/validate.js';
import { requirePermission } from '../../middleware/auth.js';
import { adminMedia, wrapUpload } from '../../middleware/upload.js';
import { uploadFiles, deleteMedia } from '../../services/media.js';
import { audit } from '../../services/audit.js';
import { lotSummary } from '../../services/serialize.js';
import { sendEmail, clientWhatsapp, updateMessage, spaceUrl } from '../../services/notify.js';

const router = Router();

const i18n = z.object({ fr: z.string().trim().max(8000).optional().default(''), en: z.string().trim().max(8000).optional().default('') });
const n = z.number().min(0).max(1e12).nullable().optional();
const spec = z.object({ label: z.string().trim().max(80), value: z.string().trim().max(200) });

const projectSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,90}$/, 'Adresse : lettres minuscules, chiffres et tirets'),
  code: z.string().trim().toUpperCase().max(12).optional(),
  group: z.enum(PROJECT_GROUPS),
  type: z.enum(PROJECT_TYPES),
  phase: z.enum(PROJECT_PHASES).nullable().optional(),
  title: i18n,
  labels: z.object({
    typeLabel: z.string().trim().max(60).optional(),
    badge: z.string().trim().max(60).optional(),
    categoryBadge: z.string().trim().max(60).optional(),
    statuts: z.array(z.string().trim().max(60)).max(10).optional(),
  }).optional(),
  location: z.string().trim().max(160).optional(),
  district: z.string().trim().max(80).optional(),
  city: z.string().trim().max(80).optional(),
  geo: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable().optional(),
  summary: i18n.optional(),
  description: i18n.optional(),
  features: z.array(i18n).max(30).optional(),
  specs: z.array(spec).max(30).optional(),
  amenities: z.array(z.string().trim().max(60)).max(40).optional(),
  offer: z.object({
    modes: z.array(z.enum(OFFER_MODES)).max(3).optional(),
    priceFrom: n,
    priceText: z.string().trim().max(80).optional(),
    priceNote: z.string().trim().max(80).optional(),
    deliveryDate: z.string().trim().max(40).optional(),
  }).optional(),
  videoTour: z.union([z.literal(''), z.string().trim().url().max(400)]).optional(),
  editorial: z.object({
    buildingType: z.string().max(160).optional(),
    statusText: z.string().max(80).optional(),
    introTitle: z.string().max(200).optional(),
    paragraphs: z.array(z.string().max(4000)).max(20).optional(),
    specsList: z.array(spec).max(30).optional(),
    faq: z.array(z.object({ question: z.string().trim().max(300), answer: z.string().trim().max(3000) })).max(20).optional(),
  }).optional(),
  seo: z.object({ title: z.string().trim().max(120).optional(), description: z.string().trim().max(300).optional(), legacySlug: z.string().trim().max(90).optional() }).optional(),
  published: z.boolean().optional(),
  featured: z.boolean().optional(),
  order: z.number().int().min(0).max(100000).optional(),
});

async function getProject(id) {
  const p = await Project.findById(assertId(id));
  if (!p) throw new HttpError(404, 'Projet introuvable');
  return p;
}

// ================= Projets =================

router.get('/', requirePermission('dashboard'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query, { defaultLimit: 50, maxLimit: 100 });
  const q = {};
  if (PROJECT_GROUPS.includes(req.query.group)) q.group = req.query.group;
  if (req.query.published === '1') q.published = true;
  if (req.query.published === '0') q.published = false;
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(String(req.query.q).slice(0, 60)), 'i');
    q.$or = [{ slug: rx }, { 'title.fr': rx }, { location: rx }];
  }
  const [items, total] = await Promise.all([
    Project.find(q).sort({ order: 1, createdAt: -1 }).skip(skip).limit(limit).select('-editorial -description').lean(),
    Project.countDocuments(q),
  ]);
  const ids = items.map((p) => p._id);
  const [lots, buyers] = await Promise.all([
    Lot.find({ project: { $in: ids } }).select('project status price priceOnRequest').lean(),
    Buyer.aggregate([{ $match: { project: { $in: ids } } }, { $group: { _id: '$project', n: { $sum: 1 } } }]),
  ]);
  const lotsBy = {};
  for (const l of lots) (lotsBy[String(l.project)] ||= []).push(l);
  const buyersBy = Object.fromEntries(buyers.map((b) => [String(b._id), b.n]));
  res.json({
    items: items.map((p) => ({ ...p, mediaCount: p.media?.length || 0, cover: p.media?.find((m) => m.type === 'image') || null, media: undefined, lots: lotSummary(lotsBy[String(p._id)]), buyers: buyersBy[String(p._id)] || 0 })),
    total, page, pages: Math.ceil(total / limit),
  });
}));

router.get('/:id', requirePermission('dashboard'), asyncHandler(async (req, res) => {
  const p = await Project.findById(assertId(req.params.id)).lean();
  if (!p) throw new HttpError(404, 'Projet introuvable');
  const [lots, updates, buyers, leads] = await Promise.all([
    Lot.find({ project: p._id }).sort({ floor: -1, ref: 1 }).populate('buyer', 'name ref').lean(),
    Update.find({ project: p._id }).sort({ publishedAt: -1 }).limit(50).lean(),
    Buyer.find({ project: p._id }).select('ref name phone lot lastLoginAt active').lean(),
    Lead.find({ project: p._id }).sort({ createdAt: -1 }).limit(20).select('ref name type status createdAt lotRef').lean(),
  ]);
  res.json({ project: p, lots, lotSummary: lotSummary(lots), updates, buyers, leads });
}));

router.post('/', requirePermission('projects'), validate(projectSchema), asyncHandler(async (req, res) => {
  const data = { ...req.body };
  if (!data.title?.fr) throw new HttpError(400, 'Le titre en français est requis');
  if (data.group === 'programme' || data.phase === 'en_cours') data.steps = DEFAULT_STEPS.map((s) => ({ ...s, status: 'a_venir' }));
  const p = await Project.create({ ...data, createdBy: req.user._id, published: data.published ?? false });
  await audit(req, 'projet_cree', 'Project', p._id, p.title.fr);
  res.status(201).json({ project: p });
}));

router.put('/:id', requirePermission('projects'), validate(projectSchema.partial()), asyncHandler(async (req, res) => {
  const p = await getProject(req.params.id);
  const wasPublished = p.published;
  Object.assign(p, req.body);
  if (p.published && !p.title?.fr) throw new HttpError(400, 'Le titre en français est requis pour publier');
  await p.save();
  await audit(req, p.published !== wasPublished ? (p.published ? 'projet_publie' : 'projet_masque') : 'projet_modifie', 'Project', p._id, p.title.fr);
  res.json({ project: p });
}));

// Masquer (par défaut) ou supprimer définitivement (super-administrateur, projet sans lots ni acquéreurs)
router.delete('/:id', requirePermission('projects'), asyncHandler(async (req, res) => {
  const p = await getProject(req.params.id);
  if (req.query.permanent === '1') {
    if (req.user.role !== 'superadmin') throw new HttpError(403, 'Seul le super-administrateur peut supprimer définitivement');
    if (p.published) throw new HttpError(400, 'Masquez d’abord le projet');
    if ((await Lot.exists({ project: p._id })) || (await Buyer.exists({ project: p._id }))) throw new HttpError(400, 'Ce projet a des lots ou des acquéreurs : masquez-le plutôt');
    for (const m of p.media) await deleteMedia(m);
    await Update.deleteMany({ project: p._id });
    await p.deleteOne();
    await audit(req, 'projet_supprime', 'Project', p._id, p.title.fr);
    return res.json({ ok: true });
  }
  p.published = false;
  await p.save();
  await audit(req, 'projet_masque', 'Project', p._id, p.title.fr);
  res.json({ project: p });
}));

// ----- Médias du projet (Cloudinary) -----

router.post('/:id/media', requirePermission('projects'), wrapUpload(adminMedia), asyncHandler(async (req, res) => {
  const p = await getProject(req.params.id);
  if (!req.files?.length) throw new HttpError(400, 'Aucun fichier reçu');
  if (p.media.length + req.files.length > 300) throw new HttpError(400, '300 médias maximum par projet');
  const uploaded = await uploadFiles(req.files, `projets/${p.slug}`);
  p.media.push(...uploaded);
  await p.save();
  await audit(req, 'medias_ajoutes', 'Project', p._id, `${uploaded.length} fichier(s) · ${p.title.fr}`);
  res.status(201).json({ media: p.media });
}));

router.put('/:id/media', requirePermission('projects'), validate(z.object({
  order: z.array(z.string()).max(300).optional(),
  captions: z.record(z.string(), z.string().max(200)).optional(),
})), asyncHandler(async (req, res) => {
  const p = await getProject(req.params.id);
  if (req.body.captions) for (const m of p.media) if (req.body.captions[m._id]) m.caption = req.body.captions[m._id];
  if (req.body.order) {
    const pos = Object.fromEntries(req.body.order.map((id, i) => [id, i]));
    p.media.sort((a, b) => (pos[a._id] ?? 9999) - (pos[b._id] ?? 9999));
  }
  await p.save();
  res.json({ media: p.media });
}));

router.delete('/:id/media/:mediaId', requirePermission('projects'), asyncHandler(async (req, res) => {
  const p = await getProject(req.params.id);
  const m = p.media.id(req.params.mediaId);
  if (!m) throw new HttpError(404, 'Média introuvable');
  await deleteMedia(m);
  m.deleteOne();
  await p.save();
  await audit(req, 'media_supprime', 'Project', p._id, p.title.fr);
  res.json({ media: p.media });
}));

// ================= Lots =================

const lotSchema = z.object({
  ref: z.string().trim().toUpperCase().min(1).max(30),
  floor: z.number().int().min(-3).max(60).optional(),
  typology: z.enum(LOT_TYPOLOGIES).optional(),
  surface: n,
  rooms: z.number().int().min(0).max(50).nullable().optional(),
  bedrooms: z.number().int().min(0).max(50).nullable().optional(),
  bathrooms: z.number().int().min(0).max(50).nullable().optional(),
  orientation: z.string().trim().max(60).optional(),
  features: z.array(z.string().trim().max(60)).max(20).optional(),
  price: n,
  priceOnRequest: z.boolean().optional(),
  rentPerMonth: n,
  status: z.enum(LOT_STATUSES).optional(),
  note: z.string().trim().max(500).optional(),
});

router.get('/:id/lots', requirePermission('dashboard'), asyncHandler(async (req, res) => {
  const p = await getProject(req.params.id);
  const lots = await Lot.find({ project: p._id }).sort({ floor: -1, ref: 1 }).populate('buyer', 'name ref').lean();
  res.json({ lots, summary: lotSummary(lots) });
}));

router.post('/:id/lots', requirePermission('lots'), validate(lotSchema), asyncHandler(async (req, res) => {
  const p = await getProject(req.params.id);
  const lot = await Lot.create({ ...req.body, project: p._id, statusChangedAt: new Date() });
  await audit(req, 'lot_cree', 'Lot', lot._id, `${p.title.fr} · lot ${lot.ref}`);
  res.status(201).json({ lot });
}));

// Création rapide d'un immeuble : les mêmes lots répétés sur plusieurs étages (ex. A, B, C, D de R+1 à R+8)
router.post('/:id/lots/bulk', requirePermission('lots'), validate(z.object({
  floorFrom: z.number().int().min(-3).max(60),
  floorTo: z.number().int().min(-3).max(60),
  perFloor: z.array(z.object({
    suffix: z.string().trim().toUpperCase().min(1).max(6),
    typology: z.enum(LOT_TYPOLOGIES),
    surface: n,
    bedrooms: z.number().int().min(0).max(50).nullable().optional(),
    price: n,
  })).min(1).max(20),
})), asyncHandler(async (req, res) => {
  const p = await getProject(req.params.id);
  const { floorFrom, floorTo, perFloor } = req.body;
  if (floorTo < floorFrom) throw new HttpError(400, 'L’étage de fin doit être après l’étage de début');
  if ((floorTo - floorFrom + 1) * perFloor.length > 400) throw new HttpError(400, '400 lots maximum à la fois');
  const existing = new Set((await Lot.find({ project: p._id }).select('ref').lean()).map((l) => l.ref));
  const docs = [];
  for (let f = floorFrom; f <= floorTo; f += 1) {
    for (const x of perFloor) {
      const ref = `${f === 0 ? 'RDC' : f}${x.suffix}`;
      if (!existing.has(ref)) docs.push({ project: p._id, ref, floor: f, typology: x.typology, surface: x.surface ?? null, bedrooms: x.bedrooms ?? null, price: x.price ?? null, priceOnRequest: x.price == null, statusChangedAt: new Date() });
    }
  }
  if (docs.length) await Lot.insertMany(docs);
  await audit(req, 'lots_crees', 'Project', p._id, `${docs.length} lot(s) · ${p.title.fr}`);
  res.status(201).json({ created: docs.length, skipped: (floorTo - floorFrom + 1) * perFloor.length - docs.length });
}));

router.put('/:id/lots/:lotId', requirePermission('lots'), validate(lotSchema.partial()), asyncHandler(async (req, res) => {
  const lot = await Lot.findOne({ _id: assertId(req.params.lotId), project: assertId(req.params.id) });
  if (!lot) throw new HttpError(404, 'Lot introuvable');
  const before = lot.status;
  Object.assign(lot, req.body);
  if (req.body.status && req.body.status !== before) lot.statusChangedAt = new Date();
  await lot.save();
  await audit(req, before !== lot.status ? 'lot_statut' : 'lot_modifie', 'Lot', lot._id, `Lot ${lot.ref}${before !== lot.status ? ` : ${before} → ${lot.status}` : ''}`);
  res.json({ lot });
}));

router.delete('/:id/lots/:lotId', requirePermission('lots'), asyncHandler(async (req, res) => {
  const lot = await Lot.findOne({ _id: assertId(req.params.lotId), project: assertId(req.params.id) });
  if (!lot) throw new HttpError(404, 'Lot introuvable');
  if (lot.buyer || (await Buyer.exists({ lot: lot._id }))) throw new HttpError(400, 'Ce lot est attribué à un acquéreur');
  if (lot.plan?.publicId) await deleteMedia(lot.plan);
  await lot.deleteOne();
  await audit(req, 'lot_supprime', 'Lot', lot._id, `Lot ${lot.ref}`);
  res.json({ ok: true });
}));

router.post('/:id/lots/:lotId/plan', requirePermission('lots'), wrapUpload(adminMedia), asyncHandler(async (req, res) => {
  const lot = await Lot.findOne({ _id: assertId(req.params.lotId), project: assertId(req.params.id) });
  if (!lot) throw new HttpError(404, 'Lot introuvable');
  const file = req.files?.find((f) => f.mimetype.startsWith('image/'));
  if (!file) throw new HttpError(400, 'Envoyez une image du plan');
  const [up] = await uploadFiles([file], 'plans');
  if (lot.plan?.publicId) await deleteMedia(lot.plan);
  lot.plan = up;
  await lot.save();
  res.json({ lot });
}));

// ================= Chantier : étapes, avancement, mises à jour =================

router.put('/:id/steps', requirePermission('chantiers'), validate(z.object({
  progress: z.number().int().min(0).max(100).optional(),
  steps: z.array(z.object({
    key: z.string().trim().min(1).max(40),
    title: i18n,
    status: z.enum(STEP_STATUSES),
    date: z.coerce.date().nullable().optional(),
  })).max(30).optional(),
})), asyncHandler(async (req, res) => {
  const p = await getProject(req.params.id);
  if (req.body.steps) p.steps = req.body.steps;
  if (req.body.progress !== undefined) p.progress = req.body.progress;
  await p.save();
  await audit(req, 'chantier_modifie', 'Project', p._id, `${p.title.fr} · ${p.progress} %`);
  res.json({ steps: p.steps, progress: p.progress });
}));

function notifyList(buyers, update, project) {
  return buyers.map((b) => ({
    id: b._id,
    ref: b.ref,
    name: b.name,
    phone: b.phone,
    email: b.email,
    whatsapp: clientWhatsapp(b.phone, updateMessage(b, update, project.title?.[b.lang] || project.title?.fr, b.lang)),
    sent: (update.notified?.whatsappSent || []).some((x) => String(x) === String(b._id)),
  }));
}

router.get('/:id/updates', requirePermission('dashboard'), asyncHandler(async (req, res) => {
  const p = await getProject(req.params.id);
  const updates = await Update.find({ project: p._id }).sort({ publishedAt: -1 }).lean();
  res.json({ updates });
}));

// Publication d'une étape : photos et vidéos, avancement, acquéreurs prévenus (e-mail automatique si Brevo est configuré, WhatsApp en un clic)
router.post('/:id/updates', requirePermission('chantiers'), wrapUpload(adminMedia), asyncHandler(async (req, res) => {
  const p = await getProject(req.params.id);
  const parsed = z.object({
    titleFr: z.string().trim().min(2, 'Titre requis').max(160),
    titleEn: z.string().trim().max(160).optional().default(''),
    messageFr: z.string().trim().max(3000).optional().default(''),
    messageEn: z.string().trim().max(3000).optional().default(''),
    stepKey: z.string().trim().max(40).optional().default(''),
    stepStatus: z.enum(STEP_STATUSES).optional(),
    progress: z.preprocess((v) => (v === '' || v == null ? undefined : Number(v)), z.number().int().min(0).max(100).optional()),
    visibility: z.enum(['public', 'acquereurs']).optional().default('public'),
    sendEmail: z.preprocess((v) => (v === undefined || v === '' ? undefined : v === true || v === 'true' || v === '1'), z.boolean().optional()).default(true),
  }).safeParse(req.body || {});
  if (!parsed.success) throw new HttpError(400, 'Données invalides', parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  const d = parsed.data;
  const media = req.files?.length ? await uploadFiles(req.files, `chantiers/${p.slug}`) : [];
  const now = new Date();
  for (const m of media) m.takenAt = now;
  const update = await Update.create({
    project: p._id, title: { fr: d.titleFr, en: d.titleEn }, message: { fr: d.messageFr, en: d.messageEn }, stepKey: d.stepKey,
    progress: d.progress ?? null, media, visibility: d.visibility, author: req.user._id, authorName: req.user.name,
  });
  // L'avancement et l'étape du projet suivent automatiquement
  if (d.progress !== undefined) p.progress = d.progress;
  if (d.stepKey) {
    const step = p.steps.find((s) => s.key === d.stepKey);
    if (step) {
      step.status = d.stepStatus || 'en_cours';
      if (step.status === 'termine' && !step.date) step.date = now;
      // Les étapes précédentes sont terminées
      const idx = p.steps.indexOf(step);
      p.steps.forEach((s, i) => { if (i < idx && s.status !== 'termine') { s.status = 'termine'; s.date = s.date || now; } });
    }
  }
  await p.save();

  const buyers = await Buyer.find({ project: p._id, active: true }).lean();
  let emailed = 0;
  if (d.sendEmail) {
    for (const b of buyers) {
      if (!b.email) continue;
      const title = p.title?.[b.lang] || p.title?.fr;
      const ok = await sendEmail({
        to: b.email, name: b.name,
        subject: b.lang === 'en' ? `${title}: new site update` : `${title} : nouvelle étape de votre chantier`,
        text: `${updateMessage(b, update, title, b.lang)}\n\n${spaceUrl()}`,
      });
      if (ok) emailed += 1;
    }
    if (emailed) { update.notified.email = emailed; await update.save(); }
  }
  await audit(req, 'chantier_mise_a_jour', 'Project', p._id, `${p.title.fr} · ${d.titleFr}${d.progress !== undefined ? ` · ${d.progress} %` : ''}`);
  res.status(201).json({ update, emailed, notify: notifyList(buyers, update, p) });
}));

router.get('/:id/updates/:updateId/notify', requirePermission('chantiers'), asyncHandler(async (req, res) => {
  const p = await getProject(req.params.id);
  const update = await Update.findOne({ _id: assertId(req.params.updateId), project: p._id });
  if (!update) throw new HttpError(404, 'Mise à jour introuvable');
  const buyers = await Buyer.find({ project: p._id, active: true }).lean();
  res.json({ notify: notifyList(buyers, update, p), emailed: update.notified.email });
}));

// L'équipe a envoyé le message WhatsApp à cet acquéreur
router.post('/:id/updates/:updateId/notify/:buyerId', requirePermission('chantiers'), asyncHandler(async (req, res) => {
  const update = await Update.findOne({ _id: assertId(req.params.updateId), project: assertId(req.params.id) });
  if (!update) throw new HttpError(404, 'Mise à jour introuvable');
  await Update.updateOne({ _id: update._id }, { $addToSet: { 'notified.whatsappSent': assertId(req.params.buyerId) } });
  res.json({ ok: true });
}));

router.delete('/:id/updates/:updateId', requirePermission('chantiers'), asyncHandler(async (req, res) => {
  const update = await Update.findOne({ _id: assertId(req.params.updateId), project: assertId(req.params.id) });
  if (!update) throw new HttpError(404, 'Mise à jour introuvable');
  for (const m of update.media) await deleteMedia(m);
  await update.deleteOne();
  await audit(req, 'chantier_mise_a_jour_supprimee', 'Update', update._id);
  res.json({ ok: true });
}));


export default router;
