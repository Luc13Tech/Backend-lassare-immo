import { env } from '../config/env.js';
import { whatsappLink } from './settings.js';

// Envoi d'e-mails par Brevo (offre gratuite : 300 e-mails par jour). Facultatif : sans clé, rien n'est envoyé.
export const emailReady = () => Boolean(env.brevo.apiKey && env.brevo.senderEmail);

export async function sendEmail({ to, name, subject, text }) {
  if (!emailReady() || !to) return false;
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.brevo.apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: env.brevo.senderEmail, name: env.brevo.senderName },
        to: [{ email: to, ...(name ? { name } : {}) }],
        subject,
        textContent: text,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) console.warn('E-mail non envoyé :', res.status, await res.text().catch(() => ''));
    return res.ok;
  } catch (err) {
    console.warn('E-mail non envoyé :', err.message);
    return false;
  }
}

// Lien WhatsApp vers un client (numéro sénégalais à 9 chiffres complété par 221)
export function clientWhatsapp(phone, text) {
  let n = String(phone || '').replace(/\D/g, '');
  if (n.startsWith('00')) n = n.slice(2);
  if (/^7\d{8}$/.test(n)) n = `221${n}`;
  return whatsappLink(n, text);
}

export const spaceUrl = () => `${env.siteUrl}/mon-chantier`;

export function accessMessage(buyer, code, projectTitle, lang = 'fr') {
  return lang === 'en'
    ? `Hello ${buyer.name}, welcome to Lasarre Immo. Follow the progress of your property (${projectTitle}) at ${spaceUrl()}\nReference: ${buyer.ref}\nPersonal code: ${code}\nKeep this code private.`
    : `Bonjour ${buyer.name}, bienvenue chez Lasarre Immo. Suivez l’avancement de votre bien (${projectTitle}) sur ${spaceUrl()}\nRéférence : ${buyer.ref}\nCode personnel : ${code}\nGardez ce code pour vous.`;
}

export function updateMessage(buyer, update, projectTitle, lang = 'fr') {
  const title = update.title?.[lang] || update.title?.fr || '';
  return lang === 'en'
    ? `Hello ${buyer.name}, new update on your site ${projectTitle}: ${title}${update.progress != null ? ` (progress ${update.progress} %)` : ''}. Photos and videos: ${spaceUrl()}`
    : `Bonjour ${buyer.name}, nouvelle étape sur votre chantier ${projectTitle} : ${title}${update.progress != null ? ` (avancement ${update.progress} %)` : ''}. Photos et vidéos : ${spaceUrl()}`;
}
