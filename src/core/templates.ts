// Modèles de présentation et galerie de frames prêtes à l'emploi.
import {
  block,
  newDeck,
  newFrame,
  newElem,
  type Block,
  type BulletStyle,
  type CardVariant,
  type ChartType,
  type DiagramKind,
  type Deck,
  type Frame,
  type StatVariant,
} from './model';
import { arrange, type Arrangement } from './arrange';

// ---- Raccourcis ----

const h1 = (text: string, kicker?: string) => block('heading', { text, level: 1, ...(kicker ? { kicker } : {}) });
const h2 = (text: string, kicker?: string) => block('heading', { text, level: 2, ...(kicker ? { kicker } : {}) });
const h3 = (text: string) => block('heading', { text, level: 3 });
const p = (text: string, size: 'sm' | 'md' | 'lg' = 'md') => block('text', { text, size });
const ul = (items: string[], style: BulletStyle = 'dot') => block('bullets', { items, style });
const cards = (items: [string, string, string][], variant: CardVariant = 'cards') =>
  block('cards', { variant, items: items.map(([icon, title, text]) => ({ icon, title, text })) });
const stats = (items: [string, string][], variant: StatVariant = 'big') => block('stats', { variant, items: items.map(([value, label]) => ({ value, label })) });
const chart = (type: ChartType, labels: string[], series: [string, number[]][], unit?: string) =>
  block('chart', { chart: { type, labels, series: series.map(([name, values]) => ({ name, values })), ...(unit ? { unit } : {}) } });
const tl = (items: [string, string, string?][], variant: 'horizontal' | 'vertical' = 'horizontal') =>
  block('timeline', { variant, items: items.map(([date, label, text]) => ({ date, label, ...(text ? { text } : {}) })) });
const dg = (kind: DiagramKind, items: [string, string?][]) => block('diagram', { kind, items: items.map(([label, text]) => ({ label, ...(text ? { text } : {}) })) });
const quote = (text: string, author: string, role?: string) => block('quote', { text, author, ...(role ? { role } : {}) });
const callout = (text: string, tone: 'info' | 'key' | 'success' | 'warning' = 'key') => block('callout', { text, tone });
const quiz = (question: string, options: string[], answer: number, explanation?: string) =>
  block('quiz', { quiz: { question, options, answer, ...(explanation ? { explanation } : {}) } });
const poll = (question: string, options: string[]) => block('poll', { poll: { question, options } });
const table = (rows: string[][]) => block('table', { rows, header: true });

type FrameOpts = Partial<Omit<Frame, 'blocks'>>;
const F = (blocks: Block[], o: FrameOpts = {}) => newFrame({ ...o, blocks });
const hero = (blocks: Block[], o: FrameOpts = {}) => F(blocks, { layout: 'center', tone: 'hero', ...o });
const section = (n: string, title: string, sub?: string) => F([h1(title, n), ...(sub ? [p(sub, 'lg')] : [])], { tone: 'hero', layout: 'stack' });

// ---- Galerie de frames ----

export interface FramePreset {
  id: string;
  name: string;
  make: () => Frame;
}

