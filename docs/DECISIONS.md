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
| `@fontsource/inter`, `@fontsource/source-serif-4` | Polices embarquées, hors ligne |

## Choix

- **Formulaire plutôt que glisser-déposer libre** : édition fiable au doigt sur tablette, rendu toujours propre, export PPTX fidèle.
- **Graphiques SVG maison** dans l’app (aucune dépendance), graphiques natifs PowerPoint à l’export.
- **Service worker écrit à la main** : `vite-plugin-pwa` non installable (dépendance Babel absente du registre au moment de l’installation).
- **Live** : serveur public PeerJS pour la seule mise en relation. Si besoin de robustesse (grand amphi, réseau filtré), passer à Firebase ou Supabase Realtime.
- **Animations PPTX** : XML `p:timing` injecté pour les puces (`objectName` `MS_BUILD`). Vérifié par tests unitaires et ouverture LibreOffice ; à confirmer dans PowerPoint.
