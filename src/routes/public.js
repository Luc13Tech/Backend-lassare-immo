import { Router } from 'express';
import { z } from 'zod';
import { Project } from '../models/Project.js';
import { Lot } from '../models/Lot.js';
import { Lead } from '../models/Lead.js';
import { Update } from '../models/Update.js';
import { Service, Faq } from '../models/Content.js';
import { PROJECT_GROUPS, PROJECT_TYPES, PROJECT_PHASES, OFFER_MODES, LOT_TYPOLOGIES, VISIT_MODES, CONSTRUCTION_TYPES } from '../data/constants.js';
import { asyncHandler, HttpError, escapeRegex } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { formLimiter, trackLimiter } from '../middleware/security.js';
import { publicAttachments, wrapUpload } from '../middleware/upload.js';
import { getSettings, whatsappLink } from '../services/settings.js';
import { publicProjectCard, publicProject, publicLot, publicUpdate } from '../services/serialize.js';
import { recordPageview, recordEvent } from '../services/stats.js';
import { answer } from '../services/assistant.js';
import { uploadPrivateDocument } from '../services/media.js';
import { nextRef } from '../services/refs.js';
import { leadWhatsappText } from '../services/leadMessage.js';
import { env } from '../config/env.js';

const router = Router();

const phone = z.string().trim().min(6, 'Numéro trop court').max(40).regex(/^[+0-9 ().-]+$/, 'Numéro invalide');
const optEmail = z.union([z.literal(''), z.string().trim().email('E-mail invalide').max(160)]).optional().default('');
const lang = z.enum(['fr', 'en']).optional().default('fr');
const honeypot = z.string().max(0, 'Envoi refusé').optional(); // champ caché anti-robots
const num = z.preprocess((v) => (v === '' || v === null || v === undefined ? null : Number(v)), z.number().min(0).max(1e12).nullable());
const slug = z.string().trim().max(90).regex(/^[a-z0-9-]*$/).optional().default('');
const text = (max) => z.string().trim().max(max).optional().default('');

// ---------- Contenus du site ----------

router.get('/site', asyncHandler(async (_req, res) => {
  const [s, services, faqs] = await Promise.all([
    getSettings(),
    Service.find({ active: true }).sort({ order: 1 }).lean(),
    Faq.find({ active: true }).sort({ order: 1 }).lean(),
  ]);
  res.set('Cache-Control', 'public, max-age=60');
  res.json({
    settings: {
      brand: s.brand, slogan: s.slogan, whatsappNumber: s.whatsappNumber, whatsappLink: whatsappLink(s.whatsappNumber),
      phone: s.phone, email: s.email, address: s.address, city: s.city, country: s.country, hours: s.hours,
      socials: s.socials || {}, legal: s.legal || {}, simulator: s.simulator || {}, content: s.content || {},
    },
    services: services.map((x) => ({ slug: x.slug, title: x.title, category: x.category, offerings: x.offerings, shortDesc: x.shortDesc, fullDesc: x.fullDesc, iconName: x.iconName, coverImage: x.coverImage, examples: x.examples })),
    faq: faqs.map((f) => ({ id: f._id, category: f.category, question: f.question, answer: f.answer })),
    lists: { groups: PROJECT_GROUPS, types: PROJECT_TYPES, phases: PROJECT_PHASES, typologies: LOT_TYPOLOGIES, constructionTypes: CONSTRUCTION_TYPES },
  });
}));

// ---------- Projets ----------

async function lotsByProject(ids) {
  const lots = await Lot.find({ project: { $in: ids } }).select('project status price priceOnRequest').lean();
  const map = {};
  for (const l of lots) (map[String(l.project)] ||= []).push(l);
  return map;
}

