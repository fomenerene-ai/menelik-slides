# Menelik Slides

Application web (PWA, pensée pour tablette) qui crée des présentations professionnelles et interactives
pour des projets académiques et professionnels.

- **Génération par IA** : sujet, public, objectif, ton, et surtout tes notes. Claude construit le plan,
  les slides, les graphiques, les quiz et les notes d’orateur. Il n’invente pas de chiffres présentés comme réels.
- **Éditeur** : 14 mises en page (titre, section, sommaire, puces, deux colonnes, image, citation,
  chiffres clés, graphique, frise, quiz, sondage, vidéo, conclusion), annuler/rétablir, réorganisation,
  réécriture d’une slide par l’IA (plus concis, en graphique, en quiz, notes d’orateur, traduction…).
- **4 thèmes** : Corporate moderne, Académique sobre, Sombre élégant, Ma charte (tes couleurs, polices, logo).
- **Mode présentation** : plein écran, transitions (fondu, glissement, zoom), dévoilement élément par élément,
  liens entre slides (navigation non linéaire, bouton retour), vue d’ensemble, notes d’orateur, écran noir,
  vidéos YouTube, Vimeo ou mp4 intégrées.
- **Quiz et sondages en direct** : le public scanne un QR code avec son téléphone et répond. Résultats
  en barres en temps réel, révélation de la bonne réponse. Pair à pair (WebRTC), aucun compte.
- **Export PowerPoint (.pptx)** éditable : textes et formes natifs, graphiques natifs, notes d’orateur,
  liens entre slides, transitions et apparition des puces au clic. Export **PDF** (impression) et **JSON** (sauvegarde).

## Démarrage

1. Ouvrir l’app, **Réglages**, coller une clé API Anthropic (console.anthropic.com, avec une limite de dépense).
   La clé reste dans le navigateur et n’est envoyée qu’à `api.anthropic.com`.
2. **Générer avec l’IA**, remplir le formulaire, choisir un thème.
3. Retoucher dans l’éditeur, puis **Présenter** ou **PowerPoint**.

Installer sur tablette : ouvrir l’adresse dans Chrome, menu ⋮, **Installer l’application**.

### Raccourcis en présentation

| Touche | Action |
| --- | --- |
| → Espace Entrée | Suivant (élément puis slide) |
| ← | Précédent |
| O | Vue d’ensemble |
| N | Notes d’orateur |
| B ou . | Écran noir |
| Échap | Quitter |

Sur tablette : balayer à gauche ou à droite, ou toucher l’écran.

### Live

Dans une présentation qui contient un quiz ou un sondage, toucher **📡 Live**. Un QR code s’affiche sur
les slides interactives. Les participants doivent pouvoir joindre l’adresse publique de l’app (pas `localhost`).
La mise en relation passe par le serveur public PeerJS (`0.peerjs.com`), puis les votes circulent en direct
entre appareils. Certains réseaux d’entreprise bloquent WebRTC : prévoir le partage de connexion du téléphone.

## Développement

```bash
npm install
npm run dev          # http://localhost:5176
npm test             # tests unitaires (export PPTX inclus)
npm run build
npm run test:e2e     # parcours complet, API simulée (Chromium Playwright)
npm run test:live    # quiz live réel entre deux onglets (internet requis)
```

En cloud Claude Code : préfixer les tests E2E par `PLAYWRIGHT_PATH=$(npm root -g)/playwright`.

## Limites connues

- PowerPoint : l’apparition au clic s’applique aux puces (slides à puces). Chiffres clés, frise et sommaire
  sont animés dans l’app seulement. Quiz et sondages sont exportés en slides statiques (bonne réponse en notes).
- PowerPoint : une vidéo devient un bouton lien vers la vidéo en ligne.
- Une image distante dont le serveur refuse le partage (CORS) n’est pas embarquée dans le .pptx : préférer une image importée.
- Les présentations sont stockées dans le navigateur (IndexedDB). Sauvegarder via **Réglages, Exporter**.

## Déploiement

`.github/workflows/deploy.yml` teste, construit et publie sur GitHub Pages à chaque push sur `main`.
Dépôt privé : GitHub Pages exige un abonnement GitHub Pro (ou Team) pour publier.
