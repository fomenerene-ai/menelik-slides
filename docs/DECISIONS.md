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
