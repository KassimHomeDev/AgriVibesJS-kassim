# AgriVibe Express backend

Backend TypeScript/Express en cours de migration depuis `../../backend/` (FastAPI). Les routes publiques gardent les chemins du backend Python.

## Démarrer en développement

```bash
npm install
npm run dev
```

Avant le premier démarrage, créez `nextjsAgriibes/.env` depuis `nextjsAgriibes/.env.example` et renseignez les clés. Les processus Express et FieldSat chargent ce fichier partagé.

## Farmer memory avec Prisma et PostgreSQL

La mémoire durable conserve le champ et la culture choisis. L'identité (`id`, e-mail et nom) est synchronisée depuis les deux comptes du `.env`; les mots de passe restent dans le `.env` et ne sont jamais copiés dans PostgreSQL. Le proxy Next.js signe chaque requête `/chat` et `/memory` avec `AGRIVIBE_INTERNAL_API_SECRET`; Express rejette un identifiant utilisateur non signé ou modifié.

Depuis `nextjsAgriibes/`, démarrez PostgreSQL en local :

```bash
docker compose --env-file .env up -d postgres
```

Puis, dans `backend/`, appliquez la migration, synchronisez les utilisateurs et lancez les tests :

```bash
npm install
npm run db:setup
npm test
```

Le test PostgreSQL vérifie la persistance après reconnexion. Il est ignoré si la base n'est pas démarrée. Le port de développement est publié uniquement sur `127.0.0.1:5432`.

Le chat lit cette mémoire à chaque tour. Quand aucun autre champ n'est mentionné, `field_id` et `crop` mémorisés fournissent le contexte aux agents météo et satellite. Lorsque l'orchestrateur identifie un autre champ, l'outil `save_requirements` met à jour cette mémoire par `upsert` (même `user_id`, nouveau champ/culture). La mémoire ne contient pas l'historique des conversations.

Les routes `/memory` sont protégées par la signature interne du proxy Next.js. Le proxy prend l'identité dans la session signée, et Express vérifie cette signature avant de lire ou modifier les données. Les requêtes de lecture, modification et suppression utilisent l'identifiant utilisateur validé; une mémoire est indexée par `user_id` et reliée à `User` avec suppression en cascade. Les tests unitaires couvrent la lecture, la modification, la suppression et l'isolation entre deux comptes; le test d'intégration PostgreSQL couvre la persistance après reconnexion.

Commandes de vérification depuis `backend/` : `npm run db:setup` puis `npm test`. Les résultats doivent être consignés dans le rapport d'évaluation après leur exécution dans l'environnement local.

## Indexation automatique des PDF d’exemple

Au démarrage, Express vérifie/crée l’index Pinecone puis parcourt `backend/samples/`. Les trois fichiers connus sont associés à leur catégorie et indexés avec le même pipeline que `POST /documents`. PostgreSQL conserve leur empreinte SHA-256 et leurs métadonnées d’indexation dans `indexed_documents`; les fichiers inchangés sont ignorés aux redémarrages. Un PDF modifié est réindexé et ses anciens vecteurs sont supprimés. Une nouvelle catégorie doit être ajoutée au mapping de `src/services/sample-document-loader.ts`.

Dans Docker Compose, le conteneur backend applique d’abord les migrations Prisma puis démarre Express; l’indexation automatique a donc lieu ensuite. L’indexation utilise OpenAI Embeddings et écrit des vecteurs dans Pinecone. En mode développement hors Docker, appliquer les migrations (`npm run db:setup`) avant de démarrer Express.

Le chat et le juge d’évaluation utilisent `gpt-6.1-terra` via l’API Responses de LangChain, requise ici pour les appels d’outils. Les PDF sont vectorisés avec `text-embedding-3-large` en 3072 dimensions dans `fieldoracle-large-3072`. Ce nouvel index est distinct de l’ancien `fieldoracle` : au premier démarrage, le backend le crée et réindexe les PDF connus de `backend/samples/`. L’ancien index n’est pas supprimé.

## Traces Langfuse du chat

Quand `LANGFUSE_PUBLIC_KEY` et `LANGFUSE_SECRET_KEY` sont renseignées, le backend crée une trace par tour de chat. L’intégration officielle `@langfuse/langchain` suit l’exécution de l’agent, les générations du modèle et les appels d’outils; elle récupère aussi le modèle et les tokens lorsque LangChain les fournit. La trace est nommée `agrivibe-chat-turn`, associée au `user_id` et à la conversation (`session_id`), avec les outils et garde-fous en métadonnées. Un `LangfuseSpanProcessor` envoie les traces via OpenTelemetry et masque les numéros de téléphone dans les entrées, sorties et métadonnées avant l’export. Les clés restent exclusivement côté backend. Une panne de Langfuse ne bloque pas le chat; `trace_id` vaut alors `null`. L’identifiant est renvoyé au frontend et enregistré dans `turn_data`, afin que les retours utilisateur puissent être associés à la trace.

