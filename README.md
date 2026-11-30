# Audika Visites

Outil de suivi des visites de centres : les **responsables secteur (RS)** visitent leurs centres et remplissent un questionnaire de 5 questions ; les **responsables région (RR)** pilotent leurs RS avec des stats consolidées et peuvent **signaler** un score bas pour déclencher un plan d'action.

> Version de test : pas de connexion, données fictives, base ouverte. À ne pas utiliser avec de vraies données avant d'avoir branché l'authentification (voir « Passer en production »).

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
- Vue SQL `v_visit_answers` : **une ligne par réponse**, lisible, à brancher sur Power BI / Excel / Metabase.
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

1. Créer un projet sur https://supabase.com (offre gratuite suffisante).
2. Menu **SQL Editor** : coller le contenu de `supabase/schema.sql` et exécuter.
3. Menu **Project Settings > API** : copier l'**URL** du projet et la clé **anon public**.
4. Copier `.env.example` en `.env` et renseigner :
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
5. `npm run dev` : l'app affiche « Base de données vide » avec un bouton **Charger les données de démo**. Un clic remplit la base ; le voyant « En direct » passe au vert et tous les utilisateurs voient les changements instantanément.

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
src/lib/roles.ts      rôles, périmètres et menus  <- AJOUTER UN RÔLE ICI
src/lib/stats.ts      scores, périodes, agrégations (toute la logique métier)
src/data/             couche données : local.ts (navigateur) / supabase.ts (base + temps réel) / seed.ts (démo)
src/lib/importer.ts   lecture/contrôle des fichiers Excel
src/lib/indicators.ts règles d'affichage des indicateurs
src/pages/            écrans
src/components/       tableau, graphiques, layout
supabase/schema.sql   base de données
```

Ajouter un rôle (ex. directeur national) : une entrée dans `ROLES` (`scope: 'all'`, menu, page d'accueil). Aucune migration de base : `people.role` est un texte libre.

## Passer en production (à faire avant de vraies données)

1. **Authentification** : activer Supabase Auth, relier `people.auth_user_id` à l'utilisateur connecté, remplacer le sélecteur de profil par une page de connexion.
2. **RLS** : supprimer la politique `test_open_access` et écrire des politiques par rôle (un RS ne lit/écrit que ses centres, un RR sa région).
3. **Volumétrie** : l'app charge toutes les visites dans le navigateur (très confortable jusqu'à quelques dizaines de milliers de lignes, soit environ 1 an à 500 centres). Au-delà : vues SQL / fonctions RPC pour les agrégats et chargement paginé.
4. Réponses aux questions stockées en JSON dans `visits.answers` : simple et suffisant ; à normaliser si des analyses SQL fines deviennent nécessaires.
5. Données personnelles : le questionnaire ne doit contenir aucune donnée patient.
