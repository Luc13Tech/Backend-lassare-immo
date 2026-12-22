import mongoose from 'mongoose';

// Compteurs des références (LA-D-000001…)
const counterSchema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } });
export const Counter = mongoose.model('Counter', counterSchema);

// Journal des actions de l'équipe
const auditSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    userName: String,
    action: { type: String, required: true },
    entity: String,
    entityId: String,
    details: String,
    ip: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
auditSchema.index({ createdAt: -1 });
export const AuditLog = mongoose.model('AuditLog', auditSchema);

// Statistiques de visite par jour (comptées par la plateforme elle-même)
const dailyStatSchema = new mongoose.Schema({
  day: { type: String, required: true, unique: true }, // AAAA-MM-JJ
  visitors: { type: Number, default: 0 },
  pageviews: { type: Number, default: 0 },
  projectViews: { type: Number, default: 0 },
  leads: { type: Number, default: 0 },
  whatsappClicks: { type: Number, default: 0 },
  assistantQuestions: { type: Number, default: 0 },
  sources: { type: Map, of: Number, default: () => new Map() },
  devices: { type: Map, of: Number, default: () => new Map() },
  projects: { type: Map, of: Number, default: () => new Map() },
});
export const DailyStat = mongoose.model('DailyStat', dailyStatSchema);

// Visiteurs uniques du jour (identifiant anonyme, effacé après 2 jours)
const dailyVisitorSchema = new mongoose.Schema({
  day: { type: String, required: true },
  vid: { type: String, required: true },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 48 },
});
dailyVisitorSchema.index({ day: 1, vid: 1 }, { unique: true });
export const DailyVisitor = mongoose.model('DailyVisitor', dailyVisitorSchema);
