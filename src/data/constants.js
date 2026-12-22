// Valeurs de référence de la plateforme Lasarre Immo

// Rôles de l'équipe
export const ROLES = ['superadmin', 'admin', 'commercial', 'chantier', 'redacteur'];

// Familles de projets présentées sur le site
export const PROJECT_GROUPS = ['programme', 'realisation', 'expertise', 'bien'];
// Types (repris du site actuel)
export const PROJECT_TYPES = ['residence', 'villa', 'commercial', 'public', 'expertise', 'meuble', 'terrain', 'bureau'];
// Avancement
export const PROJECT_PHASES = ['etudes', 'en_cours', 'livre'];
// Offre commerciale
export const OFFER_MODES = ['vente', 'location', 'meuble'];

// Lots
export const LOT_STATUSES = ['disponible', 'option', 'reserve', 'vendu'];
export const LOT_PUBLIC_STATUSES = ['disponible', 'option', 'reserve', 'vendu']; // tout est visible : le client voit ce qui reste
export const LOT_TYPOLOGIES = ['studio', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'duplex', 'penthouse', 'villa', 'local_commercial', 'bureau', 'parking', 'autre'];

// Demandes (prospects)
export const LEAD_TYPES = ['visite', 'lot', 'construction', 'contact', 'information', 'simulation', 'assistant', 'whatsapp'];
export const LEAD_SOURCES = ['formulaire', 'whatsapp', 'assistant', 'simulateur', 'telephone', 'bureau', 'autre'];
export const LEAD_STATUSES = ['nouveau', 'a_rappeler', 'contacte', 'visite_planifiee', 'visite_faite', 'negociation', 'reserve', 'vendu', 'perdu'];
export const LEAD_OPEN_STATUSES = ['nouveau', 'a_rappeler', 'contacte', 'visite_planifiee', 'visite_faite', 'negociation'];
export const LEAD_INTERESTS = ['chaud', 'tiede', 'froid'];
export const VISIT_MODES = ['sur_place', 'video'];
export const VISIT_STATUSES = ['demandee', 'confirmee', 'faite', 'annulee'];

// Projet de construction (formulaire de devis du site actuel)
export const CONSTRUCTION_TYPES = ['villa', 'immeuble', 'commercial', 'renovation', 'autre'];

// Acquéreurs
export const DOCUMENT_KINDS = ['contrat', 'plan', 'recu', 'attestation', 'autre'];
export const STEP_STATUSES = ['a_venir', 'en_cours', 'termine'];

// Étapes types d'un chantier (modifiables projet par projet)
export const DEFAULT_STEPS = [
  { key: 'etudes', title: { fr: 'Études béton armé et fondations', en: 'Structural studies and foundations' } },
  { key: 'gros_oeuvre', title: { fr: 'Gros œuvre', en: 'Structural work' } },
  { key: 'elevation', title: { fr: 'Élévation des étages', en: 'Floors construction' } },
  { key: 'second_oeuvre', title: { fr: 'Second œuvre et finitions', en: 'Finishing works' } },
  { key: 'remise_cles', title: { fr: 'Remise des clés', en: 'Handover of keys' } },
];

export const FAQ_CATEGORIES = ['general', 'achat', 'diaspora', 'construction', 'chantier', 'services'];
