import { env } from '../config/env.js';

export function notFound(_req, res) {
  res.status(404).json({ error: 'Ressource introuvable' });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  let status = err.status || 500;
  let message = err.message || 'Erreur interne';
  let details = err.details;

  if (err.name === 'ValidationError') {
    status = 400;
    message = 'Données invalides';
    details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
  } else if (err.name === 'CastError') {
    status = 400;
    message = 'Valeur invalide';
  } else if (err.code === 11000) {
    status = 409;
    message = 'Cet élément existe déjà';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Données trop volumineuses';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Format de données invalide';
  }

  if (status >= 500) {
    console.error(err);
    if (env.isProd) message = 'Erreur interne, réessayez plus tard';
  }
  res.status(status).json({ error: message, ...(details ? { details } : {}) });
}
