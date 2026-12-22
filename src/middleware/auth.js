import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Buyer } from '../models/Buyer.js';
import { HttpError, asyncHandler } from '../utils/http.js';

export function signToken(user) {
  return jwt.sign({ sub: String(user._id), v: user.tokenVersion, role: user.role }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
    issuer: 'lasarre-immo', audience: 'equipe',
  });
}

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new HttpError(401, 'Connexion requise');
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret, { issuer: 'lasarre-immo', audience: 'equipe' });
  } catch {
    throw new HttpError(401, 'Session expirée, reconnectez-vous');
  }
  const user = await User.findById(payload.sub);
  if (!user || !user.active || user.tokenVersion !== payload.v) {
    throw new HttpError(401, 'Session expirée, reconnectez-vous');
  }
  req.user = user;
  next();
});

// Droits par rôle. superadmin a toujours tous les droits.
const PERMISSIONS = {
  dashboard: ['admin', 'commercial', 'chantier', 'redacteur'],
  projects: ['admin', 'commercial', 'redacteur'], // fiches projets et médias
  lots: ['admin', 'commercial'],
  leads: ['admin', 'commercial'],
  buyers: ['admin', 'commercial'],
  chantiers: ['admin', 'chantier'], // étapes, avancement, mises à jour avec photos
  content: ['admin', 'redacteur'], // services, FAQ, textes
  settings: ['admin'],
  users: [],
  audit: ['admin'],
};

export function can(user, area) {
  if (!user) return false;
  if (user.role === 'superadmin') return true;
  return (PERMISSIONS[area] || []).includes(user.role);
}

export const requirePermission = (area) => (req, _res, next) => {
  if (!can(req.user, area)) return next(new HttpError(403, 'Accès non autorisé pour votre rôle'));
  next();
};

export const permissionsFor = (user) =>
  Object.fromEntries(Object.keys(PERMISSIONS).map((k) => [k, can(user, k)]));

// ---------- Acquéreurs (espace « Mon chantier ») ----------
export function signBuyerToken(buyer) {
  return jwt.sign({ sub: String(buyer._id), v: buyer.codeVersion }, env.jwtSecret, {
    expiresIn: env.buyerTokenExpiresIn,
    issuer: 'lasarre-immo',
    audience: 'acquereur',
  });
}

export const requireBuyer = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new HttpError(401, 'Connexion requise');
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret, { issuer: 'lasarre-immo', audience: 'acquereur' });
  } catch {
    throw new HttpError(401, 'Session expirée, reconnectez-vous');
  }
  const buyer = await Buyer.findById(payload.sub);
  if (!buyer || !buyer.active || buyer.codeVersion !== payload.v) throw new HttpError(401, 'Session expirée, reconnectez-vous');
  req.buyer = buyer;
  next();
});
