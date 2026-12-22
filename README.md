# Backend Lasarre Immo

API de la plateforme Lasarre Immo (www.lasarre.immo). Elle gère :

- **Projets et réalisations** : photos et vidéos Cloudinary, textes en français et en anglais, pages Google.
- **Lots en temps réel** : disponible, en option, réservé, vendu.
- **Demandes** : visite, lot, projet de construction, contact, simulation. Chacune est enregistrée, puis envoyée sur le WhatsApp du PDG avec un message prérempli.
- **Prospects et agenda des visites** : rappels et réponse WhatsApp en un clic.
- **Acquéreurs et espace « Mon chantier »** : un code personnel est généré automatiquement ; chaque acquéreur voit les étapes, les photos, les vidéos et ses documents privés.
- **Assistant gratuit**, qui répond par mots-clés avec la FAQ et les projets, plus la recherche par budget et le simulateur d'investissement.
- **Espace de gestion** : rôles, journal des actions, tableau de bord.

Il n'y a ni paiement ni code par SMS sur la plateforme.

Technologies : Node.js 20 ou plus, Express, MongoDB (Mongoose), Cloudinary, JWT.

## Déploiement sur Render

1. **New → Web Service**, puis choisir le dépôt `Luc13Tech/Backend-lassare-immo`.
2. Runtime **Node**. Build : `npm install`. Start : `npm start`.
3. Dans **Environment**, ajouter les variables suivantes (voir `.env.example`) :

| Variable | Valeur |
|---|---|
| `NODE_ENV` | `production` |
| `MONGODB_URI` | lien MongoDB Atlas (dans Atlas, Network Access doit autoriser `0.0.0.0/0` pour Render) |
| `JWT_SECRET` | longue chaîne aléatoire, 64 caractères conseillés |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | clés du compte Cloudinary `qcdvbg7b`, qui contient déjà les médias du site |
| `CORS_ORIGINS` | `https://www.lasarre.immo,https://lasarre.immo,https://lasarre-immo.vercel.app` |
| `SITE_URL` | `https://www.lasarre.immo` |
| `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD` | premier accès à l'administration (10 caractères minimum) |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | facultatif : e-mails automatiques aux acquéreurs |

4. Déployer, puis ouvrir `https://VOTRE-SERVICE.onrender.com/api/health`. La réponse doit contenir `"database":"ok"`.

### Premier démarrage

La base est remplie automatiquement avec le contenu du site actuel, copié tel quel :

- **13 projets et réalisations publiés**, avec leurs 245 photos et vidéos Cloudinary et leurs fiches rédactionnelles.
- **5 biens en brouillon**. Ils viennent du fichier `projects.ts` du site actuel, qui contient des photos d'illustration et des prix d'exemple. La direction doit les vérifier avant de les publier.
- Les **14 services**, les **7 questions de la FAQ** (avec des mots-clés pour l'assistant) et les **coordonnées** : WhatsApp du PDG +221 77 810 73 72, RCCM, NINEA.

Rien n'est jamais écrasé : la reprise ne se fait que si la base est vide. Les médias repris ne sont jamais supprimés de Cloudinary depuis la plateforme. Retirer un de ces médias d'un projet enlève seulement le lien.

## Accès à l'API

| Espace | Préfixe | Connexion |
|---|---|---|
| Public (site) | `/api/public` | aucune |
| Acquéreurs (« Mon chantier ») | `/api/buyer` | référence `LA-A-0001` et code personnel |
| Administration | `/api/admin` | e-mail et mot de passe |

L'en-tête `Authorization: Bearer <jeton>` est utilisé pour les espaces acquéreur et administration.

### Public
- `GET /site` : coordonnées, textes, services, FAQ, réglages du simulateur.
- `GET /projects?group=&type=&phase=&mode=&district=&featured=1` : liste des projets.
- `GET /projects/:slug` : fiche d'un projet avec ses lots, ses mises à jour publiques et ses projets similaires. Les anciennes adresses `/realisations/…` sont acceptées.
- `GET /search?budgetMin=&budgetMax=&typology=F3,F4&bedrooms=&district=&mode=` : recherche intelligente.
- `POST /simulate` : apport, versements, rendement.
- `POST /leads` : visite, lot, contact, information ou simulation. Renvoie `{ ref, whatsapp }`, le lien vers le PDG avec le message prérempli.
- `POST /construction` : projet de construction, en multipart. Jusqu'à 3 pièces jointes (images ou PDF), gardées en accès privé.
- `POST /assistant`, `POST /assistant/handoff` : l'assistant, et le relais vers un conseiller.
- `POST /track` : mesure d'audience anonyme.
- `GET /sitemap.xml`

### Acquéreur
- `POST /login` avec `{ ref, code }`. Après 5 erreurs, l'accès est bloqué 30 minutes.
- `GET /me` : projet, lot, étapes, avancement, mises à jour, documents, échéancier.
- `GET /documents/:id` : lien de téléchargement valable 10 minutes.

### Administration
- `auth` : connexion (5 essais puis blocage de 30 minutes), `me`, changement de mot de passe, déconnexion de tous les appareils.
- `dashboard` : prospects, visites, lots, ventes, fréquentation.
- `projects` :
  - fiche et médias ;
  - lots, avec création rapide de plusieurs étages (`/lots/bulk`) ;
  - étapes et avancement (`/steps`) ;
  - mises à jour de chantier avec photos et vidéos (`/updates`). Les acquéreurs sont prévenus par e-mail automatique si Brevo est configuré, et par WhatsApp en un clic.
- `leads` : liste, agenda des visites (`/visits`), étapes, responsable, rappels, notes, pièces jointes, réponse WhatsApp.
- `buyers` :
  - acquéreurs, avec création automatique du code personnel et envoi par WhatsApp ou e-mail ;
  - nouveau code, blocage, historique des connexions ;
  - documents privés.
- `services`, `faq` (avec mots-clés de l'assistant), `settings` (coordonnées, WhatsApp du PDG, simulateur, textes), `uploads`.
- `users` (super-administrateur uniquement) et `audit` (journal des actions).

### Rôles

| Rôle | Accès |
|---|---|
| `superadmin` | tout |
| `admin` | tout sauf l'équipe |
| `commercial` | projets, lots, prospects, acquéreurs |
| `chantier` | étapes, avancement et mises à jour de chantier |
| `redacteur` | fiches projets, services, FAQ, textes |

## Sécurité

- Mots de passe et codes chiffrés (bcrypt).
- Sessions signées. Elles sont fermées quand le mot de passe change, quand un nouveau code est créé ou quand l'accès est bloqué.
- Limites d'envoi contre les robots, plus un champ caché anti-robots.
- Données nettoyées contre les injections MongoDB.
- CORS limité aux adresses du site, en-têtes de sécurité (helmet).
- Documents des acquéreurs et pièces jointes en accès protégé sur Cloudinary.
- Journal de toutes les actions de l'équipe.

## Développement

```bash
npm install
cp .env.example .env   # renseigner MONGODB_URI et JWT_SECRET
npm run dev
npm run check          # vérifie tous les fichiers
```
