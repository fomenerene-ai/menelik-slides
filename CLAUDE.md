# Menelik Slides : mémoire projet

Présentations splendides : blocs intelligents (façon Gamma) posés dans des frames sur une toile infinie (façon Prezi).
React 19 + TypeScript + Vite, PWA ordinateur et tablette, 100 % client.

## Carte

- `src/core/` : `model.ts` (Deck V2 : frames, path, canvas ; Block, 17 types ; Elem, calque libre ; `defaultBlock`, `convertBlock`), `model-v1.ts` + `migrate.ts` (lecture des fichiers V1), `ops.ts` (opérations pures sur le deck), `arrange.ts` (dispositions, `topics`), `build.ts` (plan de dévoilement), `templates.ts` (22 frames, 8 modèles), `themes.ts` (12 thèmes, `toneColors`, `resolveColor`), `rich.ts` (HTML restreint), `store.ts` (zustand, historique, `coalesce`, `focusFrame` et `camTarget` pour le vol de caméra), `db.ts` (Dexie), `settings.ts`, `io.ts` (JSON).
- `src/ai/` : `schema.ts` (schéma zod, `toBlock`, `toFrame`, `fromFrame`), `generate.ts` (deck complet, `rewriteFrame`, `QUICK_ACTIONS`, `client`, `explain`), `transform.ts` (refonte, restructuration, mode Prezi, enrichissement ; références d’images `#n`, `replaceFrames`).
- `src/import/` : `doc.ts` (modèle intermédiaire `Doc`, `docToFrames`, `docToDeck`), `xml.ts` (XML sans DOM, relations OOXML), `pptx.ts`, `docx.ts`, `pdf.ts` (pdf.js à la demande, `pagesToDoc` pur), `markdown.ts` (+ texte brut), `url.ts` (outil `web_fetch` de Claude), `index.ts` (`readFile`, formats).
- `src/images/` : `sources.ts` (illustration SVG Claude, Unsplash avec crédit et suivi de téléchargement, OpenAI), `svg.ts` (`sanitizeSvg`), `slots.ts` (`emptySlots`, `applySlots`).
- `src/ui/` : `FrameView.tsx` (rendu 1280 x 720 ou rond 720 x 720, ajustement auto, `ElemView`, `ScaledFrame`), `blocks.tsx` (`BlockView`, `Icon`), `Editable.tsx`, `decor.ts`, `Chart.tsx`, `icons.ts` (`ICONS` proposées, `UI_ICONS`), `frame.css`, `app.css`.
- `src/export/` : `capture.ts` (rendu hors écran puis lecture du DOM via `data-x`), `scene.ts` (types, couleurs), `pptx.ts` (`scenesToPptx`, post-traitement XML : transitions, apparitions par étape `MS_S<étape>_<n>`), `standalone.ts` (`exportHtml`, `exportPdf` via jsPDF), `player.js` (lecteur autonome, importé en `?raw`).
- `src/live/` : `protocol.ts`, `host.ts` (PeerJS), `remote.ts` (télécommande, jeton secret).
- `src/platform/` : `types.ts` (`Platform`, commandes), `index.ts` (`initPlatform`, `platform`), `web.ts`, `desktop.ts` (pont `window.menelikNative`, `bridge.ts`), `android.ts` (Capacitor, plugin natif `Menelik`), `files.ts` (.menelik : ouvrir, enregistrer, enregistrement auto), `save.ts` (`saveBlob` pour tous les exports), `commands.ts` (menus natifs, `useCommand`), `notify.ts` (toasts), `release.ts` (versions GitHub), `NativeShell.tsx`.
- `electron/` : `main.ts` (protocole `app://menelik`, IPC validé, menus, `safeStorage`, electron-updater), `preload.ts`. Empaqueté par `vite.electron.config.ts` ; installeurs `electron-builder.yml`.
- `android/` : projet Capacitor ; `MenelikPlugin.java` (coffre Keystore, lecture `content://`, liens). Version lue dans package.json.
- `src/core/rehearsal.ts` : chrono par frame, objectif, rythme (pur).
- `src/features/` : home (`ImportDialog`), wizard, transform (`TransformPanel`, `TransformPreview`), editor (`Editor` avec panneaux repliables, `FrameRail` parcours, `SlideStage`, `ElemLayer`, `CanvasView` vol de caméra `flyTo`, `Inspector`, `BlockProps`, `pickers`, `fields`), present (`Present` modes normal, console, audience, rehearse ; `PresenterView`, `Rehearse`, `sync.ts` BroadcastChannel, `camera.ts`), images (`FillImages`), remote (`#/remote/<id>/<jeton>`), audience (`#/join/<id>`), fenêtre public `#/screen/<deckId>/<i>`, settings.

## Conventions

- Interface en français, tutoiement. Jamais de tiret cadratin ou demi-cadratin dans les textes visibles.
- TypeScript strict + `noUncheckedIndexedAccess`. Aucun `any`.
- Nouveau type de bloc : `Block` + `BLOCK_LABELS` + `defaultBlock` (model), `BlockView` (blocks), styles `bk-*` (frame.css), `blockUnits` (build), schéma et conversions IA, `BlockProps`, groupe de `InsertMenu`. Marquer le DOM avec `data-x` pour l’export.
- Appels IA : SDK `@anthropic-ai/sdk`, `beta.messages.stream`, sorties structurées zod via `askStructured` (repli en JSON libre si la grammaire est refusée), `fallbacks: 'default'`. Modèle par défaut `claude-opus-5-5`. Schémas compacts : pas de grande énumération (liste dans la consigne), peu de champs nullables.
- Schéma Dexie : ne jamais modifier une version existante (version 3 : table `images`).
- Sélecteurs zustand : jamais `?? []` ou `?? {}` (nouvelle référence, boucle de rendu) ; utiliser une constante.
- Toute nouvelle dépendance : entrée dans `docs/DECISIONS.md`, en `devDependencies` (l’installeur n’embarque pas `node_modules`).
- Exports et sauvegardes : toujours `saveBlob` (jamais de lien de téléchargement direct). Accès disque : seulement via `platform.files`.

## Commandes

`npm test`, `npm run typecheck`, `npm run build`, `npm run test:e2e`, `npm run test:live`.
En cloud : `PLAYWRIGHT_PATH=$(npm root -g)/playwright npm run test:e2e`. Bureau : `npm run build && npm run electron:build` puis `xvfb-run -a npm run test:desktop`. Android : `npm run android:apk` (SDK dans `/opt/android-sdk` si installé, pas d’émulateur en cloud). Vérifier un .pptx : `PPTX_OUT=dossier npx vitest run tests/unit/pptx.test.ts` puis `soffice --headless --convert-to pdf`. L’export réel se vérifie avec le parcours E2E (`tests/e2e/out/export.pptx`).