router.get('/projects', asyncHandler(async (req, res) => {
  const q = { published: true };
  if (PROJECT_GROUPS.includes(req.query.group)) q.group = req.query.group;
  if (req.query.groups) q.group = { $in: String(req.query.groups).split(',').filter((g) => PROJECT_GROUPS.includes(g)) };
  if (PROJECT_TYPES.includes(req.query.type)) q.type = req.query.type;
  if (PROJECT_PHASES.includes(req.query.phase)) q.phase = req.query.phase;
  if (OFFER_MODES.includes(req.query.mode)) q['offer.modes'] = req.query.mode;
  if (req.query.featured === '1') q.featured = true;
  if (req.query.district) q.$or = [{ district: new RegExp(escapeRegex(String(req.query.district).slice(0, 60)), 'i') }, { location: new RegExp(escapeRegex(String(req.query.district).slice(0, 60)), 'i') }];
  const limit = Math.min(60, parseInt(req.query.limit, 10) || 60);
  const projects = await Project.find(q).sort({ featured: -1, order: 1, createdAt: -1 }).limit(limit).lean();
  const lots = await lotsByProject(projects.map((p) => p._id));
  res.set('Cache-Control', 'public, max-age=30');
  res.json({ items: projects.map((p) => publicProjectCard(p, lots[String(p._id)])) });
}));

router.get('/projects/:slug', asyncHandler(async (req, res) => {
  const s = String(req.params.slug).toLowerCase().slice(0, 90);
  const p = await Project.findOne({ published: true, $or: [{ slug: s }, { 'seo.legacySlug': s }] }).lean();
  if (!p) throw new HttpError(404, 'Projet introuvable');
  const [lots, updates, similar, settings] = await Promise.all([
    Lot.find({ project: p._id }).sort({ floor: -1, ref: 1 }).lean(),
    Update.find({ project: p._id, visibility: 'public' }).sort({ publishedAt: -1 }).limit(12).lean(),
    Project.find({ published: true, _id: { $ne: p._id }, group: p.group }).sort({ featured: -1, order: 1 }).limit(3).lean(),
    getSettings(),
  ]);
  const title = p.title?.fr || p.slug;
  res.json({
    project: { ...publicProject(p), lots: undefined },
    lots: lots.map(publicLot),
    lotSummary: publicProjectCard(p, lots).lots,
    updates: updates.map(publicUpdate),
    similar: similar.map((x) => publicProjectCard(x)),
    whatsapp: whatsappLink(settings.whatsappNumber, `Bonjour Lasarre Immo, je suis intéressé(e) par le projet ${title}.`),
    canonicalSlug: p.slug,
  });
}));

// ---------- Recherche intelligente ----------

router.get('/search', asyncHandler(async (req, res) => {
  const budgetMax = Number(req.query.budgetMax) || null;
  const budgetMin = Number(req.query.budgetMin) || null;
  const bedrooms = Number(req.query.bedrooms) || null;
  const typologies = String(req.query.typology || '').split(',').filter((t) => LOT_TYPOLOGIES.includes(t));
  const pq = { published: true, group: { $in: ['programme', 'bien'] } };
  if (req.query.district) {
    const r = new RegExp(escapeRegex(String(req.query.district).slice(0, 60)), 'i');
    pq.$or = [{ district: r }, { location: r }];
  }
  if (OFFER_MODES.includes(req.query.mode)) pq['offer.modes'] = req.query.mode;
  const projects = await Project.find(pq).lean();
  const byId = Object.fromEntries(projects.map((p) => [String(p._id), p]));
  const lq = { project: { $in: projects.map((p) => p._id) }, status: 'disponible' };
  if (typologies.length) lq.typology = { $in: typologies };
  if (bedrooms) lq.bedrooms = { $gte: bedrooms };
  if (budgetMax || budgetMin) {
    const range = {};
    if (budgetMin) range.$gte = budgetMin;
    if (budgetMax) range.$lte = budgetMax;
    lq.$or = [{ priceOnRequest: true }, { price: range }];
  }
  const lots = await Lot.find(lq).sort({ price: 1 }).limit(60).lean();
  // Biens sans lots (villa à vendre, meublé…) : filtrés sur le prix « à partir de »
  const singles = projects.filter((p) => p.group === 'bien' && (!budgetMax || p.offer?.priceFrom == null || p.offer.priceFrom <= budgetMax));
  res.json({
    lots: lots.map((l) => ({ ...publicLot(l), project: publicProjectCard(byId[String(l.project)]) })),
    projects: singles.map((p) => publicProjectCard(p)),
  });
}));

// ---------- Simulateur d'investissement ----------

