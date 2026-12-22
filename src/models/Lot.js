import mongoose from 'mongoose';
import { LOT_STATUSES, LOT_TYPOLOGIES } from '../data/constants.js';
import { Media } from './common.js';

// Lot d'un programme (appartement, local, villa…)
const lotSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    ref: { type: String, required: true, trim: true, uppercase: true, maxlength: 30 }, // ex. 4B
    floor: { type: Number, default: 0, min: -3, max: 60 }, // 0 = rez-de-chaussée
    typology: { type: String, enum: LOT_TYPOLOGIES, default: 'F3' },
    surface: { type: Number, min: 0, default: null }, // m²
    rooms: { type: Number, min: 0, default: null },
    bedrooms: { type: Number, min: 0, default: null },
    bathrooms: { type: Number, min: 0, default: null },
    orientation: { type: String, default: '', trim: true, maxlength: 60 },
    features: { type: [String], default: [] },
    price: { type: Number, min: 0, default: null },
    priceOnRequest: { type: Boolean, default: false },
    rentPerMonth: { type: Number, min: 0, default: null }, // pour le simulateur de rendement
    status: { type: String, enum: LOT_STATUSES, default: 'disponible', index: true },
    plan: { type: Media, default: undefined },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'Buyer', default: null },
    statusChangedAt: Date,
    note: { type: String, default: '', trim: true, maxlength: 500 }, // interne
  },
  { timestamps: true }
);

lotSchema.index({ project: 1, ref: 1 }, { unique: true });
lotSchema.index({ status: 1, price: 1 });

export const Lot = mongoose.model('Lot', lotSchema);
