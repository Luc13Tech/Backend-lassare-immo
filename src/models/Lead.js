import mongoose from 'mongoose';
import { Note } from './common.js';
import { LEAD_TYPES, LEAD_SOURCES, LEAD_STATUSES, LEAD_INTERESTS, VISIT_MODES, VISIT_STATUSES } from '../data/constants.js';

// Demande d'un visiteur (prospect) : visite, lot, projet de construction, contact…
const leadSchema = new mongoose.Schema(
  {
    ref: { type: String, required: true, unique: true }, // LA-D-000001
    type: { type: String, enum: LEAD_TYPES, default: 'contact', index: true },
    source: { type: String, enum: LEAD_SOURCES, default: 'formulaire' },
    status: { type: String, enum: LEAD_STATUSES, default: 'nouveau', index: true },
    interest: { type: String, enum: [...LEAD_INTERESTS, null], default: null },

    name: { type: String, trim: true, maxlength: 120, default: '' },
    phone: { type: String, trim: true, maxlength: 40, default: '' },
    email: { type: String, trim: true, lowercase: true, maxlength: 160, default: '' },
    country: { type: String, trim: true, maxlength: 80, default: '' },
    diaspora: { type: Boolean, default: false },
    lang: { type: String, enum: ['fr', 'en'], default: 'fr' },

    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null },
    projectSlug: { type: String, default: '' },
    lot: { type: mongoose.Schema.Types.ObjectId, ref: 'Lot', default: null },
    lotRef: { type: String, default: '' },
    budget: { type: Number, min: 0, default: null },
    message: { type: String, trim: true, maxlength: 3000, default: '' },
    // Informations propres au type de demande (projet de construction, simulation…)
    details: { type: Map, of: String, default: () => new Map() },
    attachments: [{ url: String, publicId: String, name: String, resourceType: String, _id: false }],

    visit: {
      date: Date,
      slot: { type: String, default: '', maxlength: 40 }, // ex. matin, 15 h
      mode: { type: String, enum: [...VISIT_MODES, null], default: null },
      status: { type: String, enum: [...VISIT_STATUSES, null], default: null },
    },

    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    nextActionAt: Date, // rappel
    notes: { type: [Note], default: [] },
    page: { type: String, default: '', maxlength: 300 },
    vid: { type: String, default: '', maxlength: 64, select: false },
    contactedAt: Date,
  },
  { timestamps: true }
);

leadSchema.index({ createdAt: -1 });
leadSchema.index({ 'visit.date': 1 });
leadSchema.index({ nextActionAt: 1 });
leadSchema.index({ phone: 1 });

export const Lead = mongoose.model('Lead', leadSchema);
