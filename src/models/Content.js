import mongoose from 'mongoose';
import { I18n } from './common.js';
import { FAQ_CATEGORIES } from '../data/constants.js';

// Service proposé (construction, études, gros œuvre…) — repris du site actuel
const serviceSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    title: { type: I18n, default: () => ({}) },
    category: { type: String, default: '', trim: true, maxlength: 80 },
    offerings: { type: [String], default: [] },
    shortDesc: { type: I18n, default: () => ({}) },
    fullDesc: { type: I18n, default: () => ({}) },
    iconName: { type: String, default: '', maxlength: 40 },
    coverImage: { type: String, default: '' },
    examples: [{ title: String, location: String, phase: String, imageUrl: String, description: String, _id: false }],
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
export const Service = mongoose.model('Service', serviceSchema);

// Questions fréquentes : page FAQ et base de réponses de l'assistant
const faqSchema = new mongoose.Schema(
  {
    category: { type: String, enum: FAQ_CATEGORIES, default: 'general' },
    question: { type: I18n, default: () => ({}) },
    answer: { type: I18n, default: () => ({}) },
    keywords: { type: [String], default: [] },
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
    hits: { type: Number, default: 0 },
  },
  { timestamps: true }
);
export const Faq = mongoose.model('Faq', faqSchema);

// Réglages du site (un seul document)
const settingSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'site', unique: true },
    brand: { type: String, default: 'Lasarre Immo' },
    slogan: { type: I18n, default: () => ({}) },
    // WhatsApp du PDG : toutes les demandes y arrivent avec un message prérempli
    whatsappNumber: { type: String, default: '' },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
    address: { type: String, default: '' },
    city: { type: String, default: '' },
    country: { type: String, default: '' },
    hours: { type: String, default: '' },
    socials: { type: Map, of: String, default: () => new Map() },
    legal: {
      rccm: { type: String, default: '' },
      ninea: { type: String, default: '' },
      publisher: { type: String, default: '' },
      host: { type: String, default: '' },
    },
    // Paramètres du simulateur d'investissement
    simulator: {
      depositPct: { type: Number, default: 30, min: 0, max: 100 },
      durationMonths: { type: Number, default: 18, min: 1, max: 120 },
      grossYieldPct: { type: Number, default: 6.4, min: 0, max: 50 },
      note: { type: I18n, default: () => ({}) },
    },
    followUpHours: { type: Number, default: 24, min: 1, max: 720 },
    // Textes modifiables du site (accueil, à propos…), clé → texte bilingue
    content: { type: Map, of: I18n, default: () => new Map() },
  },
  { timestamps: true }
);
export const Setting = mongoose.model('Setting', settingSchema);

