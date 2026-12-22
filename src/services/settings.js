import { Setting } from '../models/Content.js';

let cache = null;
let cachedAt = 0;

export async function getSettings() {
  if (cache && Date.now() - cachedAt < 60_000) return cache;
  const doc = await Setting.findOne({ key: 'site' }).lean();
  cache = doc || {};
  cachedAt = Date.now();
  return cache;
}

export function clearSettingsCache() {
  cache = null;
}

export function whatsappLink(number, text) {
  const n = String(number || '').replace(/\D/g, '');
  if (!n) return '';
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
