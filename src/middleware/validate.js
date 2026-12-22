import { HttpError } from '../utils/http.js';

// Valide req.body avec un schéma zod et remplace le corps par la version nettoyée.
export const validate = (schema, where = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[where] ?? {});
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    return next(new HttpError(400, 'Données invalides', details));
  }
  if (where === 'body') req.body = result.data;
  else req.valid = result.data;
  next();
};
