# Menelik Slides

Logiciel web (PWA, ordinateur et tablette) pour créer des présentations splendides et uniques.
Il marie deux idées : les **blocs intelligents** qui se mettent en page tout seuls, et la **toile infinie**
où la caméra zoome d’une idée à l’autre.

- **Toile infinie** : les frames (écran 16:9, bulle ronde, zone invisible) se posent librement, se tournent,
  s’imbriquent. Le **parcours** fixe l’ordre de visite. Disposition automatique : en ligne, vague, grille,
  spirale ou thèmes (une bulle par partie, ses frames à l’intérieur, vue d’ensemble entre les parties).
- **Blocs intelligents** : titre, paragraphe, liste, cartes à icônes, chiffres clés, jauges, graphique,
  frise, diagramme (processus, cycle, pyramide, entonnoir, matrice, Venn), citation, encadré, image,
  vidéo, tableau, quiz et sondage live, boutons de navigation. Le contenu s’ajuste au cadre, sans réglage.
  Une liste se transforme en cartes, frise, diagramme ou chiffres en un clic.
- **Calque libre** : textes, formes, icônes, images, flèches et notes manuscrites, déplacés au doigt ou à la
  souris, avec repères d’alignement, poignées de taille et de rotation.
- **12 thèmes** (Aurore, Corporate, Académie, Minuit doré, Terracotta, Océan, Néon, Papier, Forêt, Pastel,
  Suisse, Ma charte) avec polices embarquées, décors génératifs et trois ambiances par frame
  (standard, douce, intense). **8 modèles** complets et **22 frames** prêtes à l’emploi.
- **IA** (Claude, ta clé) : génère une présentation entière (frames, blocs, parcours, notes d’orateur),
  ou retouche une frame : plus percutante, plus visuelle, en diagramme, enrichie, en quiz, en anglais,
  ou selon ta consigne. Elle n’invente pas de chiffres présentés comme réels.
- **Import** : PowerPoint (.pptx), PDF, Word (.docx), Markdown, texte collé ou page web. Le contenu est repris
  fidèlement sans IA (titres, listes, images, tableaux, graphiques, notes, ordre), dans le thème de ton choix.
  Les images importées et chaque page de PDF restent dans la bibliothèque de la présentation.
- **Transformations IA**, à l’import ou plus tard, sur toute la présentation ou les frames choisies, avec aperçu
  avant d’appliquer : refonte visuelle, restructuration, mode Prezi (thèmes zoomables), enrichissement
  (notes, encadrés, quiz).
- **Images** : illustrations dessinées par Claude aux couleurs du thème, photos Unsplash (créditées),
  images générées par OpenAI, « Mes images ». Le bouton **Images** remplit d’un coup les emplacements
  vides à partir des idées de l’IA, avec aperçu avant d’appliquer.
- **Présentation** : vols de caméra avec zoom et rotation, dévoilement élément par élément, liens et
  détours avec retour, vue d’ensemble, notes d’orateur, écran noir, vidéos intégrées.
- **Mode présentateur** : console sur ton écran (notes, suivante, chrono, rythme, plan) et présentation sur
  le projecteur. **Télécommande** sur téléphone par QR code. **Répétition** chronométrée avec bilan par frame.
- **Quiz et sondages en direct** : le public scanne un QR code et répond depuis son téléphone. Pair à pair
  (WebRTC), aucun compte.
- **Export PowerPoint (.pptx) fidèle et éditable** : chaque frame est rendue puis convertie en textes,
  formes, graphiques et tableaux natifs, avec notes, liens, transitions et apparitions au clic.
  Export **PDF** direct (texte cherchable), **fichier HTML autonome** (la présentation zoomée, jouable hors
  ligne dans n’importe quel navigateur), impression et **JSON** (sauvegarde). Les présentations de la version 1
  sont migrées.

## Démarrage

1. **Réglages** : coller une clé API Anthropic (console.anthropic.com, avec une limite de dépense).
   La clé reste dans le navigateur et n’est envoyée qu’à `api.anthropic.com`. Facultatif : une clé Unsplash
   (Access Key, unsplash.com/developers) et une clé OpenAI pour les images, chacune envoyée seulement à son service.
