import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { Buyer } from '../models/Buyer.js';
import { Project } from '../models/Project.js';
import { Lot } from '../models/Lot.js';
import { Update } from '../models/Update.js';
import { asyncHandler, HttpError, assertId } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { requireBuyer, signBuyerToken } from '../middleware/auth.js';
import { publicProject, publicLot, publicUpdate } from '../services/serialize.js';
import { privateDownloadUrl } from '../services/media.js';
import { getSettings, whatsappLink } from '../services/settings.js';

// Espace « Mon chantier » : chaque acquéreur se connecte avec sa référence et son code personnel
const router = Router();

const buyerLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Trop de tentatives. Réessayez dans 15 minutes.' },
});

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 30;
const deviceOf = (ua = '') => (/ipad|tablet/i.test(ua) ? 'tablette' : /mobi|android|iphone/i.test(ua) ? 'telephone' : 'ordinateur');

router.post('/login', buyerLoginLimiter, validate(z.object({
  ref: z.string().trim().min(4).max(20),
  code: z.string().trim().min(4).max(20),
})), asyncHandler(async (req, res) => {
  const ref = req.body.ref.toUpperCase().replace(/\s/g, '');
  const buyer = await Buyer.findOne({ ref }).select('+codeHash +failedAttempts +lockUntil');
  const refuse = () => { throw new HttpError(401, 'Référence ou code incorrect'); };
  if (!buyer || !buyer.active) refuse();
  if (buyer.lockUntil && buyer.lockUntil > new Date()) {
    throw new HttpError(423, `Accès bloqué après plusieurs essais. Réessayez dans ${Math.ceil((buyer.lockUntil - Date.now()) / 60000)} minutes ou contactez Lasarre Immo.`);
  }
  if (!(await buyer.checkCode(req.body.code))) {
    buyer.failedAttempts = (buyer.failedAttempts || 0) + 1;
    if (buyer.failedAttempts >= MAX_ATTEMPTS) {
      buyer.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60000);
      buyer.failedAttempts = 0;
    }
    await buyer.save();
    refuse();
  }
  buyer.failedAttempts = 0;
  buyer.lockUntil = undefined;
  buyer.lastLoginAt = new Date();
  buyer.loginCount = (buyer.loginCount || 0) + 1;
  await buyer.save();
  await Buyer.updateOne({ _id: buyer._id }, { $push: { logins: { $each: [{ at: new Date(), ip: req.ip, device: deviceOf(req.get('user-agent')) }], $slice: -50 } } });
  res.json({ token: signBuyerToken(buyer), name: buyer.name, ref: buyer.ref, lang: buyer.lang });
}));

router.use(requireBuyer);

router.get('/me', asyncHandler(async (req, res) => {
  const b = req.buyer;
  const [project, lot, updates, settings] = await Promise.all([
    Project.findById(b.project).lean(),
    b.lot ? Lot.findById(b.lot).lean() : null,
    Update.find({ project: b.project }).sort({ publishedAt: -1 }).limit(60).lean(),
    getSettings(),
  ]);
  if (!project) throw new HttpError(404, 'Projet introuvable');
  const p = publicProject(project);
  res.json({
    buyer: { ref: b.ref, name: b.name, lang: b.lang, payments: b.payments, lastLoginAt: b.lastLoginAt },
    project: { slug: p.slug, title: p.title, location: p.location, cover: p.cover, progress: p.progress, steps: p.steps, offer: { deliveryDate: p.offer?.deliveryDate || '' } },
    lot: lot ? publicLot(lot) : null,
    updates: updates.map(publicUpdate),
    documents: b.documents.map((d) => ({ id: d._id, title: d.title, kind: d.kind, format: d.format, bytes: d.bytes, uploadedAt: d.uploadedAt })),
    contact: whatsappLink(settings.whatsappNumber, `Bonjour Lasarre Immo, je suis ${b.name} (acquéreur ${b.ref}).`),
  });
}));

// Lien de téléchargement temporaire d'un document (contrat, plans…)
router.get('/documents/:id', asyncHandler(async (req, res) => {
  assertId(req.params.id);
  const doc = req.buyer.documents.id(req.params.id);
  if (!doc) throw new HttpError(404, 'Document introuvable');
  res.json({ url: privateDownloadUrl(doc), expiresIn: 600 });
}));

export default router;
