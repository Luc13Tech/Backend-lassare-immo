import { Router } from 'express';
import { z } from 'zod';
import { Lead } from '../../models/Lead.js';
import { Project } from '../../models/Project.js';
import { Lot } from '../../models/Lot.js';
import { User } from '../../models/User.js';
import { LEAD_TYPES, LEAD_SOURCES, LEAD_STATUSES, LEAD_OPEN_STATUSES, LEAD_INTERESTS, VISIT_MODES, VISIT_STATUSES } from '../../data/constants.js';
import { asyncHandler, HttpError, assertId, paging, escapeRegex } from '../../utils/http.js';
import { validate } from '../../middleware/validate.js';
import { audit } from '../../services/audit.js';
import { getSettings, whatsappLink } from '../../services/settings.js';
import { clientWhatsapp } from '../../services/notify.js';
import { leadWhatsappText, leadReplyText } from '../../services/leadMessage.js';
import { privateDownloadUrl } from '../../services/media.js';
import { nextRef } from '../../services/refs.js';

// Prospects et visites : toutes les demandes au même endroit
const router = Router();

router.get('/', asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query, { defaultLimit: 25 });
  const settings = await getSettings();
  const q = {};
  if (LEAD_STATUSES.includes(req.query.status)) q.status = req.query.status;
  if (req.query.status === 'ouverts') q.status = { $in: LEAD_OPEN_STATUSES };
  if (LEAD_TYPES.includes(req.query.type)) q.type = req.query.type;
  if (LEAD_SOURCES.includes(req.query.source)) q.source = req.query.source;
  if (LEAD_INTERESTS.includes(req.query.interest)) q.interest = req.query.interest;
  if (req.query.project) q.project = assertId(req.query.project);
  if (req.query.assigned === 'me') q.assignedTo = req.user._id;
  if (req.query.overdue === '1') {
    q.status = 'nouveau';
    q.createdAt = { $lt: new Date(Date.now() - (settings.followUpHours || 24) * 3600000) };
  }
  if (req.query.reminders === '1') q.nextActionAt = { $lte: new Date(Date.now() + 86400000) };
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(String(req.query.q).slice(0, 60)), 'i');
    q.$or = [{ ref: rx }, { name: rx }, { phone: rx }, { email: rx }, { lotRef: rx }];
  }
  const [items, total, counts] = await Promise.all([
    Lead.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .populate('project', 'title slug').populate('assignedTo', 'name').lean(),
    Lead.countDocuments(q),
    Lead.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  res.json({ items, total, page, pages: Math.ceil(total / limit), counts: Object.fromEntries(counts.map((c) => [c._id, c.n])) });
}));

