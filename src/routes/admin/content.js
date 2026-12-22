import { Router } from 'express';
import { z } from 'zod';
import { Service, Faq, Setting } from '../../models/Content.js';
import { FAQ_CATEGORIES } from '../../data/constants.js';
import { asyncHandler, HttpError, assertId } from '../../utils/http.js';
import { validate } from '../../middleware/validate.js';
import { requirePermission } from '../../middleware/auth.js';
import { adminMedia, wrapUpload } from '../../middleware/upload.js';
import { uploadFiles } from '../../services/media.js';
import { audit } from '../../services/audit.js';
import { clearSettingsCache } from '../../services/settings.js';
import { emailReady } from '../../services/notify.js';
import { cloudinaryReady } from '../../config/env.js';

const router = Router();
const i18n = z.object({ fr: z.string().trim().max(8000).optional().default(''), en: z.string().trim().max(8000).optional().default('') });

// ================= Services =================

const serviceSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,60}$/),
  title: i18n,
  category: z.string().trim().max(80).optional(),
  offerings: z.array(z.string().trim().max(80)).max(20).optional(),
  shortDesc: i18n.optional(),
  fullDesc: i18n.optional(),
  iconName: z.string().trim().max(40).optional(),
  coverImage: z.union([z.literal(''), z.string().trim().url().max(500)]).optional(),
  examples: z.array(z.object({
    title: z.string().trim().max(160), location: z.string().trim().max(120).optional(), phase: z.string().trim().max(60).optional(),
    imageUrl: z.union([z.literal(''), z.string().trim().url().max(500)]).optional(), description: z.string().trim().max(1000).optional(),
  })).max(20).optional(),
  order: z.number().int().min(0).max(1000).optional(),
  active: z.boolean().optional(),
});

router.get('/services', requirePermission('content'), asyncHandler(async (_req, res) => {
  res.json({ services: await Service.find().sort({ order: 1 }).lean() });
}));
router.post('/services', requirePermission('content'), validate(serviceSchema), asyncHandler(async (req, res) => {
  const s = await Service.create(req.body);
  await audit(req, 'service_cree', 'Service', s._id, s.title.fr);
  res.status(201).json({ service: s });
}));
router.put('/services/:id', requirePermission('content'), validate(serviceSchema.omit({ slug: true }).partial()), asyncHandler(async (req, res) => {
  const s = await Service.findByIdAndUpdate(assertId(req.params.id), req.body, { returnDocument: 'after', runValidators: true });
  if (!s) throw new HttpError(404, 'Service introuvable');
  await audit(req, 'service_modifie', 'Service', s._id, s.title.fr);
  res.json({ service: s });
}));
router.delete('/services/:id', requirePermission('content'), asyncHandler(async (req, res) => {
  const s = await Service.findByIdAndDelete(assertId(req.params.id));
  if (!s) throw new HttpError(404, 'Service introuvable');
  await audit(req, 'service_supprime', 'Service', s._id, s.title.fr);
  res.json({ ok: true });
}));

// ================= FAQ et assistant =================

const faqSchema = z.object({
  category: z.enum(FAQ_CATEGORIES).optional(),
  question: i18n,
  answer: i18n,
  keywords: z.array(z.string().trim().toLowerCase().max(60)).max(40).optional(),
  order: z.number().int().min(0).max(1000).optional(),
  active: z.boolean().optional(),
});

router.get('/faq', requirePermission('content'), asyncHandler(async (_req, res) => {
  res.json({ faq: await Faq.find().sort({ order: 1 }).lean(), categories: FAQ_CATEGORIES });
}));
router.post('/faq', requirePermission('content'), validate(faqSchema), asyncHandler(async (req, res) => {
  if (!req.body.question.fr || !req.body.answer.fr) throw new HttpError(400, 'Question et réponse en français requises');
  const f = await Faq.create(req.body);
  await audit(req, 'faq_creee', 'Faq', f._id, f.question.fr);
  res.status(201).json({ faq: f });
}));
router.put('/faq/:id', requirePermission('content'), validate(faqSchema.partial()), asyncHandler(async (req, res) => {
  const f = await Faq.findByIdAndUpdate(assertId(req.params.id), req.body, { returnDocument: 'after', runValidators: true });
  if (!f) throw new HttpError(404, 'Question introuvable');
  await audit(req, 'faq_modifiee', 'Faq', f._id, f.question.fr);
  res.json({ faq: f });
}));
router.delete('/faq/:id', requirePermission('content'), asyncHandler(async (req, res) => {
  const f = await Faq.findByIdAndDelete(assertId(req.params.id));
  if (!f) throw new HttpError(404, 'Question introuvable');
  await audit(req, 'faq_supprimee', 'Faq', f._id, f.question.fr);
  res.json({ ok: true });
}));

