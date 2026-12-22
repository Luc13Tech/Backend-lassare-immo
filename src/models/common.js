import mongoose from 'mongoose';

// Texte bilingue français / anglais
export const I18n = new mongoose.Schema(
  { fr: { type: String, default: '', trim: true }, en: { type: String, default: '', trim: true } },
  { _id: false }
);

// Média stocké sur Cloudinary (photo ou vidéo)
export const Media = new mongoose.Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, default: '' },
    type: { type: String, enum: ['image', 'video'], default: 'image' },
    width: Number,
    height: Number,
    caption: { type: String, default: '', trim: true, maxlength: 200 },
    step: { type: String, default: '', trim: true, maxlength: 40 }, // ex. etape-3, render-3d
    takenAt: Date,
    // Média repris du site actuel : on ne le supprime jamais de Cloudinary depuis la plateforme
    imported: { type: Boolean, default: false },
  },
  { _id: true }
);

// Note interne de l'équipe
export const Note = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    byName: String,
    at: { type: Date, default: Date.now },
  },
  { _id: true }
);
