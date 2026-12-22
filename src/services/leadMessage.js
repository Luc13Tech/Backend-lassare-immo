import { floorLabel } from './serialize.js';

const TYPE_LABEL = {
  visite: 'Demande de visite', lot: 'Intérêt pour un lot', construction: 'Projet de construction', contact: 'Message',
  information: 'Demande d’information', simulation: 'Simulation d’investissement', assistant: 'Demande transmise par l’assistant', whatsapp: 'Contact WhatsApp',
};
const MODE_LABEL = { sur_place: 'sur place', video: 'en vidéo' };
const DETAIL_LABEL = {
  terrainLocation: 'Terrain', terrainSurface: 'Surface du terrain', projectType: 'Type de projet', floorsCount: 'Niveaux', buildingType: 'Type de bâtiment',
  estimatedBudget: 'Budget estimé', price: 'Prix simulé', depositPct: 'Apport', durationMonths: 'Durée', deposit: 'Apport à la réservation',
  monthly: 'Versement mensuel', grossYield: 'Rendement brut estimé', summary: 'Résumé',
};

const money = (n) => `${Math.round(Number(n)).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')} FCFA`;
const dateFr = (d) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// Message WhatsApp prérempli envoyé au PDG, avec toutes les informations utiles
export function leadWhatsappText(lead, { project, lot } = {}) {
  const lines = [`*${TYPE_LABEL[lead.type] || 'Demande'}* · ${lead.ref}`, ''];
  if (lead.name) lines.push(`Nom : ${lead.name}`);
  if (lead.phone) lines.push(`Téléphone : ${lead.phone}`);
  if (lead.email) lines.push(`E-mail : ${lead.email}`);
  if (lead.country) lines.push(`Pays : ${lead.country}${lead.diaspora ? ' (diaspora)' : ''}`);
  if (project) lines.push(`Projet : ${project.title?.fr || project.slug}${project.location ? ` (${project.location})` : ''}`);
  if (lot) {
    const parts = [`Lot ${lot.ref}`, lot.typology, floorLabel(lot.floor), lot.surface ? `${lot.surface} m²` : '', lot.price && !lot.priceOnRequest ? money(lot.price) : ''].filter(Boolean);
    lines.push(parts.join(' · '));
  }
  if (lead.visit?.date || lead.visit?.mode) {
    lines.push(`Visite ${MODE_LABEL[lead.visit.mode] || ''}${lead.visit.date ? ` souhaitée le ${dateFr(lead.visit.date)}` : ''}${lead.visit.slot ? `, ${lead.visit.slot}` : ''}`.replace(/\s+/g, ' ').trim());
  }
  if (lead.budget) lines.push(`Budget : ${money(lead.budget)}`);
  const details = lead.details instanceof Map ? Object.fromEntries(lead.details) : lead.details || {};
  for (const [k, v] of Object.entries(details)) if (v) lines.push(`${DETAIL_LABEL[k] || k} : ${v}`);
  if (lead.attachments?.length) lines.push(`Pièces jointes : ${lead.attachments.length} (voir l’espace de gestion)`);
  if (lead.message) lines.push('', lead.message);
  return lines.join('\n');
}

// Réponse préremplie de l'équipe vers le client
export function leadReplyText(lead, { project, senderName = 'Lasarre Immo' } = {}) {
  const first = (lead.name || '').split(' ')[0];
  const about = project ? ` concernant ${project.title?.fr || 'notre projet'}` : '';
  return lead.lang === 'en'
    ? `Hello ${first}, this is ${senderName}. Thank you for your request${about ? ` about ${project.title?.en || project.title?.fr}` : ''} (ref. ${lead.ref}). `
    : `Bonjour ${first}, ici ${senderName}. Merci pour votre demande${about} (réf. ${lead.ref}). `;
}

export { TYPE_LABEL };
