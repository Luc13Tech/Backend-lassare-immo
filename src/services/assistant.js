import { Faq } from '../models/Content.js';
import { Project } from '../models/Project.js';
import { Lot } from '../models/Lot.js';
import { normalize } from '../utils/http.js';
import { getSettings, whatsappLink } from './settings.js';
import { publicProjectCard, publicLot } from './serialize.js';

// Assistant gratuit, sans service d'IA payant : il répond avec la FAQ gérée dans l'administration,
// les projets et les lots publiés, et des réponses guidées (visite, construction, simulateur, suivi de chantier).

const STOP = new Set('le la les un une des de du d l et ou a au aux en est ce que qui quoi pour par sur dans je j me mon ma mes vous votre vos nous il elle on y ne pas plus avec the a an of to is are i my you your do does can how what'.split(' '));

const TYPOLOGY_WORDS = {
  studio: ['studio'], F2: ['f2', '1 chambre', 'une chambre', 'one bedroom'], F3: ['f3', '2 chambres', 'deux chambres', 'two bedrooms'],
  F4: ['f4', '3 chambres', 'trois chambres', 'three bedrooms'], F5: ['f5', '4 chambres', 'quatre chambres', 'four bedrooms'],
  penthouse: ['penthouse'], villa: ['villa', 'villas'], local_commercial: ['local', 'boutique', 'commerce', 'commercial', 'shop'], bureau: ['bureau', 'bureaux', 'office'],
};
const INTENTS = {
  visite: ['visite', 'visiter', 'voir le', 'rendez vous', 'rdv', 'visit', 'viewing'],
  construction: ['construire', 'construction', 'terrain', 'batir', 'devis', 'plan', 'build', 'my land', 'mon terrain', 'r+1', 'r+2'],
  simulateur: ['simuler', 'simulation', 'simulateur', 'apport', 'mensualite', 'versement', 'versements', 'rendement', 'rentabilite', 'investir', 'investissement', 'invest', 'yield'],
  chantier: ['mon chantier', 'avancement', 'suivi', 'suivre', 'ou en est', 'acquereur', 'progress'],
  achat: ['acheter', 'achat', 'appartement', 'appartements', 'logement', 'disponible', 'disponibles', 'lot', 'lots', 'buy', 'apartment', 'flat'],
  location: ['louer', 'location', 'meuble', 'meublee', 'rent', 'furnished'],
};

function tokens(text) {
  return normalize(text).split(' ').filter((w) => w.length > 1 && !STOP.has(w));
}

export function parseBudget(text) {
  let t = normalize(text);
  // « 85 000 000 » → 85000000 (répété : les groupes se chevauchent)
  for (let prev = ''; prev !== t;) { prev = t; t = t.replace(/(\d)\s+(\d{3})(?!\d)/g, '$1$2'); }
  const m = t.match(/(\d+(?:[.,]\d+)?)\s*(millions?|million|m|mds?|milliards?|k)?\b/);
  if (!m) return null;
  let n = parseFloat(m[1].replace(',', '.'));
  const unit = m[2] || '';
  if (/^m(illions?)?$|^million$/.test(unit)) n *= 1_000_000;
  else if (/^md|^milliard/.test(unit)) n *= 1_000_000_000;
  else if (unit === 'k') n *= 1_000;
  if (n < 1_000_000) return null; // trop petit pour un budget immobilier en FCFA
  return n;
}

function detect(text, dict) {
  const t = ` ${normalize(text)} `;
  return Object.entries(dict).filter(([, words]) => words.some((w) => t.includes(` ${normalize(w)} `))).map(([k]) => k);
}

const GUIDED = {
  visite: {
    fr: 'Vous pouvez réserver une visite sur place ou en vidéo depuis la page de chaque projet. Votre demande arrive directement chez notre direction sur WhatsApp.',
    en: 'You can book an on-site or video visit from each project page. Your request goes straight to our management on WhatsApp.',
  },
  construction: {
    fr: 'Vous avez un terrain ? Décrivez votre projet (villa, R+1, R+2…) dans le formulaire « Projet de construction » : un conseiller vous recontacte pour un premier échange.',
    en: 'You own a plot? Describe your project (villa, R+1, R+2…) in the “Construction project” form: an advisor will get back to you.',
  },
  simulateur: {
    fr: 'Le simulateur d’investissement calcule l’apport à la réservation, les versements pendant le chantier et le rendement locatif estimé.',
    en: 'The investment simulator calculates the booking deposit, the payments during construction and the estimated rental yield.',
  },
  chantier: {
    fr: 'Si vous êtes acquéreur, l’espace « Mon chantier » vous montre les étapes, les photos, les vidéos et vos documents, avec votre référence et votre code personnel.',
    en: 'If you are a buyer, the “My site” area shows the steps, photos, videos and your documents, with your reference and personal code.',
  },
};

