# Décisions

## Cahier des charges (session initiale, 2 décembre 2026)

- Web app PWA, usage principal sur tablette, utilisateur unique.
- Contenu généré par IA puis édité. Clé API Anthropic personnelle stockée localement.
- Interactivité : animations et transitions, quiz et sondages live, navigation non linéaire, médias intégrés.
- Sorties : export PPTX et mode présentation web.
- Thèmes : corporate moderne, académique sobre, sombre élégant, charte personnelle.
- Dépôt séparé `fomenerene-ai/menelik-slides` (privé).

## Dépendances

| Paquet | Raison |
| --- | --- |
| `@anthropic-ai/sdk`, `zod` | Appels Claude, sorties structurées validées |
| `pptxgenjs` | Génération .pptx native (formes, graphiques, notes, liens) |
| `jszip` | Post-traitement du .pptx : transitions et animations absentes de PptxGenJS |
| `peerjs` | Quiz live en WebRTC sans serveur à héberger |
| `qrcode` | QR code de participation |
| `dexie` | Stockage des présentations (IndexedDB) |
| `zustand` | État de l’éditeur et historique annuler/rétablir |
| `@fontsource-variable/*`, `@fontsource/*` (14 familles) | Polices des thèmes embarquées, hors ligne, rendu identique partout |
| `lucide-react` | Icônes (licence ISC), importées une à une pour limiter le poids |
| `pdfjs-dist` | Import PDF (Mozilla, Apache-2.0) : texte positionné et rendu des pages en images. Chargé à la demande, worker séparé |
| `electron`, `electron-builder`, `electron-updater` | Application de bureau : Chromium embarqué (rendu identique aux tests), installeurs Windows, macOS, Linux, mises à jour depuis GitHub Releases |
| `@capacitor/core`, `cli`, `android`, `app`, `filesystem`, `share` (8.x) | Application Android : même interface en WebView, fichiers Documents, partage des exports, fichiers reçus, bouton retour |
| `jspdf` | Export PDF direct (MIT) : une page par frame, image du rendu réel plus calque de texte invisible (sélection, recherche). Chargé à la demande |

## Choix

- **Formulaire plutôt que glisser-déposer libre** : édition fiable au doigt sur tablette, rendu toujours propre, export PPTX fidèle.
- **Graphiques SVG maison** dans l’app (aucune dépendance), graphiques natifs PowerPoint à l’export.
- **Service worker écrit à la main** : `vite-plugin-pwa` non installable (dépendance Babel absente du registre au moment de l’installation).
- **Live** : serveur public PeerJS pour la seule mise en relation. Si besoin de robustesse (grand amphi, réseau filtré), passer à Firebase ou Supabase Realtime.
- **Animations PPTX** : XML `p:timing` injecté pour les puces (`objectName` `MS_BUILD`). Vérifié par tests unitaires et ouverture LibreOffice ; à confirmer dans PowerPoint.

## Version 2 : toile et blocs (2 décembre 2026)

Demande : « pas de simples slides », un mélange de Gamma et de Prezi, outils et modèles, import de présentations
retravaillées par l’IA, interface vraiment pratique. Réponses au questionnaire : hybride (frames à blocs sur toile
infinie), blocs + calque libre, ordinateur et tablette, thèmes et modèles riches, évolution du même dépôt avec
migration V1. Livraison en trois lots : 1. toile, blocs, calque libre, thèmes, présentation zoom (fait) ;
2. imports (fait) .pptx, PDF, .docx, texte, Markdown, URL et transformations IA ; 3. images (SVG IA, Unsplash,
gpt-image, mes images), partage (HTML autonome, lien Gist), mode présentateur.

- **Frame = unité de contenu** à taille virtuelle fixe (1280 x 720, rond 720 x 720), mise à l’échelle sur la toile.
  Le texte s’ajuste par recherche dichotomique de la taille de base : aucune frame ne déborde.
- **Parcours séparé des frames** : une frame peut être visitée plusieurs fois (vue d’ensemble entre les parties).
- **Caméra** : interpolation du zoom en espace logarithmique avec recul intermédiaire, position pondérée par l’échelle
  (pas de glissement pendant le zoom), transformation appliquée directement au DOM (aucun rendu React par image).
- **Export PPTX par capture du rendu** : chaque frame est rendue hors écran, le DOM est lu (positions, styles calculés)
  et converti en objets natifs. Le .pptx ressemble à l’app sans dupliquer chaque mise en page dans l’exporteur.
  Dégradés et SVG passent en images (foreignObject et canvas). Testé par `scenesToPptx` (unitaire) et par l’E2E.
- **Fichiers V1** : relus et convertis (`migrate.ts`), une frame par slide, liens conservés. Dexie : `version(1)`
  intacte, `version(2)` ajoutée avec conversion des présentations stockées (et conversion à la lecture par sécurité).

## Lot 2 : imports et transformations IA (2 décembre 2026)

Réponses au questionnaire : fidèle puis IA ; page web lue par l’outil web de Claude ; PDF en texte + images ;
transformations disponibles à l’import et dans l’éditeur, sur toute la présentation ou une sélection.