Le SDK OpenTelemetry est initialisé avant les modules LangChain et arrêté pendant l’arrêt gracieux du backend. `/feedback` utilise le client officiel `@langfuse/client`. Le script d’évaluation attache ses scores à la trace du tour de chat au lieu de créer une seconde trace d’évaluation; les scores sont envoyés via le client SDK. Consultez la [documentation Langfuse sur les traces de qualité](https://langfuse.com/docs/observability/best-practices) et l’[intégration LangChain JS/TS](https://langfuse.com/integrations/frameworks/langchain).

## Évaluation du chat Node

Le jeu `evals/golden.jsonl` porte les cas Golden du backend Python. `npm run eval -- --set smoke --runs 2` appelle l’API Express locale, vérifie la trajectoire des outils, les appels interdits, les textes interdits et la limite d’appels, puis utilise `JUDGE_MODEL` pour noter les réponses qui passent les contrôles. `--set full` inclut les cas de connaissances et nécessite un index Pinecone avec les documents. Le backend et PostgreSQL doivent être démarrés; FieldSat en mode démo donne les mêmes données d’évaluation à chaque run. Le runner crée puis supprime un compte temporaire par cas.

Les résultats sont écrits dans `evals/results/latest.json`. Quand les identifiants Langfuse sont définis, chaque cas et ses contrôles sont aussi envoyés comme traces/scorings Langfuse; `--no-langfuse` désactive cet envoi. `npm run eval:gate` applique le seuil `evals/gate.json`, la marge par rapport à `baseline.json` et l’obligation de réussite de tous les cas tagués safety. La baseline initiale est volontairement non calibrée : après une exécution Node représentative et revue, `npm run eval:gate -- --write-baseline` l’établit; il faut relire et versionner ce fichier explicitement. `npm run eval:check` vérifie le typage des scripts d’évaluation.

Lancez d’abord `npm run dev:fieldsat` dans un terminal, puis `npm run dev` dans un autre. Express découvre les outils MCP au démarrage et ne démarre pas si FieldSat est inaccessible.

L’API écoute sur `http://127.0.0.1:8000`; sa vérification est `GET /health`. Au démarrage, le backend vérifie l’index `PINECONE_INDEX` : s’il manque, il le crée en serverless avec la dimension configurée, la métrique cosine et le cloud/région configurés, puis attend qu’il soit prêt. Il refuse de démarrer si la dimension ou la métrique d’un index existant ne correspondent pas.

## Routes portées

| Méthode | Route | État |
|---|---|---|
| `GET` | `/health` | Disponible. |
| `POST` | `/documents` | PDF, extraction page par page, chunks, embeddings et upsert Pinecone. |
| `POST` | `/search` | Recherche vectorielle puis reranking Pinecone facultatif. |
| `POST` | `/ask` | Agent FieldOracle avec résultats et citations. |
| `POST` | `/chat` | Orchestrateur avec Knowledge et Advisory; état volatile. |
| `GET` | `/memory` | Lit le champ et la culture enregistrés pour un compte. |
| `PUT` | `/memory` | Crée ou met à jour le champ et la culture mémorisés. |
| `DELETE` | `/memory` | Oublie la mémoire persistante du compte. |
| `POST` | `/feedback` | Envoie un score Langfuse; exige les clés et un `trace_id` existant. |

## FieldSat Node MCP

Le port TypeScript est dans `src/fieldsat/`. Il expose `list_fields`, `get_weather_context` et `get_satellite_analysis` en Streamable HTTP, ainsi que le registre `fields://registry` et le prompt `field_health_brief`. `FIELDSAT_DEMO=true` utilise des fixtures; `false` sélectionne Open-Meteo et Copernicus Sentinel-2. L’URL utilisée par Express est `FIELDSAT_URL`.

## Parité fonctionnelle

Les modèles de requête/réponse, les catégories, le hash stable des PDF, le découpage par page (1000 caractères, chevauchement 150), les paramètres de recherche (top 20 rerankés vers top 4) et les prompts reprennent le backend Python. La mémoire courte des fils reste volatile; le champ et la culture durables sont maintenant dans PostgreSQL. Les variables partagées sont documentées dans `../.env.example`.

L’historique d’`/ask` et l’état de `/chat` restent en mémoire du processus et disparaissent au redémarrage, comme dans le backend Python. Seuls `field_id` et `crop` sont persistés par cette fonctionnalité.
