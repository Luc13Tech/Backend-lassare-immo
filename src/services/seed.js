import { readFileSync } from 'node:fs';
import { User } from '../models/User.js';
import { Project } from '../models/Project.js';
import { Service, Faq, Setting } from '../models/Content.js';
import { DEFAULT_STEPS } from '../data/constants.js';
import { env } from '../config/env.js';

// Données reprises du site actuel (dépôt cedricbenoitdieme-sys/Lasarre-immo), copiées telles quelles
const legacy = JSON.parse(readFileSync(new URL('../data/legacy.json', import.meta.url), 'utf8'));

const fr = (text) => ({ fr: String(text || ''), en: '' });

function phaseOf(p) {
  const s = (p.statuts || []).join(' ').toLowerCase();
  const st = (p.editorial?.statusText || '').toLowerCase();
  if (p.group === 'expertise') return null;
  if (s.includes('en cours')) return 'en_cours';
  if (s.includes('réalisation') || st.includes('livr') || st.includes('réalis')) return 'livre';
  return null;
}

function projectFromLegacy(p) {
  const statuts = p.statuts || [];
  const forSale = statuts.some((s) => /vendre/i.test(s));
  const forRent = statuts.some((s) => /louer/i.test(s));
  const group = p.group === 'expertise' ? 'expertise' : forSale || forRent ? 'programme' : 'realisation';
  const phase = phaseOf(p);
  const e = p.editorial;
  return {
    slug: p.slug,
    group,
    type: p.type,
    phase,
    title: fr(p.title),
    labels: { typeLabel: p.typeLabel || '', badge: p.badge || '', categoryBadge: p.categoryBadge || '', statuts },
    location: p.location || '',
    district: (p.location || '').split(',')[0].trim(),
    features: (p.features || []).map(fr),
    offer: { modes: [...(forSale ? ['vente'] : []), ...(forRent ? ['location'] : [])] },
    media: p.media,
    steps: group === 'programme' || phase === 'en_cours' ? DEFAULT_STEPS.map((s) => ({ ...s, status: 'a_venir' })) : [],
    editorial: e ? { buildingType: e.buildingType, statusText: e.statusText, introTitle: e.introTitle, paragraphs: e.paragraphs, specsList: e.specsList, faq: e.faq } : undefined,
    seo: { title: e?.metaTitle || '', description: e?.metaDescription || '', legacySlug: e?.legacySlug || '' },
    published: true,
    order: p.order,
  };
}

const OFFER_TYPE = { immeubles: 'residence', villas: 'villa', commerces: 'commercial', meubles: 'meuble' };
const OFFER_MODE = { sale: ['vente'], rent: ['location'] };

// Biens du fichier projects.ts du site actuel : photos d'illustration et prix d'exemple.
// Repris en brouillon (non publiés) pour que la direction confirme ou corrige avant publication.
function offerFromLegacy(o, i) {
  return {
    slug: o.slug,
    group: 'bien',
    type: OFFER_TYPE[o.category] || 'residence',
    phase: o.badgeType === 'progress' ? 'en_cours' : null,
    title: fr(o.title),
    labels: { badge: o.badge, categoryBadge: o.badge, typeLabel: '', statuts: o.status ? [o.status] : [] },
    location: o.location,
    district: (o.location || '').split(',')[0].trim(),
    summary: fr(o.description),
    description: fr(o.longDescription),
    specs: (o.specs || []).map((s) => ({ label: s.label, value: s.value })),
    offer: { modes: OFFER_MODE[o.badgeType] || [], priceText: o.priceText || '', priceNote: o.priceNote || '' },
    media: o.imageUrl ? [{ url: o.imageUrl, type: 'image', caption: o.illustrationNotice || '', imported: true }] : [],
    featured: Boolean(o.featured),
    published: false,
    order: 100 + i,
    importNote: 'Exemple du site actuel (photo d’illustration, prix indicatif) : à vérifier avant publication.',
  };
}

