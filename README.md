# Audika Visites

Outil de suivi des visites de centres : les **responsables secteur (RS)** visitent leurs centres et remplissent un questionnaire de 5 questions ; les **responsables région (RR)** pilotent leurs RS avec des stats consolidées et peuvent **signaler** un score bas pour déclencher un plan d'action.

> # ⚠️ VERSION DE DÉMONSTRATION PUBLIQUE : AUCUNE AUTHENTIFICATION
> Quand l'application et le serveur MCP sont branchés sur Supabase, **toute personne qui connaît les adresses peut lire les données et, côté application, les modifier** (clé « anon » publique, règles d'accès ouvertes). C'est acceptable **uniquement parce que toutes les données sont fictives** (régions génériques, secteurs « NE-1 », codes « C10001 »...).
> **N'importez, ne saisissez et ne chargez ici AUCUNE donnée réelle** (noms ou e-mails de salariés, vrais codes de centres, vrais indicateurs). Avant toute vraie donnée : voir « Passer en production ».
> La clé `service_role` n'est utilisée nulle part dans ce dépôt et ne doit jamais y apparaître (ni dans le code du navigateur, ni dans Git).

## Ce que fait l'app

| Profil | Écrans |
| --- | --- |
| **RS** (responsable secteur) | Choix du centre parmi ses 10-25 centres, affichage des 3 indicateurs du dernier mois, questionnaire de 5 questions, validation. Ma tournée (à visiter / faits), KPI, tendance, actions reçues |
| **RR** (responsable région) | Même formulaire (centres de sa région : secteur puis centre), vue région (RS, couverture, scores, matrice RS x question), signalement d'un score bas vers un RS |
| **Admin** (compte test) | Vue nationale, organisation, **import Excel**, réglages (questions, indicateurs, seuils, cycle) |