export const FRAME_PRESETS: FramePreset[] = [
  { id: 'title', name: 'Titre', make: () => hero([h1('Titre de la présentation'), p('Un sous-titre qui donne envie', 'lg')]) },
  { id: 'section', name: 'Section', make: () => section('Partie 1', 'Titre de section', 'Ce que l’on va voir ici') },
  { id: 'text', name: 'Titre et texte', make: () => F([h2('Un titre qui dit le message'), p('Un paragraphe court qui développe l’idée principale. Une seule idée par frame.', 'lg')]) },
  { id: 'bullets', name: 'Points clés', make: () => F([h2('Trois points à retenir'), ul(['Premier point, formulé simplement', 'Deuxième point, appuyé par un fait', 'Troisième point, orienté action'], 'check')], { build: true }) },
  { id: 'cards', name: 'Cartes', make: () => F([h2('Nos piliers'), cards([['Lightbulb', 'Idée', 'Ce qui la rend unique.'], ['Target', 'Objectif', 'Ce que l’on vise.'], ['Rocket', 'Impact', 'Ce que cela change.']])], { build: true }) },
  { id: 'split', name: 'Texte et image', make: () => F([h2('Un visuel parle plus fort'), p('Associe une image forte à un message court.'), ul(['Contexte', 'Enjeu', 'Solution'])], { layout: 'split' }) },
  { id: 'cover', name: 'Image plein cadre', make: () => F([h1('Une image, un message')], { layout: 'cover', valign: 'center' }) },
  { id: 'stats', name: 'Chiffres clés', make: () => F([h2('En chiffres'), stats([['87 %', 'de satisfaction'], ['3x', 'plus rapide'], ['12 k', 'utilisateurs actifs']])], { build: true }) },
  { id: 'rings', name: 'Jauges', make: () => F([h2('Objectifs atteints'), stats([['92 %', 'Qualité'], ['75 %', 'Délais'], ['60 %', 'Budget']], 'ring')]) },
  { id: 'chart', name: 'Graphique', make: () => F([h2('Une croissance continue'), chart('bar', ['2023', '2024', '2025', '2026'], [['Chiffre d’affaires', [1.2, 1.9, 2.7, 4.1]]], 'M€')]) },
  { id: 'timeline', name: 'Frise', make: () => F([h2('Feuille de route'), tl([['T1', 'Cadrage', 'Besoins et équipe'], ['T2', 'Prototype', 'Premiers tests'], ['T3', 'Pilote', 'Sur un site'], ['T4', 'Déploiement', 'Généralisation']])], { build: true }) },
  { id: 'process', name: 'Processus', make: () => F([h2('Notre méthode'), dg('process', [['Analyser', 'Comprendre le besoin'], ['Concevoir', 'Imaginer la solution'], ['Tester', 'Valider avec les usagers'], ['Déployer', 'Passer à l’échelle']])], { build: true }) },
  { id: 'cycle', name: 'Cycle', make: () => F([h2('Un cycle vertueux'), dg('cycle', [['Mesurer'], ['Apprendre'], ['Améliorer'], ['Partager']])], { layout: 'center' }) },
  { id: 'pyramid', name: 'Pyramide', make: () => F([h2('Hiérarchie des besoins'), dg('pyramid', [['Vision'], ['Stratégie'], ['Tactique'], ['Opérations']])], { layout: 'center' }) },
  { id: 'matrix', name: 'Matrice', make: () => F([h2('Analyse SWOT'), dg('matrix', [['Forces', 'Équipe, technologie'], ['Faiblesses', 'Notoriété'], ['Opportunités', 'Marché en croissance'], ['Menaces', 'Concurrence']])]) },
  { id: 'compare', name: 'Comparaison', make: () => F([h2('Avant, après'), cards([['', 'Après', 'Automatisé, rapide, mesuré.'], ['', 'Avant', 'Manuel, lent, sans suivi.']], 'compare')]) },
  { id: 'table', name: 'Tableau', make: () => F([h2('Comparatif des options'), table([['Critère', 'Option A', 'Option B'], ['Coût', 'Faible', 'Élevé'], ['Délai', '3 mois', '6 mois'], ['Risque', 'Modéré', 'Faible']])]) },
  { id: 'quote', name: 'Citation', make: () => F([quote('La simplicité est la sophistication suprême.', 'Léonard de Vinci')], { layout: 'center', tone: 'soft' }) },
  { id: 'quiz', name: 'Quiz', make: () => F([quiz('Quelle est la bonne réponse ?', ['Réponse A', 'Réponse B', 'Réponse C', 'Réponse D'], 0)]) },
  { id: 'poll', name: 'Sondage', make: () => F([poll('Qu’en pensez-vous ?', ['Convaincu', 'Intéressé', 'Sceptique', 'Sans avis'])]) },
  { id: 'bubble', name: 'Bulle ronde', make: () => F([h2('Un thème'), p('Zoome dans ce rond pour découvrir le détail.')], { shape: 'circle', layout: 'center', tone: 'hero' }) },
  { id: 'end', name: 'Conclusion', make: () => hero([h1('Merci'), p('Des questions ?', 'lg')]) },
];

