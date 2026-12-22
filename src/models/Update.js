import mongoose from 'mongoose';
import { I18n, Media } from './common.js';

// Mise à jour de chantier publiée par l'équipe (photos, vidéos, message aux acquéreurs)
const updateSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    title: { type: I18n, default: () => ({}) },
    message: { type: I18n, default: () => ({}) },
    stepKey: { type: String, default: '', maxlength: 40 },
    progress: { type: Number, min: 0, max: 100, default: null },
    media: { type: [Media], default: [] },
    // public : visible aussi sur la page du projet ; acquereurs : seulement dans « Mon chantier »
    visibility: { type: String, enum: ['public', 'acquereurs'], default: 'public' },
    publishedAt: { type: Date, default: Date.now },
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    authorName: String,
    // Suivi des envois aux acquéreurs
    notified: {
      email: { type: Number, default: 0 },
      whatsappSent: { type: [mongoose.Schema.Types.ObjectId], default: [] }, // acquéreurs prévenus par WhatsApp (clic de l'équipe)
    },
  },
  { timestamps: true }
);

updateSchema.index({ project: 1, publishedAt: -1 });

export const Update = mongoose.model('Update', updateSchema);
