import multer from 'multer';
import { HttpError } from '../utils/http.js';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];

function filter(allowVideo) {
  return (_req, file, cb) => {
    const ok = IMAGE_TYPES.includes(file.mimetype) || (allowVideo && VIDEO_TYPES.includes(file.mimetype));
    cb(ok ? null : new HttpError(400, `Format de fichier non accepté : ${file.mimetype}`), ok);
  };
}

const DOC_TYPES = ['application/pdf', ...IMAGE_TYPES];
const docFilter = (_req, file, cb) => {
  const ok = DOC_TYPES.includes(file.mimetype);
  cb(ok ? null : new HttpError(400, `Format de fichier non accepté : ${file.mimetype}`), ok);
};

// Pièces jointes du public (plan, photo du terrain) : 3 fichiers de 8 Mo maximum, images ou PDF
export const publicAttachments = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 3, fields: 40 },
  fileFilter: docFilter,
}).array('files', 3);

// Documents des acquéreurs (contrat, plans, reçus) : PDF ou images, 20 Mo maximum
export const adminDocuments = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 5, fields: 20 },
  fileFilter: docFilter,
}).array('files', 5);

// Médias de l'équipe : 12 fichiers, 100 Mo maximum (vidéos)
export const adminMedia = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024, files: 12, fields: 40 },
  fileFilter: filter(true),
}).array('files', 12);

export const wrapUpload = (mw) => (req, res, next) =>
  mw(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop volumineux' : 'Envoi de fichiers refusé';
      return next(new HttpError(400, msg));
    }
    next(err);
  });