- **Modèle intermédiaire commun** (`src/import/doc.ts`) : chaque analyseur produit une suite de nœuds (titre,
  paragraphe, puce, image, tableau, graphique, citation, notes, saut de diapositive), convertie en frames sans IA.
  Diapositives : une frame chacune. Documents : découpage par titres, 95 mots, 7 puces et un élément lourd
  (image, tableau, graphique) au plus par frame, au-delà une frame « (suite) ».
- **Office sans dépendance de plus** : JSZip (déjà présent) et un petit analyseur XML maison (`xml.ts`), sans DOM,
  donc testable sous Node. PowerPoint : espaces réservés, sinon titre déduit de la plus grande police ; zones
  d’une ligne regroupées en liste ; icônes (moins de 2 % de la surface) ignorées, fonds plein cadre gardés
  dans la bibliothèque d’images ; graphiques relus en graphiques natifs ; notes ; diapositives masquées ignorées.
  SmartArt signalé, non repris.
- **PDF** : pages paysage majoritaires = diapositives (une frame par page), sinon document. Titres repérés par
  rapport à la taille du corps de texte (taille la plus fréquente). Chaque page est rendue en JPEG (1280 px) dans
  la bibliothèque ; une page sans texte (scan) devient une frame image. 80 pages au plus.
- **Page web** : `web_fetch_20260209` limité au domaine demandé (`allowed_domains`), relance sur `pause_turn`,
  restitution en Markdown puis même analyseur que les fichiers .md. Rien ne transite ailleurs que par l’API.
- **Bibliothèque d’images** (`deck.assets`) : images importées, placées ou non, proposées dans « Ajouter une image ».
  Champ facultatif : aucun changement de schéma Dexie.
- **Transformations** (`src/ai/transform.ts`) : refonte visuelle et enrichissement frame par frame (4 appels en
  parallèle, images et éléments libres conservés) ; restructuration en un appel, images réutilisées par référence
  « #n » ; mode Prezi : l’IA ne fait que le plan (parties, conclusion), les bulles et la disposition « thèmes »
  sont calculées. Aperçu avant, après, puis application en une étape annulable (Ctrl+Z).

## Lot 3 : images, partage, présentateur (3 décembre 2026)

- **Sources d’images** (`src/images/sources.ts`) : illustrations SVG dessinées par Claude dans les couleurs du thème,
  photos Unsplash, images générées par OpenAI, « Mes images » et la bibliothèque de la présentation.
  Chaque clé reste dans le navigateur et ne part que vers son propre service.
- **SVG de Claude nettoyé** (`src/images/svg.ts`) : liste blanche de balises et d’attributs, aucun script, aucun
  gestionnaire `on*`, liens internes `#id` seulement, `url()` externes refusées. Analyseur XML maison (sans DOM).
- **Unsplash** selon ses règles d’API : affichage depuis `images.unsplash.com` (pas de copie, y compris dans
  l’export HTML), appel de `download_location` quand une photo est retenue, crédit visible du photographe
  avec liens vers son profil et Unsplash. Requêtes traduites en anglais par Claude.
- **OpenAI** : `POST /v1/images/generations`, modèle `gpt-image-2.6-flare` par défaut (`sunburst` en option),
  JPEG ramené à 1600 px. Le coût est rappelé avant de générer.
- **Remplir les images** : l’IA décrit l’image idéale de chaque frame (`mediaIdea`, plus dans les notes) ;
  un bouton propose une image par emplacement vide, avec aperçu, « Autre » et « Garder », puis applique tout
  en une étape annulable. Toute image retenue rejoint « Mes images » (table Dexie `images`, version 3 ajoutée).
- **Crédits** (`Credit` sur le bloc image et `mediaCredit` sur la frame) : affichés sur la frame et exportés.
- **HTML autonome** (`src/export/standalone.ts`, `player.js`) : rendu réel des frames, styles de l’app et polices
  utilisées (sous-ensembles latins) embarqués, lecteur sans dépendance qui reprend la caméra (vol avec recul,
  rotation), le dévoilement, les liens, la vue d’ensemble et les notes. S’ouvre hors ligne, sauf photos Unsplash.
- **PDF direct** : rendu via SVG `foreignObject` à 2560 x 1440, JPEG, tout dévoilé ; texte invisible posé aux
  positions mesurées pour garder la recherche et le copier-coller. L’impression du navigateur reste disponible.
- **Deuxième écran** : la console (frame, suivante ou étape suivante, notes agrandissables, chrono, rythme, plan)
  pilote une fenêtre « public » par `BroadcastChannel`. L’API Window Management (Chrome, Edge) place la fenêtre
  sur l’autre écran quand elle est autorisée ; sinon elle s’ouvre à côté et se glisse sur le projecteur.
- **Télécommande** : PeerJS comme le direct, identifiant aléatoire plus jeton secret de 16 caractères dans le lien ;
  sans jeton valide, aucune commande n’est acceptée. Le téléphone reçoit notes, titre, suivante et chrono.
