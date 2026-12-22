import { Router } from 'express';
import { Lead } from '../../models/Lead.js';
import { Lot } from '../../models/Lot.js';
import { Project } from '../../models/Project.js';
import { Buyer } from '../../models/Buyer.js';
import { Update } from '../../models/Update.js';
import { AuditLog } from '../../models/System.js';
import { LEAD_OPEN_STATUSES } from '../../data/constants.js';
import { asyncHandler } from '../../utils/http.js';
import { lastDays } from '../../services/stats.js';
import { getSettings } from '../../services/settings.js';

// Tableau de bord : prospects, visites, ventes, fréquentation
const router = Router();

const sum = (series, key) => series.reduce((a, d) => a + (d[key] || 0), 0);
function mergeMaps(series, key) {
  const out = {};
  for (const d of series) for (const [k, v] of Object.entries(d[key] || {})) out[k] = (out[k] || 0) + v;
  return out;
}

router.get('/', asyncHandler(async (req, res) => {
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const since = new Date(Date.now() - days * 86400000);
  const settings = await getSettings();
  const overdueBefore = new Date(Date.now() - (settings.followUpHours || 24) * 3600000);
  const in7 = new Date(Date.now() + 7 * 86400000);

  const [series, leadsPeriod, leadsNew, leadsOverdue, reminders, visitsUpcoming, lotStats, salesPeriod, projectsOnline, buyers,
    leadsByType, leadsBySource, leadsByProject, recentLeads, nextVisits, topProjects, recentActivity, recentUpdates] = await Promise.all([
    lastDays(days),
    Lead.countDocuments({ createdAt: { $gte: since } }),
    Lead.countDocuments({ status: 'nouveau' }),
    Lead.countDocuments({ status: 'nouveau', createdAt: { $lt: overdueBefore } }),
    Lead.countDocuments({ nextActionAt: { $lte: new Date(Date.now() + 86400000) }, status: { $in: LEAD_OPEN_STATUSES } }),
    Lead.countDocuments({ 'visit.date': { $gte: new Date(), $lte: in7 }, 'visit.status': { $in: ['demandee', 'confirmee'] } }),
    Lot.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    Lot.countDocuments({ status: 'vendu', statusChangedAt: { $gte: since } }),
    Project.countDocuments({ published: true }),
    Buyer.countDocuments({ active: true }),
    Lead.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: '$type', n: { $sum: 1 } } }]),
    Lead.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: '$source', n: { $sum: 1 } } }]),
    Lead.aggregate([{ $match: { createdAt: { $gte: since }, project: { $ne: null } } }, { $group: { _id: '$project', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 6 },
      { $lookup: { from: 'projects', localField: '_id', foreignField: '_id', as: 'p' } }, { $project: { n: 1, title: { $arrayElemAt: ['$p.title', 0] } } }]),
    Lead.find().sort({ createdAt: -1 }).limit(6).select('ref name type source status createdAt projectSlug lotRef').lean(),
    Lead.find({ 'visit.date': { $gte: new Date() }, 'visit.status': { $in: ['demandee', 'confirmee'] } }).sort({ 'visit.date': 1 }).limit(6)
      .select('ref name phone visit projectSlug lotRef').lean(),
    Project.find({ published: true }).sort({ 'stats.views': -1 }).limit(5).select('title slug stats group').lean(),
    AuditLog.find().sort({ createdAt: -1 }).limit(8).lean(),
    Update.find().sort({ publishedAt: -1 }).limit(4).populate('project', 'title slug').select('title progress publishedAt project').lean(),
  ]);

  const lots = Object.fromEntries(lotStats.map((l) => [l._id, l.n]));
  res.json({
    period: days,
    kpis: {
      visitors: sum(series, 'visitors'),
      pageviews: sum(series, 'pageviews'),
      projectViews: sum(series, 'projectViews'),
      whatsappClicks: sum(series, 'whatsappClicks'),
      assistantQuestions: sum(series, 'assistantQuestions'),
      leadsPeriod, leadsNew, leadsOverdue, reminders, visitsUpcoming,
      lotsAvailable: lots.disponible || 0, lotsReserved: (lots.reserve || 0) + (lots.option || 0), lotsSold: lots.vendu || 0, salesPeriod,
      projectsOnline, buyers,
    },
    series: series.map((d) => ({ day: d.day, visitors: d.visitors, pageviews: d.pageviews, projectViews: d.projectViews, leads: d.leads, whatsappClicks: d.whatsappClicks })),
    sources: mergeMaps(series, 'sources'),
    devices: mergeMaps(series, 'devices'),
    lots,
    leadsByType: Object.fromEntries(leadsByType.map((x) => [x._id, x.n])),
    leadsBySource: Object.fromEntries(leadsBySource.map((x) => [x._id, x.n])),
    leadsByProject: leadsByProject.map((x) => ({ id: x._id, title: x.title, count: x.n })),
    recentLeads, nextVisits, topProjects, recentActivity, recentUpdates,
  });
}));

export default router;