2. **Générer avec l’IA**, **Importer** un fichier ou une page web, partir d’un **modèle** ou d’une **page blanche**.
3. La présentation s’ouvre sur la **Toile** : organise le parcours, double-clique sur une frame pour y zoomer
   et la composer (vue **Frame**), Échap pour ressortir. Puis **Présenter** ou **Exporter**.

Installer sur tablette : ouvrir l’adresse dans Chrome, menu ⋮, **Installer l’application**.

## Applications locales

Mêmes fonctions que la version web, plus les fichiers sur le disque. Téléchargement :
[dernière version](https://github.com/fomenerene-ai/menelik-slides/releases/latest).

| Système | Fichier | Première ouverture |
| --- | --- | --- |
| Windows 10 et 11 | `Menelik-Slides-x.y.z-win-x64.exe` | SmartScreen peut avertir (application non signée) : **Informations complémentaires**, **Exécuter quand même** |
| macOS (Apple Silicon ou Intel) | `.dmg` (`arm64` ou `x64`) | Glisser dans Applications, puis clic droit, **Ouvrir** (pas de certificat Apple) |
| Linux | `.AppImage` (rendre exécutable) ou `.deb` | Aucune |
| Tablette Android 7 et plus | `Menelik-Slides-x.y.z-android.apk` | Autoriser l’installation depuis le navigateur ou le gestionnaire de fichiers |

- **Fichiers .menelik** : Fichier, Ouvrir ou Enregistrer (Ctrl+O, Ctrl+S, Ctrl+Maj+S), double-clic dans
  l’explorateur, fichiers récents sur l’accueil. Une fois lié à un fichier, chaque modification y est écrite
  automatiquement. Images comprises : un fichier suffit pour transmettre une présentation.
  Sur Android, les fichiers sont rangés dans **Documents/Menelik Slides** ; un .menelik reçu par messagerie
  s’ouvre avec **Ouvrir avec Menelik Slides** (une copie est rangée dans ce dossier).
- **Brouillons** : une présentation jamais enregistrée reste dans l’application, en section « Brouillons non
  enregistrés », jusqu’au premier enregistrement.
- **Clés API** : rangées dans le coffre du système (Trousseau macOS, DPAPI Windows, trousseau GNOME ou KDE,
  Keystore Android), plus dans le stockage du navigateur. Les clés saisies avant sont déplacées automatiquement.
- **Exports** : PowerPoint, PDF et HTML s’enregistrent là où tu choisis (sur Android : Documents/Menelik Slides/Exports),
  puis **Ouvrir**, **Afficher dans le dossier** ou **Partager**.
- **Menus** : Fichier, Édition, Affichage (Toile Ctrl+1, Frame Ctrl+2, panneaux), Présentation (F5, Maj+F5
  mode présentateur, Alt+F5 répétition), Aide.
- **Mises à jour** : Windows et Linux (AppImage) téléchargent la nouvelle version en arrière-plan, puis proposent
  de redémarrer. macOS et Android affichent un bandeau avec le lien de téléchargement.

### Raccourcis

| Éditeur | Action |
| --- | --- |
| Ctrl+Z, Ctrl+Y | Annuler, rétablir |
| Ctrl+C, Ctrl+V, Ctrl+D | Copier, coller, dupliquer un élément libre |
| Flèches (Maj : ×10) | Déplacer l’élément sélectionné |
| Suppr | Supprimer la sélection |
| Page préc., Page suiv. | Frame précédente, suivante |
| Toile : glisser le fond, Ctrl + molette, pincement | Se déplacer, zoomer |
| Toile : double-clic sur une frame | Zoomer dedans pour l’éditer |
| Échap (vue Frame, rien de sélectionné) | Ressortir sur la toile |

| Présentation | Action |
| --- | --- |
| → Espace Entrée | Suivant (élément puis frame) |
| ← | Précédent |
| Retour arrière | Revenir d’un détour |
| O | Vue d’ensemble |
| N | Notes d’orateur |
| B ou . | Écran noir |
| Échap | Quitter |

Sur tablette : balayer à gauche ou à droite, ou toucher l’écran.

### Mode présentateur, télécommande, répétition

- **Présenter, ▾, Mode présentateur** : la fenêtre du public s’ouvre (sur le deuxième écran si Chrome ou Edge
  y sont autorisés, sinon la glisser sur le projecteur et cliquer pour le plein écran). Ton écran garde la console.
  Si le navigateur bloque la fenêtre, autoriser les fenêtres surgissantes puis **Ouvrir l’écran du public**.
- **Télécommande** (barre de présentation) : scanner le QR code avec le téléphone. Le lien contient une clé
  secrète, ne pas le montrer au public.
- **Présenter, ▾, Répéter avec chrono** : en fin de parcours, bilan par frame, objectif en minutes, enregistrement.

### Direct

Dans une présentation qui contient un quiz ou un sondage, toucher **Direct**. Le QR code s’affiche sur la
frame interactive. Les participants doivent pouvoir joindre l’adresse publique de l’app (pas `localhost`).
La mise en relation passe par le serveur public PeerJS (`0.peerjs.com`), puis les votes circulent en direct.
Certains réseaux d’entreprise bloquent WebRTC : prévoir le partage de connexion du téléphone.

## Développement

```bash
npm install
npm run dev          # http://localhost:5176
npm test             # tests unitaires
npm run typecheck
npm run build
npm run test:e2e     # parcours complet, API simulée (Chromium Playwright)
npm run test:live    # quiz en direct réel entre deux onglets (internet requis)
```

En cloud Claude Code : préfixer les tests E2E par `PLAYWRIGHT_PATH=$(npm root -g)/playwright`.

Applications locales :

```bash
npm run desktop          # construit puis lance l’application Electron
npm run dist:desktop     # installeurs du système courant dans release/
npm run test:desktop     # parcours Electron (Linux sans écran : xvfb-run -a npm run test:desktop)
npm run android:sync     # copie le build dans android/ (Capacitor)
npm run android:apk      # APK de test (Android SDK et JDK 21 requis)
node scripts/make-icons.mjs && node scripts/make-android-assets.mjs   # icônes depuis public/icons/icon.svg
```

Publier une version : monter `version` dans package.json, pousser l’étiquette `vX.Y.Z`.
`.github/workflows/release.yml` construit Windows, macOS et Linux, joint l’APK et publie la version GitHub
qu’interrogent les mises à jour. APK signé : secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` (sans eux, la CI produit seulement un APK de test, non publié).
Garder la même clé : Android refuse une mise à jour signée par une autre.
Galerie visuelle en développement : `http://localhost:5176/tests/visual/gallery.html?t=pitch&theme=neon`
(`t` = identifiant de modèle ou `presets`).

## Limites connues

- PowerPoint n’a pas de toile : chaque frame du parcours devient une diapositive, la transition « Zoom »
  remplace le vol de caméra et les zones invisibles ne sont pas exportées.
- Les polices du thème doivent être installées sur l’ordinateur qui ouvre le .pptx (sinon PowerPoint en substitue une).
- Décors, jauges, diagrammes en forme et icônes sont exportés en images ; textes, formes, graphiques et tableaux restent natifs.
- Une image distante dont le serveur refuse le partage (CORS) n’est pas embarquée : préférer une image importée.
- Import PowerPoint : les SmartArt, animations et formes dessinées ne sont pas repris ; la mise en page est
  recomposée par les blocs (le contenu est fidèle, pas la position exacte de chaque élément).
- Import PDF : le texte d’un PDF scanné n’est pas reconnu (chaque page est importée en image). Word : les zones de
  texte flottantes et les en-têtes ou pieds de page sont ignorés.
- Import d’une page web : la page doit être publique ; certains sites refusent la lecture automatique.
- Version web : les présentations sont stockées dans le navigateur (IndexedDB). Sauvegarder via **Réglages, Exporter**.
- Applications locales non signées : avertissement au premier lancement (Windows, macOS) ; sur macOS, la mise
  à jour se télécharge à la main. Linux sans trousseau (ni GNOME Keyring ni KWallet) : les clés restent en clair
  dans le profil de l’application, et les Réglages l’indiquent.
- Android : le mode présentateur à deux écrans et l’impression ne sont pas disponibles.
- Fichier HTML autonome : les photos Unsplash restent liées à Unsplash (leurs règles l’imposent) et demandent
  internet ; tout le reste est embarqué. Vidéos YouTube ou Vimeo : internet requis aussi.
- Deuxième écran : placement automatique sur l’autre écran avec Chrome ou Edge seulement.

## Déploiement

`.github/workflows/deploy.yml` teste, construit et publie sur GitHub Pages à chaque push sur `main`.
Dépôt privé : GitHub Pages exige un abonnement GitHub Pro (ou Team) pour publier.