// ---- Modèles de présentation ----

export interface DeckTemplate {
  id: string;
  name: string;
  description: string;
  themeId: string;
  arrangement: Arrangement;
  make: () => Frame[];
}

export const DECK_TEMPLATES: DeckTemplate[] = [
  {
    id: 'soutenance',
    name: 'Soutenance',
    description: 'Mémoire, thèse ou projet de fin d’études.',
    themeId: 'academie',
    arrangement: 'topics',
    make: () => [
      hero([h1('Titre du mémoire', 'Soutenance'), p('Prénom Nom · Master · Université · 2026', 'lg')]),
      F([h2('Plan'), ul(['Contexte et problématique', 'Méthodologie', 'Résultats', 'Discussion et perspectives'], 'number')]),
      section('Partie 1', 'Contexte et problématique'),
      F([h2('Un enjeu majeur'), p('Décris le contexte en deux phrases. Pourquoi ce sujet compte, pour qui.', 'lg'), callout('<b>Problématique :</b> dans quelle mesure… ?')]),
      F([h2('État de l’art'), cards([['BookOpen', 'Auteur A (2019)', 'Apport principal.'], ['BookOpen', 'Auteur B (2022)', 'Limite identifiée.'], ['Search', 'Manque', 'Ce que personne n’a encore étudié.']], 'minimal')]),
      section('Partie 2', 'Méthodologie'),
      F([h2('Démarche'), dg('process', [['Collecte', '120 entretiens'], ['Codage', 'Analyse thématique'], ['Modèle', 'Régression'], ['Validation', 'Tests croisés']])], { build: true }),
      section('Partie 3', 'Résultats'),
      F([h2('Résultats clés'), stats([['68 %', 'des répondants concernés'], ['+24 pts', 'après intervention'], ['p < 0,01', 'effet significatif']])], { build: true }),
      F([h2('Évolution observée'), chart('line', ['M0', 'M3', 'M6', 'M9', 'M12'], [['Groupe test', [42, 51, 58, 63, 66]], ['Témoin', [41, 43, 44, 44, 45]]], '%')]),
      section('Partie 4', 'Discussion'),
      F([h2('Limites et perspectives'), cards([['TriangleAlert', 'Limites', 'Échantillon, durée, biais possibles.'], ['Telescope', 'Perspectives', 'Pistes pour de futurs travaux.']], 'cards')]),
      hero([h1('Merci de votre attention'), p('Questions du jury', 'lg')]),
    ],
  },
  {
    id: 'pitch',
    name: 'Pitch startup',
    description: 'Lever des fonds ou convaincre en 10 frames.',
    themeId: 'aurore',
    arrangement: 'zigzag',
    make: () => [
      hero([h1('Nom du projet', 'Pitch'), p('La promesse en une phrase.', 'lg')]),
      F([h2('Le problème'), stats([['4 sur 10', 'personnes concernées'], ['6 h', 'perdues chaque semaine']]), p('Raconte la douleur avec un exemple concret.')]),
      F([h2('Notre solution'), p('Ce que fait le produit, simplement.', 'lg'), ul(['Simple à adopter', 'Dix fois moins cher', 'Résultats en 24 h'], 'check')], { layout: 'split' }),
      F([h2('Comment ça marche'), dg('process', [['Connecter'], ['Analyser'], ['Agir']])]),
      F([h2('Le marché'), stats([['12 Md€', 'marché total'], ['2,4 Md€', 'marché adressable'], ['180 M€', 'cible à 5 ans']], 'bar')]),
      F([h2('Traction'), chart('area', ['J', 'F', 'M', 'A', 'M', 'J'], [['Utilisateurs actifs', [120, 340, 610, 1100, 1900, 3200]]])]),
      F([h2('Modèle économique'), cards([['Repeat', 'Abonnement', '29 € par mois et par équipe.'], ['Building2', 'Entreprise', 'Licence annuelle sur devis.'], ['Handshake', 'Partenaires', 'Commission de 15 %.']], 'icons')]),
      F([h2('L’équipe'), cards([['User', 'Prénom Nom', 'CEO, ex-entreprise.'], ['User', 'Prénom Nom', 'CTO, ingénieur IA.'], ['User', 'Prénom Nom', 'Ventes, 10 ans B2B.']], 'minimal')]),
      F([h2('Concurrence'), table([['', 'Nous', 'Acteur A', 'Acteur B'], ['Prix', '29 €', '99 €', '49 €'], ['Mise en place', '1 jour', '1 mois', '2 semaines'], ['IA intégrée', 'Oui', 'Non', 'Partielle']])]),
      hero([h1('Nous levons 1,5 M€'), p('Pour recruter 8 personnes et atteindre 10 000 clients en 18 mois.', 'lg')]),
    ],
  },
  {
    id: 'rapport',
    name: 'Rapport d’activité',
    description: 'Bilan trimestriel ou annuel, chiffres et faits marquants.',
    themeId: 'corporate',
    arrangement: 'grid',
    make: () => [
      hero([h1('Rapport d’activité 2026', 'Bilan annuel'), p('Direction · Équipe', 'lg')]),
      F([h2('L’année en un coup d’œil'), stats([['+18 %', 'chiffre d’affaires'], ['94 %', 'clients fidèles'], ['32', 'recrutements'], ['4', 'nouveaux pays']])], { build: true }),
      F([h2('Chiffre d’affaires par trimestre'), chart('bar', ['T1', 'T2', 'T3', 'T4'], [['2025', [3.1, 3.4, 3.2, 4.0]], ['2026', [3.6, 4.1, 3.9, 4.8]]], 'M€')]),
      F([h2('Répartition par activité'), chart('donut', ['Services', 'Produits', 'Formation', 'Autres'], [['Part', [46, 31, 15, 8]]], '%')]),
      F([h2('Faits marquants'), tl([['Février', 'Nouveau siège'], ['Mai', 'Certification ISO'], ['Septembre', 'Lancement produit'], ['Décembre', 'Prix de l’innovation']])], { build: true }),
      F([h2('Ce qui a bien marché'), ul(['Offre recentrée sur trois services', 'Délais de livraison divisés par deux', 'Satisfaction client record'], 'check')], { build: true }),
      F([h2('Points de vigilance'), callout('Hausse des coûts fournisseurs de 9 % : renégociation en cours.', 'warning'), ul(['Turnover sur le support', 'Dépendance à deux clients majeurs'])]),
      F([h2('Priorités 2027'), cards([['Target', 'Croissance', '+20 % sur les services.'], ['Users', 'Talents', 'Plan de formation.'], ['Leaf', 'Impact', 'Bilan carbone réduit de 15 %.']], 'numbered')]),
      hero([h1('Merci'), p('Questions et échanges', 'lg')]),
    ],
  },
  {
    id: 'cours',
    name: 'Cours interactif',
    description: 'Leçon avec quiz et sondage en direct.',
    themeId: 'pastel',
    arrangement: 'topics',
    make: () => [
      hero([h1('Titre du cours', 'Séance 1'), p('Objectifs de la séance', 'lg')]),
      F([poll('Que savez-vous déjà du sujet ?', ['Rien du tout', 'Quelques notions', 'Je maîtrise'])]),
      F([h2('Objectifs'), ul(['Comprendre la notion clé', 'Savoir l’appliquer', 'Éviter les erreurs fréquentes'], 'number')]),
      section('Chapitre 1', 'La notion clé'),
      F([h2('Définition'), callout('<b>Définition :</b> énonce la notion en une phrase simple.', 'info'), p('Un exemple concret pour illustrer.')]),
      F([h2('Les étapes'), dg('process', [['Observer'], ['Formuler'], ['Vérifier']])], { build: true }),
      F([quiz('Laquelle de ces affirmations est vraie ?', ['Affirmation A', 'Affirmation B', 'Affirmation C'], 1, 'Explication de la bonne réponse.')]),
      section('Chapitre 2', 'Mise en pratique'),
      F([h2('Exercice'), p('Énoncé de l’exercice, en quelques lignes.', 'lg'), callout('Temps : 10 minutes, en binôme.', 'success')]),
      F([h2('À retenir'), cards([['Lightbulb', 'Idée 1', 'Résumé court.'], ['Lightbulb', 'Idée 2', 'Résumé court.'], ['Lightbulb', 'Idée 3', 'Résumé court.']], 'icons')]),
      hero([h1('À la semaine prochaine'), p('Lecture : chapitre 3', 'lg')]),
    ],
  },
  {
    id: 'projet',
    name: 'Lancement de projet',
    description: 'Kick-off : objectifs, équipe, planning, risques.',
    themeId: 'ocean',
    arrangement: 'row',
    make: () => [
      hero([h1('Projet Nom', 'Lancement'), p('Réunion de lancement · Date', 'lg')]),
      F([h2('Pourquoi ce projet'), p('Le constat de départ et l’ambition.', 'lg'), callout('<b>Objectif :</b> réduire de 30 % le délai de traitement d’ici fin 2027.')]),
      F([h2('Périmètre'), cards([['CircleCheck', 'Inclus', 'Ce que le projet couvre.'], ['CircleX', 'Exclu', 'Ce qu’il ne couvre pas.']], 'cards')]),
      F([h2('Planning'), tl([['Janv.', 'Cadrage'], ['Mars', 'Conception'], ['Juin', 'Réalisation'], ['Sept.', 'Recette'], ['Nov.', 'Mise en service']])], { build: true }),
      F([h2('Équipe et rôles'), table([['Rôle', 'Nom', 'Engagement'], ['Sponsor', 'Prénom Nom', '10 %'], ['Chef de projet', 'Prénom Nom', '100 %'], ['Référent métier', 'Prénom Nom', '30 %']])]),
      F([h2('Risques'), dg('matrix', [['Probable et grave', 'Plan d’action immédiat'], ['Probable, peu grave', 'Surveiller'], ['Rare mais grave', 'Plan de secours'], ['Rare, peu grave', 'Accepter']])]),
      F([h2('Prochaines étapes'), ul(['Valider le budget', 'Constituer l’équipe', 'Premier atelier le 15'], 'arrow')]),
      hero([h1('C’est parti !')]),
    ],
  },
  {
    id: 'etude',
    name: 'Étude de cas',
    description: 'Situation, analyse, solution, résultats.',
    themeId: 'terracotta',
    arrangement: 'spiral',
    make: () => [
      hero([h1('Étude de cas : Entreprise', 'Cas pratique'), p('Comment résoudre un problème concret', 'lg')]),
      F([h2('La situation'), p('Décris l’entreprise, son marché et le déclencheur.', 'lg')], { layout: 'split' }),
      F([h2('Le problème'), stats([['−22 %', 'de ventes en un an'], ['48 h', 'de délai moyen']]), callout('Le cœur du problème en une phrase.', 'warning')]),
      F([h2('Analyse'), dg('matrix', [['Forces', 'Marque reconnue'], ['Faiblesses', 'Outils vieillissants'], ['Opportunités', 'Vente en ligne'], ['Menaces', 'Nouveaux entrants']])]),
      F([h2('Les options'), cards([['', 'Option retenue', 'Refonte du parcours client.'], ['', 'Option écartée', 'Baisse des prix.']], 'compare')]),
      F([h2('Mise en œuvre'), tl([['Mois 1', 'Diagnostic'], ['Mois 2', 'Prototype'], ['Mois 4', 'Déploiement'], ['Mois 6', 'Mesure']])], { build: true }),
      F([h2('Résultats'), chart('line', ['M0', 'M2', 'M4', 'M6'], [['Ventes', [100, 104, 117, 131]]]), p('Base 100 avant le projet.', 'sm')]),
      F([quote('Le projet a transformé notre manière de travailler avec nos clients.', 'Prénom Nom', 'Directrice générale')], { layout: 'center', tone: 'soft' }),
      F([h2('Leçons à retenir'), ul(['Partir des usages réels', 'Tester vite et petit', 'Mesurer avant et après'], 'check')]),
    ],
  },
  {
    id: 'keynote',
    name: 'Keynote',
    description: 'Grandes idées, peu de texte, effet waouh.',
    themeId: 'neon',
    arrangement: 'zigzag',
    make: () => [
      hero([h1('Une grande idée'), p('Le sous-titre qui intrigue', 'lg')]),
      F([h1('Et si tout changeait ?')], { layout: 'center' }),
      F([stats([['1 milliard', 'de personnes concernées']])], { layout: 'center' }),
      F([h1('Voici comment.')], { layout: 'cover', valign: 'center' }),
      F([h2('Trois ruptures'), cards([['Zap', 'Vitesse', 'Tout en temps réel.'], ['Sparkles', 'Simplicité', 'Zéro configuration.'], ['Globe', 'Ouverture', 'Pour tout le monde.']], 'icons')], { build: true }),
      F([quote('Le meilleur moyen de prédire l’avenir, c’est de l’inventer.', 'Alan Kay')], { layout: 'center' }),
      hero([h1('Rejoignez le mouvement'), p('site.exemple', 'lg')]),
    ],
  },
  {
    id: 'portfolio',
    name: 'Portfolio',
    description: 'Présenter ses projets et réalisations.',
    themeId: 'suisse',
    arrangement: 'grid',
    make: () => [
      hero([h1('Prénom Nom', 'Portfolio'), p('Designer · Développeur · Créatif', 'lg')]),
      F([h2('À propos'), p('Qui tu es, ce que tu fais, ce qui te motive. Trois phrases maximum.', 'lg')], { layout: 'split', side: 'left' }),
      F([h2('Compétences'), stats([['95 %', 'Design'], ['85 %', 'Code'], ['70 %', 'Gestion']], 'bar')]),
      F([h3('Projet 1'), h2('Refonte d’une application'), p('Contexte, ton rôle, le résultat.')], { layout: 'split' }),
      F([h3('Projet 2'), h2('Identité visuelle'), p('Contexte, ton rôle, le résultat.')], { layout: 'split', side: 'left' }),
      F([h3('Projet 3'), h2('Site e-commerce'), stats([['+40 %', 'conversion'], ['2 s', 'chargement']])], { layout: 'split' }),
      F([h2('Parcours'), tl([['2020', 'Diplôme', 'École'], ['2022', 'Agence', 'Designer'], ['2024', 'Indépendant', 'Clients variés'], ['2026', 'Studio', 'Fondateur']])]),
      hero([h1('Travaillons ensemble'), p('email@exemple.fr · site.exemple', 'lg')]),
    ],
  },
];

/** Crée une présentation à partir d'un modèle. */
export function deckFromTemplate(t: DeckTemplate, title?: string): Deck {
  const frames = t.make();
  const first = frames[0];
  if (title && first?.blocks[0]?.type === 'heading') first.blocks[0] = { ...first.blocks[0], text: title };
  const d = newDeck(title ?? t.name, t.themeId, frames);
  return arrange(d, t.arrangement);
}

/** Présentation vierge (une frame de titre). */
export function blankDeck(title = 'Nouvelle présentation', themeId = 'aurore'): Deck {
  return newDeck(title, themeId);
}

export { newElem };