export async function answer(message, lang = 'fr') {
  const en = lang === 'en';
  const settings = await getSettings();
  const text = String(message || '').slice(0, 500);
  const words = tokens(text);
  const norm = ` ${normalize(text)} `;

  const intents = detect(text, INTENTS);
  const typologies = detect(text, TYPOLOGY_WORDS);
  const budget = parseBudget(text);

  // Quartier ou projet cité
  const projects = await Project.find({ published: true }).select('slug title location district group offer media labels phase progress featured summary seo').lean();
  const named = projects.filter((p) => {
    const keys = [p.title?.fr, p.district, ...(String(p.location || '').split(/[,/]/))].map((k) => normalize(k)).filter((k) => k.length >= 4);
    return keys.some((k) => norm.includes(` ${k} `) || (k.includes(' ') && norm.includes(k)));
  });

  // 1. Lots disponibles si la question parle d'achat, de budget ou de typologie
  let lots = [];
  const wantsLots = intents.includes('achat') || budget || typologies.length;
  if (wantsLots) {
    const sellable = projects.filter((p) => p.group === 'programme' || p.group === 'bien');
    const scope = named.length ? named.filter((p) => sellable.includes(p)) : sellable;
    const q = { status: 'disponible', project: { $in: (scope.length ? scope : sellable).map((p) => p._id) } };
    if (typologies.length) q.typology = { $in: typologies };
    if (budget) q.$or = [{ priceOnRequest: true }, { price: { $lte: budget * 1.1 } }];
    const found = await Lot.find(q).sort({ price: 1 }).limit(4).lean();
    const byId = Object.fromEntries(projects.map((p) => [String(p._id), p]));
    lots = found.map((l) => ({ ...publicLot(l), project: { slug: byId[String(l.project)]?.slug, title: byId[String(l.project)]?.title } }));
  }

  // 2. Meilleure réponse de la FAQ
  const faqs = await Faq.find({ active: true }).lean();
  let best = null;
  let bestScore = 0;
  for (const f of faqs) {
    const qWords = tokens(f.question?.fr).concat(tokens(f.question?.en));
    const kw = (f.keywords || []).map(normalize);
    let score = 0;
    for (const w of words) {
      if (qWords.includes(w)) score += 2;
      if (kw.includes(w)) score += 3;
    }
    for (const k of kw) if (k.includes(' ') && norm.includes(` ${k} `)) score += 4;
    if (score > bestScore) { bestScore = score; best = f; }
  }
  const faqHit = best && bestScore >= 4;
  if (faqHit) await Faq.updateOne({ _id: best._id }, { $inc: { hits: 1 } });

  const parts = [];
  if (faqHit) parts.push(best.answer?.[lang] || best.answer?.fr);
  for (const i of ['visite', 'construction', 'simulateur', 'chantier']) {
    if (intents.includes(i) && !(faqHit && i === 'construction' && best.category === 'construction')) parts.push(GUIDED[i][lang] || GUIDED[i].fr);
  }
  if (wantsLots) {
    parts.push(lots.length
      ? (en ? 'Here are available units that match your request:' : 'Voici des lots disponibles qui correspondent à votre demande :')
      : (en ? 'No available unit matches exactly right now. An advisor can suggest alternatives on WhatsApp.' : 'Aucun lot disponible ne correspond exactement pour le moment. Un conseiller peut vous proposer d’autres options sur WhatsApp.'));
  }
  if (!parts.length && named.length) parts.push(en ? 'Here is the project you mentioned:' : 'Voici le projet dont vous parlez :');
  if (!parts.length) {
    parts.push(en
      ? 'I am not sure I understood. You can ask me about our projects, available units, visits, construction or the simulator, or write directly to our management on WhatsApp.'
      : 'Je ne suis pas sûr d’avoir bien compris. Posez-moi une question sur nos projets, les lots disponibles, une visite, une construction ou le simulateur, ou écrivez directement à notre direction sur WhatsApp.');
  }

  const waText = en ? `Hello Lasarre Immo, I have a question: ${text}` : `Bonjour Lasarre Immo, j’ai une question : ${text}`;
  return {
    answer: parts.join('\n\n'),
    faq: faqHit ? { id: best._id, question: best.question } : null,
    projects: named.slice(0, 3).map((p) => publicProjectCard(p)),
    lots,
    intents,
    criteria: { budget, typologies },
    actions: intents.filter((i) => GUIDED[i]),
    whatsapp: whatsappLink(settings.whatsappNumber, waText),
  };
}