- **Répétition** : temps par frame, objectif en minutes, bilan comparé à la répétition précédente, enregistré
  dans la présentation (`deck.rehearsal`). La console s’en sert ensuite pour indiquer l’avance ou le retard.
- **Correctif** : la touche Échap ne fermait pas certains dialogues (écouteur remplacé pendant l’événement) ;
  un sélecteur zustand `?? []` provoquait une boucle de rendu dans « Ajouter une image ».

## Refonte de l’interface : sombre pro, toile au centre (3 décembre 2026)

- **Système visuel** : un seul thème sombre (fond #0C0D11, panneaux #15161C, accent violet #7C6CFF, dégradé
  violet vers rose pour les actions phares). Les frames restent dans les couleurs de leur thème : l’interface
  s’efface derrière le contenu. Polices Inter (interface) et Sora (titres), déjà embarquées. Pas de mode clair :
  un seul jeu de jetons, plus simple à tenir cohérent.
- **Toile au centre** : une présentation de plusieurs frames s’ouvre sur la toile. Double-clic sur une frame,
  sur son numéro ou dans le parcours : la caméra zoome dessus puis bascule en vue Frame. Échap (sans sélection)
  ou l’onglet Toile ressort en zoom arrière jusqu’à la vue précédente, mémorisée par présentation.
  Vol de caméra en échelle logarithmique (zoom perçu régulier), désactivé si « réduire les animations ».
- **Panneaux repliables** : parcours à gauche, inspecteur à droite, chacun masquable (choix gardé dans
  `localStorage`). Barres d’outils flottantes en verre dépoli au-dessus de la scène.
- **Parcours visible** : le rail montre les frames numérotées avec leur titre, réordonnables par glisser-déposer,
  dans les deux vues. Sur la toile, un clic dans le rail fait voler la caméra vers la frame.
- **Accueil vitrine** : grande accroche, trois actions, puis « Mes présentations » en grandes cartes ; le survol
  feuillette le parcours (aperçu animé), dates relatives, menu ⋯. Modèles feuilletables de la même façon.
- Aucune nouvelle dépendance.

## Applications locales : ordinateur et Android (3 décembre 2026)

- **Electron plutôt que Tauri** pour l’ordinateur : Chromium embarqué, donc rendu, export PPTX (mesure du DOM)
  et PDF identiques à la version web testée. Installeur plus lourd (environ 130 Mo), assumé.
- **Capacitor 8 plutôt que 9** pour Android : la 9.0.0 date du 2 décembre 2026 ; les plugins s’alignent encore.
  Passage prévu quand l’écosystème suit.
- **Toutes les dépendances en `devDependencies`** : Vite empaquette l’interface, et le processus principal Electron
  (avec electron-updater) est empaqueté par `vite.electron.config.ts`. L’installeur n’embarque aucun `node_modules`.
- **Couche `src/platform`** : une seule interface (`Platform`) pour web, ordinateur et Android ; l’interface ne
  connaît que `platform.files`, `platform.secrets`, `platform.saveExport`, les commandes et les mises à jour.
  Le code Android est chargé seulement dans l’application Android.
- **Format .menelik** : le JSON de sauvegarde existant (`menelik-slides/2`), images incluses. Réouvrir un fichier
  garde l’identifiant de la présentation (copie de travail et récents cohérents) ; importer en crée un nouveau.
  La bibliothèque IndexedDB reste la copie de travail (fenêtre public, mode présentateur, brouillons).
- **Sécurité Electron** : `contextIsolation`, `sandbox`, pas de Node dans l’interface, protocole `app://menelik`
  (origine stable, pas de `file://`). Le processus principal n’accepte de lire ou d’écrire que les fichiers choisis
  par la personne (dialogue, double-clic, récents) et seulement en `.menelik` ; liens externes vers le navigateur ;
  permissions limitées (écrans multiples, plein écran, caméra).
- **Clés** : `safeStorage` d’Electron (Trousseau, DPAPI, libsecret ou KWallet) ; sous Linux sans trousseau,
  l’application le signale au lieu de prétendre chiffrer. Android : plugin natif maison (`MenelikPlugin.java`,
  AES-GCM, clé dans l’Android Keystore), plutôt qu’un plugin tiers qui tirait iOS et d’autres dépendances.
- **Android** : fichiers dans Documents/Menelik Slides (accessible depuis l’application Fichiers), sélection par
  le sélecteur système, fichiers reçus (`content://`) copiés dans ce dossier car non modifiables sur place.
- **Mises à jour** : electron-updater sur GitHub Releases (Windows, Linux). macOS : installation automatique
  impossible sans signature Apple, donc bandeau avec lien. Android : comparaison avec la dernière version
  GitHub et téléchargement de l’APK.
- **Signatures** : pas de certificat Windows ni Apple pour l’instant (avertissement au premier lancement).
  APK signé par une clé fournie en secrets GitHub, jamais versionnée.
- **Icône** refaite dans la nouvelle identité (M blanc sur dégradé violet), déclinée PWA, bureau et Android.
