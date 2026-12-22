import { cloudinary } from '../config/cloudinary.js';
import { env, cloudinaryReady } from '../config/env.js';
import { HttpError } from '../utils/http.js';

function uploadBuffer(file, folder) {
  const isVideo = file.mimetype.startsWith('video/');
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `${env.cloudinary.folder}/${folder}`,
        resource_type: isVideo ? 'video' : 'image',
        // Images : taille raisonnable et format moderne automatique à l'affichage
        ...(isVideo ? {} : { transformation: [{ width: 2400, height: 2400, crop: 'limit' }] }),
      },
      (err, result) => {
        if (err) return reject(err);
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          type: isVideo ? 'video' : 'image',
          width: result.width,
          height: result.height,
        });
      }
    );
    stream.end(file.buffer);
  });
}

export async function uploadFiles(files = [], folder = 'divers') {
  if (!files.length) return [];
  if (!cloudinaryReady()) throw new HttpError(503, 'Le stockage des médias (Cloudinary) n’est pas configuré');
  const out = [];
  for (const file of files) {
    // Envoi l'un après l'autre pour ménager la mémoire du serveur
    out.push(await uploadBuffer(file, folder));
  }
  return out;
}

export async function deleteMedia(media) {
  // Les médias repris du site actuel restent sur Cloudinary : on retire seulement la référence
  if (!media?.publicId || media.imported || !cloudinaryReady()) return;
  try {
    await cloudinary.uploader.destroy(media.publicId, { resource_type: media.type === 'video' ? 'video' : 'image' });
  } catch (err) {
    console.warn('Suppression Cloudinary impossible :', media.publicId, err.message);
  }
}

// Documents privés des acquéreurs : accès protégé, jamais publics
export function uploadPrivateDocument(file, folder = 'documents') {
  if (!cloudinaryReady()) throw new HttpError(503, 'Le stockage des documents (Cloudinary) n’est pas configuré');
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: `${env.cloudinary.folder}/${folder}`, resource_type: 'auto', type: 'authenticated' },
      (err, result) => {
        if (err) return reject(err);
        resolve({ publicId: result.public_id, resourceType: result.resource_type, format: result.format || '', bytes: result.bytes });
      }
    );
    stream.end(file.buffer);
  });
}

// Lien de téléchargement temporaire (10 minutes)
export function privateDownloadUrl(doc) {
  if (!cloudinaryReady()) throw new HttpError(503, 'Le stockage des documents (Cloudinary) n’est pas configuré');
  return cloudinary.utils.private_download_url(doc.publicId, doc.format || '', {
    resource_type: doc.resourceType || 'image',
    type: 'authenticated',
    expires_at: Math.floor(Date.now() / 1000) + 600,
    attachment: false,
  });
}

export async function deletePrivateDocument(doc) {
  if (!doc?.publicId || !cloudinaryReady()) return;
  try {
    await cloudinary.uploader.destroy(doc.publicId, { resource_type: doc.resourceType || 'image', type: 'authenticated' });
  } catch (err) {
    console.warn('Suppression Cloudinary impossible :', doc.publicId, err.message);
  }
}