// Agenda des visites
router.get('/visits', asyncHandler(async (req, res) => {
  const from = req.query.from ? new Date(String(req.query.from)) : new Date(Date.now() - 7 * 86400000);
  const to = req.query.to ? new Date(String(req.query.to)) : new Date(Date.now() + 60 * 86400000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new HttpError(400, 'Dates invalides');
  const items = await Lead.find({ 'visit.date': { $gte: from, $lte: to }, 'visit.status': { $ne: 'annulee' } })
    .sort({ 'visit.date': 1 }).populate('project', 'title slug').populate('assignedTo', 'name').lean();
  const unscheduled = await Lead.find({ type: 'visite', 'visit.date': null, status: { $in: LEAD_OPEN_STATUSES } }).sort({ createdAt: -1 }).limit(50).populate('project', 'title slug').lean();
  res.json({ items, unscheduled });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const lead = await Lead.findById(assertId(req.params.id)).populate('project', 'title slug location').populate('lot').populate('assignedTo', 'name').lean();
  if (!lead) throw new HttpError(404, 'Demande introuvable');
  const settings = await getSettings();
  const history = lead.phone ? await Lead.find({ phone: lead.phone, _id: { $ne: lead._id } }).sort({ createdAt: -1 }).limit(10).select('ref type status createdAt projectSlug').lean() : [];
  res.json({
    lead,
    history,
    replyWhatsapp: clientWhatsapp(lead.phone, leadReplyText(lead, { project: lead.project, senderName: settings.brand || 'Lasarre Immo' })),
    forwardWhatsapp: whatsappLink(settings.whatsappNumber, leadWhatsappText(lead, { project: lead.project, lot: lead.lot })),
  });
}));

const updateSchema = z.object({
  status: z.enum(LEAD_STATUSES).optional(),
  interest: z.enum(LEAD_INTERESTS).nullable().optional(),
  assignedTo: z.string().nullable().optional(),
  nextActionAt: z.coerce.date().nullable().optional(),
  visit: z.object({
    date: z.coerce.date().nullable().optional(),
    slot: z.string().trim().max(40).optional(),
    mode: z.enum(VISIT_MODES).nullable().optional(),
    status: z.enum(VISIT_STATUSES).nullable().optional(),
  }).optional(),
});

router.put('/:id', validate(updateSchema), asyncHandler(async (req, res) => {
  const lead = await Lead.findById(assertId(req.params.id));
  if (!lead) throw new HttpError(404, 'Demande introuvable');
  const b = req.body;
  const changes = [];
  if (b.status && b.status !== lead.status) {
    changes.push(`${lead.status} → ${b.status}`);
    lead.status = b.status;
    if (b.status !== 'nouveau' && !lead.contactedAt) lead.contactedAt = new Date();
  }
  if (b.interest !== undefined) lead.interest = b.interest;
  if (b.nextActionAt !== undefined) lead.nextActionAt = b.nextActionAt;
  if (b.assignedTo !== undefined) {
    if (b.assignedTo && !(await User.exists({ _id: assertId(b.assignedTo), active: true }))) throw new HttpError(400, 'Membre de l’équipe introuvable');
    lead.assignedTo = b.assignedTo || null;
    changes.push('responsable');
  }
  if (b.visit) {
    lead.set('visit', { ...(lead.toObject().visit || {}), ...b.visit });
    if (b.visit.date && !b.visit.status && (!lead.visit.status || lead.visit.status === 'demandee')) lead.visit.status = 'confirmee';
    if (lead.visit.status === 'confirmee' && ['nouveau', 'a_rappeler', 'contacte'].includes(lead.status)) lead.status = 'visite_planifiee';
    if (lead.visit.status === 'faite' && lead.status === 'visite_planifiee') lead.status = 'visite_faite';
    changes.push('visite');
  }
  await lead.save();
  await audit(req, 'demande_modifiee', 'Lead', lead._id, `${lead.ref} ${changes.join(', ')}`);
  res.json({ lead });
}));

router.post('/:id/notes', validate(z.object({ text: z.string().trim().min(1).max(2000) })), asyncHandler(async (req, res) => {
  const lead = await Lead.findById(assertId(req.params.id));
  if (!lead) throw new HttpError(404, 'Demande introuvable');
  lead.notes.push({ text: req.body.text, by: req.user._id, byName: req.user.name });
  await lead.save();
  res.status(201).json({ notes: lead.notes });
}));

// Pièce jointe d'un projet de construction : lien temporaire
router.get('/:id/attachments/:index', asyncHandler(async (req, res) => {
  const lead = await Lead.findById(assertId(req.params.id)).lean();
  const a = lead?.attachments?.[Number(req.params.index)];
  if (!a) throw new HttpError(404, 'Pièce jointe introuvable');
  res.json({ url: privateDownloadUrl({ publicId: a.publicId, resourceType: a.resourceType, format: '' }), name: a.name });
}));

// Demande saisie par l'équipe (appel téléphonique, passage au bureau…)
router.post('/', validate(z.object({
  type: z.enum(LEAD_TYPES).default('contact'),
  source: z.enum(LEAD_SOURCES).default('telephone'),
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(40),
  email: z.union([z.literal(''), z.string().trim().email().max(160)]).optional().default(''),
  country: z.string().trim().max(80).optional().default(''),
  projectId: z.string().optional(),
  lotId: z.string().optional(),
  budget: z.number().min(0).max(1e12).nullable().optional(),
  message: z.string().trim().max(3000).optional().default(''),
  interest: z.enum(LEAD_INTERESTS).nullable().optional(),
})), asyncHandler(async (req, res) => {
  const { projectId, lotId, ...data } = req.body;
  const project = projectId ? await Project.findById(assertId(projectId)).lean() : null;
  const lot = lotId ? await Lot.findById(assertId(lotId)).lean() : null;
  const lead = await Lead.create({
    ...data, ref: await nextRef('lead'), project: project?._id || null, projectSlug: project?.slug || '',
    lot: lot?._id || null, lotRef: lot?.ref || '', assignedTo: req.user._id,
  });
  await audit(req, 'demande_creee', 'Lead', lead._id, lead.ref);
  res.status(201).json({ lead });
}));

export default router;
