import mongoose from 'mongoose';
import { I18n, Media } from './common.js';
import { PROJECT_GROUPS, PROJECT_TYPES, PROJECT_PHASES, OFFER_MODES, STEP_STATUSES } from '../data/constants.js';

const Spec = new mongoose.Schema({ label: { type: String, trim: true, maxlength: 80 }, value: { type: String, trim: true, maxlength: 200 } }, { _id: false });
const QA = new mongoose.Schema({ question: { type: String, trim: true, maxlength: 300 }, answer: { type: String, trim: true, maxlength: 3000 } }, { _id: false });

// Étape du chantier (suivi visible par les acquéreurs)
const Step = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true, maxlength: 40 },
    title: { type: I18n, default: () => ({}) },
    status: { type: String, enum: STEP_STATUSES, default: 'a_venir' },
    date: Date,
  },
  { _id: true }
);

const projectSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9-]{2,90}$/ },
    code: { type: String, trim: true, uppercase: true, maxlength: 12 }, // court, pour les références des lots (ex. RL)
    group: { type: String, enum: PROJECT_GROUPS, default: 'programme' },
    type: { type: String, enum: PROJECT_TYPES, default: 'residence' },
    phase: { type: String, enum: [...PROJECT_PHASES, null], default: null },

    title: { type: I18n, default: () => ({}) },
    // Libellés affichés tels quels (repris du site actuel)
    labels: {
      typeLabel: { type: String, default: '', trim: true, maxlength: 60 },
      badge: { type: String, default: '', trim: true, maxlength: 60 },
      categoryBadge: { type: String, default: '', trim: true, maxlength: 60 },
      statuts: { type: [String], default: [] },
    },
    location: { type: String, default: '', trim: true, maxlength: 160 },
    district: { type: String, default: '', trim: true, maxlength: 80 }, // quartier, pour la recherche
    city: { type: String, default: 'Dakar', trim: true, maxlength: 80 },
    geo: { lat: Number, lng: Number },

    summary: { type: I18n, default: () => ({}) },
    description: { type: I18n, default: () => ({}) },
    features: { type: [I18n], default: [] },
    specs: { type: [Spec], default: [] },
    amenities: { type: [String], default: [] },

    // Offre commerciale
    offer: {
      modes: { type: [{ type: String, enum: OFFER_MODES }], default: [] },
      priceFrom: { type: Number, min: 0, default: null },
      priceText: { type: String, default: '', trim: true, maxlength: 80 },
      priceNote: { type: String, default: '', trim: true, maxlength: 80 },
      deliveryDate: { type: String, default: '', trim: true, maxlength: 40 }, // ex. Décembre 2027
    },

    media: { type: [Media], default: [] },
    videoTour: { type: String, default: '', trim: true, maxlength: 400 }, // visite vidéo (lien)

    // Suivi de chantier
    progress: { type: Number, min: 0, max: 100, default: 0 },
    steps: { type: [Step], default: [] },

    // Page rédactionnelle (réalisations) et référencement
    editorial: {
      buildingType: { type: String, default: '', maxlength: 160 },
      statusText: { type: String, default: '', maxlength: 80 },
      introTitle: { type: String, default: '', maxlength: 200 },
      paragraphs: { type: [String], default: [] },
      specsList: { type: [Spec], default: [] },
      faq: { type: [QA], default: [] },
    },
    seo: {
      title: { type: String, default: '', trim: true, maxlength: 120 },
      description: { type: String, default: '', trim: true, maxlength: 300 },
      legacySlug: { type: String, default: '', trim: true, maxlength: 90 }, // ancienne adresse /realisations/…
    },

    published: { type: Boolean, default: true },
    featured: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
    stats: { views: { type: Number, default: 0 }, whatsappClicks: { type: Number, default: 0 } },
    importNote: { type: String, default: '' }, // ex. contenu d'exemple du site actuel, à vérifier
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

projectSchema.index({ published: 1, group: 1, order: 1 });
projectSchema.index({ 'seo.legacySlug': 1 });

export const Project = mongoose.model('Project', projectSchema);
