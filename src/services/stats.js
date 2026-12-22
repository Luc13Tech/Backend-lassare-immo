import { DailyStat, DailyVisitor } from '../models/System.js';
import { todayKey } from '../utils/http.js';

function sourceOf(referrer = '') {
  const r = String(referrer).toLowerCase();
  if (!r) return 'direct';
  if (r.includes('google.')) return 'google';
  if (r.includes('whatsapp') || r.includes('wa.me')) return 'whatsapp';
  if (r.includes('facebook') || r.includes('fb.') || r.includes('instagram') || r.includes('tiktok') || r.includes('t.co') || r.includes('linkedin') || r.includes('youtube')) return 'reseaux_sociaux';
  if (r.includes('bing.') || r.includes('yahoo.') || r.includes('duckduckgo')) return 'autres_moteurs';
  return 'autres_sites';
}

function deviceOf(ua = '') {
  const u = String(ua).toLowerCase();
  if (/ipad|tablet/.test(u)) return 'tablette';
  if (/mobi|android|iphone/.test(u)) return 'telephone';
  return 'ordinateur';
}

const safeKey = (k) => String(k || 'inconnu').replace(/[.$]/g, '_').slice(0, 40);

// Enregistre une visite de page. Un visiteur (identifiant anonyme du navigateur) n'est compté qu'une fois par jour.
export async function recordPageview({ vid, referrer, userAgent }) {
  const day = todayKey();
  const inc = { pageviews: 1 };
  if (vid) {
    try {
      await DailyVisitor.create({ day, vid: String(vid).slice(0, 64) });
      inc.visitors = 1;
      inc[`sources.${safeKey(sourceOf(referrer))}`] = 1;
      inc[`devices.${safeKey(deviceOf(userAgent))}`] = 1;
    } catch {
      // déjà compté aujourd'hui
    }
  }
  await DailyStat.updateOne({ day }, { $inc: inc }, { upsert: true });
}

export async function recordEvent(field, project) {
  const inc = { [field]: 1 };
  if (project) inc[`projects.${safeKey(project)}`] = 1;
  await DailyStat.updateOne({ day: todayKey() }, { $inc: inc }, { upsert: true });
}

export async function lastDays(n = 30) {
  const days = [];
  for (let i = n - 1; i >= 0; i -= 1) days.push(todayKey(new Date(Date.now() - i * 86400000)));
  const docs = await DailyStat.find({ day: { $in: days } }).lean();
  const byDay = Object.fromEntries(docs.map((d) => [d.day, d]));
  return days.map((day) => {
    const d = byDay[day] || {};
    return {
      day,
      visitors: d.visitors || 0,
      pageviews: d.pageviews || 0,
      projectViews: d.projectViews || 0,
      leads: d.leads || 0,
      whatsappClicks: d.whatsappClicks || 0,
      assistantQuestions: d.assistantQuestions || 0,
      sources: d.sources || {},
      devices: d.devices || {},
      projects: d.projects || {},
    };
  });
}
