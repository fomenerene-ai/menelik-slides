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
2. imports .pptx, PDF, .docx, texte, Markdown, URL et transformations IA ; 3. images (SVG IA, Unsplash,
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