### Le formulaire de visite
1. Le RS choisit le centre (les RR/admin choisissent d'abord le secteur).
2. Les **indicateurs 1, 2, 3** du centre s'affichent (mois le plus récent uniquement, voir ci-dessous).
3. Questionnaire de départ (modifiable dans Réglages) :
   1. Accueil sympathique et professionnel : note 1 à 5
   2. Propreté du centre : note 1 à 5
   3. Publicité affichée : oui / partiellement / non
   4. Stock d'AA en prêt, chèques de caution vérifiés : note 1 à 10
   5. Respect de l'agenda ATRT : « Oui, Opps le matin majoritairement » / « Non, à améliorer »
4. Validation : la visite est enregistrée avec les réponses, le score, **qui l'a remplie**, et une **photo des indicateurs, du secteur et de la région au moment de la visite** (pour analyser plus tard réponses vs performance).

Types de réponse disponibles : note 1-5, note 1-10, oui/non, choix dans une liste (chaque réponse a des points de 0 à 100 comptés dans le score). Poids d'une question à 0 = exclue du score.

### Les indicateurs : règle du « dernier mois »
Le fichier de test contient 12 mois ; le formulaire n'affiche que le plus récent **du centre**. Attention : dans le fichier fourni, **décembre 2026 est incomplet** (indicateur 1 à 0 et indicateur 3 vide pour les 645 centres). Deux règles, au choix dans Réglages :
- **Strict** (par défaut, conforme à la consigne) : mois le plus récent, « Non disponible » si vide, avec la dernière valeur connue en petit.
- **Dernier mois exploitable** : ignore les mois dont l'indicateur est à 0 ou vide pour au moins 90 % des centres.

### La base de données (pour les analyses)
- Table `visits` : une ligne par visite (réponses en JSON + snapshot indicateurs/secteur/région).
- Vues SQL de lecture : `v_reponses` (**une ligne par réponse**, lisible, à brancher sur Power BI / Excel / Metabase), `v_secteurs` (secteur, région, responsable, nombre de centres) et `v_signalements` (signalements et plans d'action avec retard calculé).
- Dans l'app, page **Base visites** : tableau filtrable + exports CSV « base complète » (une ligne par visite, une colonne par question) et « 1 ligne / réponse ».

## Import des fichiers Excel
Organisation > **Importer Excel** (ou `#/import`). Charger la **Base Centres** (Région, Secteur, ID) et le fichier des **indicateurs** (CEN_CODE, Month Year Name, Indicateur 1-3). Un contrôle s'affiche avant l'écriture : lignes parasites, doublons, codes sans centre, centres sans indicateur, mois incomplets, valeurs négatives. Un RR et un RS génériques sont créés par région et par secteur (à renommer). Le dépôt contient une version compacte de ces données de test (codes centres, secteurs, régions, indicateurs artificiels) dans `src/data/real/`, pour que l'app s'ouvre directement sur la vraie structure. Pour mettre à jour, utiliser cet écran d'import. Attention : le dépôt est public, ne jamais y ajouter de données réelles ou personnelles.

## Lancer en local

```bash
npm install
npm run dev
```

Sans configuration, l'app tourne en **mode local** : la base de départ (681 centres réels identifiés par leur code C..., 34 secteurs, 5 régions, indicateurs de test, historique de visites FICTIF) est générée au premier lancement et stockées dans le navigateur. Les données sont stockées dans IndexedDB (plusieurs centaines de Mo, y compris sur iPhone). Les onglets d'un même navigateur se synchronisent en direct, mais **rien n'est partagé entre utilisateurs**.

## Brancher Supabase (données partagées + temps réel)

Prérequis : un compte Supabase, Node 22, la CLI Supabase (`npx supabase`, version 3 au moment de l'écriture : les commandes de base de données visent la base **locale** tant qu'on n'ajoute pas `--remote`, et celles qui modifient le projet demandent une confirmation).

1. Créer le projet dans le tableau de bord (**New project**, région Europe) et noter sa **référence** (visible dans l'URL du projet).
2. Dans un terminal, à la racine du dépôt :

```bash
npm install
npx supabase login                                  # ouvre le navigateur
npx supabase link --project-ref <REF-DU-PROJET>     # demande le mot de passe de la base défini à l'étape 1
npm run seed:sql                                    # génère supabase/seed.sql : base 100 % FICTIVE
npx supabase db push --remote --include-seed        # applique les migrations puis charge la base fictive (confirmer à l'invite)
```

En automatique (sans invite), ajouter `--yes` à chaque commande qui modifie le projet.

**Sans la CLI** (testé sur un vrai projet) : un script fait la même chose avec l'API de gestion, depuis Node seul. Il applique les migrations, charge la base fictive **uniquement si la base est vide** (le fichier est régénéré avec de nouveaux identifiants : le recharger créerait des doublons) et déploie la fonction :

```bash
npm run seed:sql
SUPABASE_ACCESS_TOKEN=sbp_... node scripts/setup-supabase-api.mjs <REF-DU-PROJET>
```

Le jeton d'accès se crée sur https://supabase.com/dashboard/account/tokens (portée **Organization** pour créer un projet ; à **révoquer** ensuite).

Pour que l'application utilise cette base à la place du navigateur : copier `.env.example` en `.env`, renseigner `VITE_SUPABASE_URL` (https://&lt;ref&gt;.supabase.co) et `VITE_SUPABASE_ANON_KEY` (clé **anon public**, tableau de bord > Project Settings > API), puis `npm run dev`. Pour GitHub Pages : définir ces deux valeurs comme **variables** du dépôt (Settings > Secrets and variables > Actions > Variables) : le workflow les lit. Sans variables, l'application reste en mode navigateur.

Dates de la démo : la base fictive est datée « maintenant » à sa création ; la fonction SQL `refresh_demo_dates()` décale ensuite les visites par blocs de 7 jours pour qu'elles restent « de cette semaine » (planifiée chaque nuit si `pg_cron` est disponible, sinon à lancer à la main dans l'éditeur SQL : `select public.refresh_demo_dates();`).

## Serveur MCP en lecture seule (ChatGPT, Claude, Cursor...)

Une Edge Function Supabase (`supabase/functions/mcp`) expose les données à un assistant d'IA via le protocole MCP (transport Streamable HTTP, SDK officiel `@modelcontextprotocol/server` v2, serveur sans état). **Aucun outil n'écrit dans la base.**

**URL** : `https://<REF-DU-PROJET>.supabase.co/functions/v1/mcp` (à remplacer après le déploiement)

```bash
npx supabase functions deploy mcp                    # confirmer à l'invite (ou ajouter --yes) ; verify_jwt = false vient de supabase/config.toml
```

### Les six outils (tous marqués `readOnlyHint`)

| Outil | Question typique |
| --- | --- |
| `chercher_centres` | Retrouver un centre ou lister ceux d'un secteur, d'une région, ou par statut (À visiter, Fait, En retard) |
| `fiche_centre` | Historique des visites, réponses, points faibles, scores, indicateurs du dernier mois complet, actions d'un centre |
| `centres_a_visiter` | Centres non visités cette semaine, du plus ancien au plus récent |
| `centres_en_difficulte` | Centres sous un seuil de score (par défaut 3,0/5), sur une période, avec leurs points faibles |
| `actions_en_cours` | Signalements et plans d'action non terminés, par responsable, avec le retard |
| `synthese_region` | Couverture, visites, score moyen, centres sous le seuil, actions et détail par secteur |

Les noms de région et de secteur peuvent être approximatifs (« nord est » trouve `NORD-EST`) ; en cas d'erreur l'outil renvoie la liste des choix.

### Se connecter

| Client | Où ajouter l'URL |
| --- | --- |
| Claude | Paramètres > Connecteurs > Ajouter un connecteur personnalisé |
| Claude Code | `claude mcp add --transport http audika-visites <URL>` |
| ChatGPT | Paramètres > Connecteurs, mode développeur activé (URL HTTPS publique requise) |
| Cursor | `.cursor/mcp.json` : `{ "mcpServers": { "audika-visites": { "url": "<URL>" } } }` |
| VS Code | `.vscode/mcp.json` : `{ "servers": { "audika-visites": { "type": "http", "url": "<URL>" } } }` |

### 5 questions de démonstration

1. « Quels centres de la région SUD-EST n'ont pas encore été visités cette semaine ? Commence par les plus anciens. » (`centres_a_visiter`)
2. « Fais-moi la synthèse de la région NORD-EST : couverture, score moyen, actions en retard. » (`synthese_region`)
3. « Quels centres sont en difficulté, sous 3 sur 5 sur les 4 dernières semaines, et quels sont leurs points faibles ? » (`centres_en_difficulte`)
4. « Donne-moi la fiche du centre C10001 : historique, points faibles et indicateurs. » (`fiche_centre`)
5. « Quelles actions sont en retard pour le responsable RS NE-1 ? » (`actions_en_cours`)

### Garanties et limites

- **Lecture seule** : le serveur n'émet que des requêtes `select` (testé : aucun appel d'écriture dans le code, aucune écriture reçue par la base pendant les tests).
- **Une seule définition des calculs** : l'application et le MCP utilisent le même module (`supabase/functions/_shared/stats.ts`, `period.ts`, `indicators.ts`). Dates et périodes sont calculées en heure de Paris, quel que soit le fuseau de l'appareil ou du serveur. Test de bout en bout : une visite saisie dans l'application retire le centre de « À visiter » dans l'application **et** dans le MCP, avec les mêmes chiffres.
- **Pas d'authentification** (démo) : l'adresse est publique. Le serveur utilise la clé publique `anon` : si les règles d'accès (RLS) sont un jour durcies, le MCP cesse aussi de lire (il ne reste jamais ouvert par accident).
- **Cache de 30 secondes** : le serveur garde ses lectures 30 s par instance ; une visite saisie dans l'application peut mettre jusqu'à 30 s à apparaître dans les réponses du MCP.
- Pas de limitation de débit : sur une adresse publique, un abus est possible ; Supabase applique ses quotas.
- Version du SDK : suit le guide officiel Supabase « Deploy MCP servers » (`createMcpHandler`, `McpServer`, zod 4).

### Tester

```bash
npm test                                   # 20 tests : calculs (sous 2 fuseaux horaires) et protocole MCP avec le client officiel
npm run typecheck:mcp
node scripts/smoke-mcp.ts <URL-du-MCP>     # appelle réellement les 6 outils sur un serveur en ligne et vérifie la cohérence entre outils
node scripts/smoke-edge-local.ts <chemin-de-deno>   # lance le vrai point d'entrée sous Deno contre un faux serveur REST local
NODE_PATH=$(npm root -g) node scripts/e2e-app-mcp.mjs   # navigateur réel : l'application et le MCP voient les mêmes chiffres (nécessite Playwright)
```

## Mettre en ligne sur GitHub Pages (recommandé pour la version test)

1. Créer un dépôt **public** nommé `audika-visites` sur github.com (GitHub Pages gratuit exige un dépôt public ; ne pas y mettre les fichiers Excel ni de vraies données).
2. Y envoyer le code (Add file > Upload files, ou `git push`).
3. Settings > Pages > Build and deployment > Source : **GitHub Actions**.
4. Attendre l'onglet Actions (environ 1 minute). Le site est sur `https://<ton-pseudo>.github.io/audika-visites/`.

Le workflow `.github/workflows/pages.yml` compile et publie à chaque modification sur `main`.

## Mettre en ligne (Render, gratuit)

1. Pousser le code sur GitHub.
2. Sur https://render.com : **New > Blueprint** (ou **Static Site**), choisir le dépôt. Le fichier `render.yaml` configure tout (`npm ci && npm run build`, dossier `dist`).
3. Dans **Environment**, ajouter `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` **avant** le premier build (ces variables sont lues à la compilation : après modification, relancer un déploiement).
4. L'URL fournie par Render est partageable. Chaque `git push` sur la branche principale redéploie automatiquement.

Netlify, Vercel ou GitHub Pages fonctionnent aussi (site statique, routes en `#/...`, aucune règle de réécriture nécessaire).

## Structure du code

```
supabase/functions/_shared/   CŒUR DE CALCUL PARTAGÉ (app + MCP) : stats, périodes, indicateurs, types, import Excel, génération de la démo
supabase/functions/_shared/mcp/   serveur MCP : accès aux données (lecture seule), outils, serveur
supabase/functions/mcp/       point d'entrée de l'Edge Function (index.ts) et import map (deno.json)
supabase/migrations/          base de données : tables, vues, droits de démo
supabase/config.toml          configuration (verify_jwt = false pour la fonction mcp)
src/lib/                      réexporte le cœur partagé ; roles.ts = rôles, périmètres, menus  <- AJOUTER UN RÔLE ICI
src/data/                     couche données : local.ts (navigateur) / supabase.ts (base + temps réel) / seed.ts (démo)
src/pages/  src/components/   écrans, tableau, graphiques, layout
tests/  scripts/              tests automatiques, génération du SQL de démo, tests de bout en bout
```

Ajouter un rôle (ex. directeur national) : une entrée dans `ROLES` (`scope: 'all'`, menu, page d'accueil). Aucune migration de base : `people.role` est un texte libre.

## Passer en production (à faire avant de vraies données)

1. **Authentification** : activer Supabase Auth, relier `people.auth_user_id` à l'utilisateur connecté, remplacer le sélecteur de profil par une page de connexion.
2. **RLS** : supprimer la politique `demo_open_access` et écrire des politiques par rôle (un RS ne lit/écrit que ses centres, un RR sa région).
2bis. **Serveur MCP** : le déployer SANS authentification est exclu avec de vraies données. Suivre la partie « Add authentication » du guide Supabase (OAuth 2.1 avec Supabase Auth, `verify_jwt` géré par la fonction) ou le retirer. Il lit avec la clé `anon` : tant que les politiques RLS ne sont pas par rôle, il voit tout.
3. **Volumétrie** : l'app charge toutes les visites dans le navigateur (très confortable jusqu'à quelques dizaines de milliers de lignes, soit environ 1 an à 500 centres). Au-delà : vues SQL / fonctions RPC pour les agrégats et chargement paginé.
4. Réponses aux questions stockées en JSON dans `visits.answers` : simple et suffisant ; à normaliser si des analyses SQL fines deviennent nécessaires.
5. Données personnelles : le questionnaire ne doit contenir aucune donnée patient.