// ================= Réglages : coordonnées, WhatsApp du PDG, simulateur, textes =================

const settingsSchema = z.object({
  brand: z.string().trim().max(80).optional(),
  slogan: i18n.optional(),
  whatsappNumber: z.string().trim().regex(/^\d{8,15}$/, 'Format international sans + ni espaces, ex. 221778107372').optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.union([z.literal(''), z.string().trim().email().max(160)]).optional(),
  address: z.string().trim().max(200).optional(),
  city: z.string().trim().max(80).optional(),
  country: z.string().trim().max(80).optional(),
  hours: z.string().trim().max(200).optional(),
  followUpHours: z.number().int().min(1).max(720).optional(),
  socials: z.record(z.string().regex(/^[a-z]{2,20}$/), z.union([z.literal(''), z.string().trim().url().max(300)])).optional(),
  legal: z.object({
    rccm: z.string().trim().max(60).optional(), ninea: z.string().trim().max(60).optional(),
    publisher: z.string().trim().max(160).optional(), host: z.string().trim().max(300).optional(),
  }).optional(),
  simulator: z.object({
    depositPct: z.number().min(0).max(100).optional(),
    durationMonths: z.number().int().min(1).max(120).optional(),
    grossYieldPct: z.number().min(0).max(50).optional(),
    note: i18n.optional(),
  }).optional(),
  content: z.record(z.string().regex(/^[a-z0-9_]{2,60}$/), i18n).optional(),
});

router.get('/settings', requirePermission('content'), asyncHandler(async (_req, res) => {
  res.json({ settings: await Setting.findOne({ key: 'site' }).lean(), services: { cloudinary: cloudinaryReady(), email: emailReady() } });
}));

router.put('/settings', requirePermission('content'), validate(settingsSchema), asyncHandler(async (req, res) => {
  // Coordonnées et réglages : administrateurs uniquement. Les rédacteurs modifient seulement les textes.
  const { content, socials, legal, simulator, ...rest } = req.body;
  const isAdmin = ['superadmin', 'admin'].includes(req.user.role);
  if (!isAdmin && (Object.keys(rest).length || socials || legal || simulator)) throw new HttpError(403, 'Seuls les administrateurs modifient les coordonnées et les réglages');
  const doc = await Setting.findOne({ key: 'site' });
  if (!doc) throw new HttpError(404, 'Réglages introuvables');
  doc.set(rest);
  if (legal) doc.set('legal', { ...doc.toObject().legal, ...legal });
  if (simulator) doc.set('simulator', { ...doc.toObject().simulator, ...simulator });
  if (socials) for (const [k, v] of Object.entries(socials)) { if (v) doc.socials.set(k, v); else doc.socials.delete(k); }
  if (content) for (const [k, v] of Object.entries(content)) doc.content.set(k, v);
  await doc.save();
  clearSettingsCache();
  await audit(req, 'reglages_modifies', 'Setting', doc._id, Object.keys(req.body).join(', '));
  res.json({ settings: doc.toObject({ flattenMaps: true }) });
}));

// Envoi d'images pour les textes, services, etc.
router.post('/uploads', requirePermission('content'), wrapUpload(adminMedia), asyncHandler(async (req, res) => {
  if (!req.files?.length) throw new HttpError(400, 'Aucun fichier reçu');
  res.status(201).json({ media: await uploadFiles(req.files, 'divers') });
}));

export default router;