function serviceFromLegacy(s, i) {
  return {
    slug: s.id,
    title: fr(s.title),
    category: s.category,
    offerings: s.offerings || [],
    shortDesc: fr(s.shortDesc),
    fullDesc: fr(s.fullDesc),
    iconName: s.iconName || '',
    coverImage: s.coverImage || '',
    examples: (s.realizations || []).map((r) => ({ title: r.title, location: r.location, phase: r.phase, imageUrl: r.imageUrl, description: r.description })),
    order: i,
  };
}

// Mots-clés de l'assistant pour les questions reprises de la FAQ du site actuel
const FAQ_META = [
  { category: 'achat', keywords: ['vefa', 'garantie', 'garanties', 'titre foncier', 'notaire', 'contrat', 'juridique', 'securite'] },
  { category: 'diaspora', keywords: ['diaspora', 'etranger', 'distance', 'suivre', 'suivi', 'france', 'procuration', 'chantier'] },
  { category: 'construction', keywords: ['normes', 'beton', 'qualite', 'bael', 'eurocode', 'controle'] },
  { category: 'construction', keywords: ['budget', 'cout', 'prix', 'combien', 'm2', 'metre carre', 'tarif'] },
  { category: 'construction', keywords: ['delai', 'delais', 'duree', 'combien de temps', 'mois', 'livraison'] },
  { category: 'services', keywords: ['solaire', 'photovoltaique', 'energie', 'videosurveillance', 'camera', 'alarme', 'securite'] },
  { category: 'construction', keywords: ['devis', 'estimation', 'etude', 'faisabilite', 'chiffrage'] },
];

function settingsFromLegacy(c) {
  return {
    key: 'site',
    brand: c.name,
    slogan: { fr: c.slogan, en: 'Build today, value tomorrow' },
    whatsappNumber: String(c.whatsappUrl || c.whatsapp).replace(/\D/g, ''),
    phone: c.phone,
    email: c.email,
    address: c.address,
    city: c.city,
    country: c.country,
    hours: c.hours,
    socials: c.socials,
    legal: c.legal,
    simulator: { note: { fr: 'Simulation indicative, à confirmer avec votre conseiller Lasarre Immo.', en: 'Indicative simulation, to be confirmed with your Lasarre Immo advisor.' } },
  };
}

// Données de départ : insérées uniquement si elles n'existent pas. Rien n'est jamais écrasé ni supprimé.
export async function seed() {
  if (!(await Setting.exists({ key: 'site' }))) {
    await Setting.create(settingsFromLegacy(legacy.company));
    console.log('Réglages du site créés (coordonnées du site actuel)');
  }
  if ((await Project.countDocuments()) === 0) {
    const projects = legacy.projects.map(projectFromLegacy);
    const slugs = new Set(projects.map((p) => p.slug));
    const offers = legacy.offers.filter((o) => !slugs.has(o.slug)).map(offerFromLegacy);
    await Project.insertMany([...projects, ...offers]);
    console.log(`Projets repris du site actuel : ${projects.length} publiés, ${offers.length} en brouillon à vérifier`);
  }
  if ((await Service.countDocuments()) === 0) {
    await Service.insertMany(legacy.services.map(serviceFromLegacy));
    console.log(`Services repris : ${legacy.services.length}`);
  }
  if ((await Faq.countDocuments()) === 0) {
    await Faq.insertMany(legacy.faq.map((f, i) => ({ question: fr(f.question), answer: fr(f.answer), order: i, ...(FAQ_META[i] || { category: 'general', keywords: [] }) })));
    console.log(`Questions de la FAQ reprises : ${legacy.faq.length}`);
  }
  if (!(await User.exists({ role: 'superadmin' }))) {
    const { email, password, name } = env.superAdmin;
    if (email && password && password.length >= 10) {
      const user = new User({ email, name, role: 'superadmin' });
      await user.setPassword(password);
      await user.save();
      console.log(`Super-administrateur créé : ${email}`);
    } else {
      console.warn('Aucun super-administrateur : renseignez SUPERADMIN_EMAIL et SUPERADMIN_PASSWORD (10 caractères minimum).');
    }
  }
}

export { legacy };
