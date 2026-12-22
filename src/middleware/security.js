import rateLimit from 'express-rate-limit';

// Supprime les clés dangereuses ($…, clés avec point) des données reçues : protège MongoDB des injections.
function clean(value, depth = 0) {
  if (depth > 10 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1));
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
      delete value[key];
    } else {
      value[key] = clean(value[key], depth + 1);
    }
  }
  return value;
}

export function sanitize(req, _res, next) {
  if (req.body) clean(req.body);
  if (req.params) clean(req.params);
  if (req.query) {
    for (const k of Object.keys(req.query)) {
      const v = req.query[k];
      if (typeof v !== 'string') delete req.query[k]; // pas d'objets ni de tableaux dans les filtres
    }
  }
  next();
}

const base = { standardHeaders: 'draft-7', legacyHeaders: false };

export const publicLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 600,
  message: { error: 'Trop de requêtes, réessayez dans quelques minutes.' },
});

export const formLimiter = rateLimit({
  ...base,
  windowMs: 60 * 60 * 1000,
  limit: 20,
  message: { error: 'Trop d’envois depuis cette connexion. Réessayez plus tard ou écrivez-nous sur WhatsApp.' },
});

export const trackLimiter = rateLimit({
  ...base,
  windowMs: 60 * 1000,
  limit: 60,
  message: { error: 'Trop de requêtes.' },
});

export const loginLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { error: 'Trop de tentatives de connexion. Réessayez dans 15 minutes.' },
});

export const adminLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 1500,
  message: { error: 'Trop de requêtes.' },
});
