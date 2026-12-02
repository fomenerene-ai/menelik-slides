# Menelik Slides : mémoire projet

Présentations pro et interactives générées par IA. React 19 + TypeScript + Vite, PWA tablette, 100 % client.

## Carte

- `src/core/` : `model.ts` (Deck, Slide, 14 mises en page), `themes.ts`, `store.ts` (zustand, historique, `slideOps`), `db.ts` (Dexie), `settings.ts` (localStorage), `io.ts` (JSON), `build.ts` (étapes de dévoilement).
- `src/ai/` : `schema.ts` (schéma zod des sorties structurées, conversions), `generate.ts` (deck complet, réécriture d’une slide).
- `src/export/pptx.ts` : PptxGenJS puis post-traitement XML (JSZip) pour transitions et animations de puces.
- `src/live/` : `protocol.ts` (messages, `Tally`), `host.ts` (PeerJS côté présentateur).
- `src/ui/` : `SlideView.tsx` (rendu 1280 x 720 mis à l’échelle), `Chart.tsx` (SVG), `slide.css`, `app.css`.
- `src/features/` : home, wizard, editor (`ContentPanel`, `fields`), present, audience (`#/join/<id>`), settings.

## Conventions

- Interface en français, tutoiement. Jamais de tiret cadratin ou demi-cadratin dans les textes visibles.
- TypeScript strict + `noUncheckedIndexedAccess`. Aucun `any`.
- Nouvelle mise en page : `LAYOUTS` + `LAYOUT_LABELS` + `blankSlide` (model), `renderBody` (SlideView), `render` (pptx), schéma et prompt IA, `ContentPanel`.
- Appels IA : SDK `@anthropic-ai/sdk`, `beta.messages.stream`, sorties structurées zod, `fallbacks: 'default'`. Modèle par défaut `claude-opus-5-5`.
- Schéma Dexie : ne jamais modifier `version(1)`.
- Toute nouvelle dépendance : entrée dans `docs/DECISIONS.md`.

## Commandes

`npm test`, `npm run typecheck`, `npm run build`, `npm run test:e2e`, `npm run test:live`.
En cloud : `PLAYWRIGHT_PATH=$(npm root -g)/playwright npm run test:e2e`. Vérifier un .pptx : `PPTX_OUT=dossier npx vitest run tests/unit/pptx.test.ts` puis `soffice --headless --convert-to pdf`.
