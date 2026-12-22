import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { Note } from './common.js';
import { DOCUMENT_KINDS } from '../data/constants.js';

// Document privé d'un acquéreur (contrat, plans, reçus) : stocké sur Cloudinary en accès protégé
const Doc = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    kind: { type: String, enum: DOCUMENT_KINDS, default: 'autre' },
    publicId: { type: String, required: true },
    resourceType: { type: String, default: 'image' },
    format: { type: String, default: '' },
    bytes: Number,
    uploadedAt: { type: Date, default: Date.now },
    uploadedBy: String,
  },
  { _id: true }
);

// Lettres et chiffres faciles à lire (sans 0/O, 1/I/L)
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function generateAccessCode(length = 8) {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i += 1) code += ALPHABET[bytes[i] % ALPHABET.length];
  return code;
}

const buyerSchema = new mongoose.Schema(
  {
    ref: { type: String, required: true, unique: true }, // LA-A-0001
    name: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, required: true, trim: true, maxlength: 40 },
    email: { type: String, trim: true, lowercase: true, maxlength: 160, default: '' },
    country: { type: String, trim: true, maxlength: 80, default: '' },
    lang: { type: String, enum: ['fr', 'en'], default: 'fr' },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    lot: { type: mongoose.Schema.Types.ObjectId, ref: 'Lot', default: null },
    // Échéancier (affichage simple : versements effectués / prévus)
    payments: {
      total: { type: Number, min: 0, default: 0 },
      paid: { type: Number, min: 0, default: 0 },
      nextDueDate: Date,
      note: { type: String, default: '', maxlength: 300 },
    },
    documents: { type: [Doc], default: [] },

    // Accès à l'espace « Mon chantier » : code personnel généré par la plateforme
    codeHash: { type: String, select: false },
    codeVersion: { type: Number, default: 0 },
    codeSetAt: Date,
    active: { type: Boolean, default: true },
    failedAttempts: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, select: false },
    lastLoginAt: Date,
    loginCount: { type: Number, default: 0 },
    logins: { type: [{ at: Date, ip: String, device: String, _id: false }], default: [], select: false },

    notes: { type: [Note], default: [] },
    lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null },
  },
  { timestamps: true }
);

buyerSchema.methods.setCode = async function setCode() {
  const code = generateAccessCode();
  this.codeHash = await bcrypt.hash(code, 10);
  this.codeVersion = (this.codeVersion || 0) + 1; // les anciennes sessions sont fermées
  this.codeSetAt = new Date();
  this.failedAttempts = 0;
  this.lockUntil = undefined;
  return code;
};

buyerSchema.methods.checkCode = function checkCode(code) {
  if (!this.codeHash) return Promise.resolve(false);
  return bcrypt.compare(String(code || '').toUpperCase().replace(/[\s-]/g, ''), this.codeHash);
};

buyerSchema.index({ phone: 1 });

export const Buyer = mongoose.model('Buyer', buyerSchema);