export function simulate({ price, depositPct, durationMonths, rentPerMonth, grossYieldPct }) {
  const deposit = Math.round(price * (depositPct / 100));
  const rest = price - deposit;
  const monthly = Math.round(rest / durationMonths);
  const annualRent = rentPerMonth ? rentPerMonth * 12 : price * ((grossYieldPct || 0) / 100);
  return {
    price,
    depositPct,
    durationMonths,
    deposit,
    monthly,
    schedule: Array.from({ length: durationMonths }, (_, i) => ({ month: i + 1, amount: i === durationMonths - 1 ? rest - monthly * (durationMonths - 1) : monthly })),
    rentPerMonth: Math.round(annualRent / 12),
    grossYieldPct: price ? Math.round((annualRent / price) * 1000) / 10 : 0,
  };
}

router.post('/simulate', validate(z.object({
  price: z.coerce.number().min(1_000_000).max(1e11),
  depositPct: z.coerce.number().min(0).max(100).optional(),
  durationMonths: z.coerce.number().int().min(1).max(120).optional(),
  rentPerMonth: num.optional(),
})), asyncHandler(async (req, res) => {
  const s = (await getSettings()).simulator || {};
  res.json(simulate({
    price: req.body.price,
    depositPct: req.body.depositPct ?? s.depositPct ?? 30,
    durationMonths: req.body.durationMonths ?? s.durationMonths ?? 18,
    rentPerMonth: req.body.rentPerMonth || null,
    grossYieldPct: s.grossYieldPct ?? 6,
  }));
}));

// ---------- Mesure d'audience (anonyme) ----------

router.post('/track', trackLimiter, validate(z.object({
  type: z.enum(['pageview', 'project_view', 'whatsapp']),
  slug: slug,
  vid: z.string().trim().max(64).optional(),
  referrer: z.string().max(500).optional(),
})), asyncHandler(async (req, res) => {
  const { type, vid, referrer } = req.body;
  if (type === 'pageview') await recordPageview({ vid, referrer, userAgent: req.get('user-agent') });
  else {
    const p = req.body.slug ? await Project.findOne({ slug: req.body.slug, published: true }).select('_id slug') : null;
    if (type === 'project_view') {
      await recordEvent('projectViews', p?.slug);
      if (p) await Project.updateOne({ _id: p._id }, { $inc: { 'stats.views': 1 } });
    } else {
      await recordEvent('whatsappClicks', p?.slug);
      if (p) await Project.updateOne({ _id: p._id }, { $inc: { 'stats.whatsappClicks': 1 } });
    }
  }
  res.status(204).end();
}));

// ---------- Demandes : enregistrées, puis envoyées sur le WhatsApp du PDG ----------

async function resolveTargets(projectSlug, lotRef) {
  const project = projectSlug ? await Project.findOne({ slug: projectSlug, published: true }).lean() : null;
  const lot = project && lotRef ? await Lot.findOne({ project: project._id, ref: String(lotRef).toUpperCase() }).lean() : null;
  return { project, lot };
}

async function createLead(data, req) {
  const { project, lot } = await resolveTargets(data.projectSlug, data.lotRef);
  const lead = await Lead.create({
    ...data,
    ref: await nextRef('lead'),
    project: project?._id || null,
    projectSlug: project?.slug || '',
    lot: lot?._id || null,
    lotRef: lot?.ref || '',
    vid: data.vid || '',
  });
  await recordEvent('leads', project?.slug);
  const settings = await getSettings();
  const whatsapp = whatsappLink(settings.whatsappNumber, leadWhatsappText(lead, { project, lot }));
  void req;
  return { ok: true, ref: lead.ref, whatsapp };
}

const leadSchema = z.object({
  type: z.enum(['visite', 'lot', 'contact', 'information', 'simulation']),
  name: z.string().trim().min(2, 'Nom requis').max(120),
  phone,
  email: optEmail,
  country: text(80),
  diaspora: z.boolean().optional().default(false),
  lang,
  projectSlug: slug,
  lotRef: z.string().trim().max(30).optional().default(''),
  budget: num.optional(),
  message: text(3000),
  visit: z.object({
    date: z.coerce.date().optional(),
    slot: text(40),
    mode: z.enum(VISIT_MODES).optional(),
  }).optional(),
  details: z.record(z.string(), z.string().max(300)).optional(),
  page: text(300),
  vid: z.string().trim().max(64).optional(),
  website: honeypot,
});

router.post('/leads', formLimiter, validate(leadSchema), asyncHandler(async (req, res) => {
  const { website, visit, details, ...data } = req.body;
  void website;
  if (data.type === 'visite' && !visit?.mode && !visit?.date) throw new HttpError(400, 'Indiquez la date ou le type de visite souhaité');
  const body = { ...data, details: details ? Object.fromEntries(Object.entries(details).slice(0, 20)) : undefined };
  if (visit && (visit.date || visit.mode)) {
    if (visit.date && visit.date < new Date(Date.now() - 86400000)) throw new HttpError(400, 'La date de visite est déjà passée');
    body.visit = { date: visit.date, slot: visit.slot, mode: visit.mode || 'sur_place', status: 'demandee' };
  }
  if (data.type === 'simulation') body.source = 'simulateur';
  res.status(201).json(await createLead(body, req));
}));

// Projet de construction (le client possède un terrain) : pièces jointes facultatives (plan, photo, titre)
const constructionSchema = z.object({
  name: z.string().trim().min(2, 'Nom requis').max(120),
  phone,
  email: optEmail,
  country: text(80),
  lang,
  terrainLocation: z.string().trim().min(2, 'Indiquez où se trouve le terrain').max(160),
  terrainSurface: text(40),
  projectType: z.enum(CONSTRUCTION_TYPES),
  floorsCount: text(20),
  buildingType: text(80),
  estimatedBudget: text(60),
  message: text(3000),
  consentAgreed: z.preprocess((v) => v === true || v === 'true' || v === 'on', z.literal(true, { message: 'Votre accord est nécessaire pour être recontacté' })),
  website: honeypot,
});

router.post('/construction', formLimiter, wrapUpload(publicAttachments), asyncHandler(async (req, res) => {
  const parsed = constructionSchema.safeParse(req.body || {});
  if (!parsed.success) throw new HttpError(400, 'Données invalides', parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  const d = parsed.data;
  const attachments = [];
  for (const file of req.files || []) {
    const up = await uploadPrivateDocument(file, 'demandes');
    attachments.push({ url: '', publicId: up.publicId, name: String(file.originalname || 'fichier').slice(0, 120), resourceType: up.resourceType });
  }
  const details = { terrainLocation: d.terrainLocation, terrainSurface: d.terrainSurface, projectType: d.projectType, floorsCount: d.floorsCount, buildingType: d.buildingType, estimatedBudget: d.estimatedBudget };
  res.status(201).json(await createLead({
    type: 'construction', name: d.name, phone: d.phone, email: d.email, country: d.country, lang: d.lang, message: d.message,
    details: Object.fromEntries(Object.entries(details).filter(([, v]) => v)), attachments,
  }, req));
}));

// ---------- Assistant ----------

router.post('/assistant', trackLimiter, validate(z.object({ message: z.string().trim().min(1).max(500), lang })), asyncHandler(async (req, res) => {
  await recordEvent('assistantQuestions');
  res.json(await answer(req.body.message, req.body.lang));
}));

// L'assistant passe le relais : la demande est enregistrée et le résumé part sur le WhatsApp du PDG
router.post('/assistant/handoff', formLimiter, validate(z.object({
  name: z.string().trim().min(2, 'Nom requis').max(120),
  phone,
  lang,
  summary: z.string().trim().min(2).max(2000),
  projectSlug: slug,
  website: honeypot,
})), asyncHandler(async (req, res) => {
  const { summary, website, ...rest } = req.body;
  void website;
  res.status(201).json(await createLead({ ...rest, type: 'assistant', source: 'assistant', message: summary }, req));
}));

// ---------- Plan du site pour Google (projets gérés dans l'administration) ----------

export const sitemap = asyncHandler(async (_req, res) => {
  const projects = await Project.find({ published: true }).select('slug group seo updatedAt').lean();
  const base = env.siteUrl;
  const pages = ['', '/projets', '/realisations', '/services', '/a-propos', '/contact', '/devis', '/faq', '/simulateur', '/mon-chantier'];
  const urls = [
    ...pages.map((p) => `<url><loc>${base}${p}</loc></url>`),
    ...projects.map((p) => {
      const path = p.group === 'realisation' || p.group === 'expertise' ? `/realisations/${p.seo?.legacySlug || p.slug}` : `/projets/${p.slug}`;
      return `<url><loc>${base}${path}</loc><lastmod>${new Date(p.updatedAt).toISOString().slice(0, 10)}</lastmod></url>`;
    }),
  ];
  res.type('application/xml').set('Cache-Control', 'public, max-age=3600')
    .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
});

export default router;
