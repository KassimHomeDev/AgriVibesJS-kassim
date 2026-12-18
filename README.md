# AgriVibe — application Node.js

Le projet est organisé autour d’un frontend Next.js et d’une API Express indépendante :

```text
nextjsAgriibes/
├── .env        # variables shared by Next.js and Express
├── .env.example
├── frontend/   # Next.js + React + TypeScript + Tailwind CSS
└── backend/    # Express + TypeScript
```

Configure the environment once in `nextjsAgriibes/.env` (create it from `.env.example`).
Both applications load this root file directly; do not create app-specific `.env` files.

## Démarrer tous les services avec Docker Compose

Configurez `nextjsAgriibes/.env`, puis depuis ce dossier lancez :

```bash
docker compose up --build -d
docker compose ps
```

Compose démarre PostgreSQL, FieldSat MCP, Express et Next.js. L’API applique les migrations Prisma et synchronise les deux comptes au démarrage. Les adresses locales sont `http://localhost:3000` (frontend), `http://localhost:8000/health` (API), `http://localhost:8001/health` (FieldSat) et PostgreSQL `localhost:5432`. Pour arrêter les conteneurs sans supprimer les données :

```bash
docker compose down
```

Les données PostgreSQL restent dans le volume Docker `agrivibe-postgres`.

## Préparer Docker sur un VPS Linux

Le script `scripts/install-docker.sh` installe Docker Engine, Buildx et le plugin Docker Compose depuis les dépôts officiels sur Ubuntu, Debian, RHEL, Rocky Linux, AlmaLinux, CentOS Stream ou Fedora. Il détecte une installation déjà présente, active le service au démarrage et vérifie `docker compose`. Il ne lance pas les services AgriVibe et ne donne pas automatiquement à l’utilisateur courant l’accès au groupe `docker`.

Après avoir cloné le dépôt sur le VPS, depuis `nextjsAgriibes/` :

```bash
sudo bash scripts/install-docker.sh
docker --version
docker compose version
```

Configurez ensuite le `.env` sur le VPS et démarrez AgriVibe avec la commande Docker Compose ci-dessus. N’envoyez pas le `.env` dans GitHub.

Pour la migration GPT-6.1 Terra et embeddings large, mettez également à jour dans le `.env` local et celui du VPS les variables `CHAT_MODEL`, `JUDGE_MODEL`, `EMBEDDING_MODEL`, `EMBEDDING_DIMENSION` et `PINECONE_INDEX` selon `.env.example`. Le déploiement crée alors un nouvel index Pinecone et réindexe les PDF d’exemple; l’ancien index reste intact.

## Déploiement automatique avec GitHub Actions

Le workflow `.github/workflows/deploy.yml` déploie le dépôt sur le VPS à chaque push sur `main`. Il peut aussi être lancé manuellement depuis l’onglet **Actions** de GitHub avec **Run workflow**. Git doit être installé. Si Docker ou son plugin Compose manque, le workflow lance `scripts/install-docker.sh`; le compte SSH doit alors être `root` ou disposer de `sudo` sans mot de passe. Pour exécuter Compose, le compte doit accéder au démon Docker directement ou via `sudo` sans mot de passe.

Dans **Settings → Secrets and variables → Actions**, configurez les secrets suivants :

- `SSH_HOST` : adresse IP ou nom d’hôte du VPS ;
- `SSH_USER` : nom du compte Linux autorisé à se connecter au VPS ;
- `SSH_KEY` : clé privée SSH autorisée pour le compte `SSH_USER`.

Au premier déploiement, le workflow clone le dépôt dans `$HOME/AgriVibesJS-kassim` pour le compte défini par `SSH_USER`. Créez auparavant le fichier `$HOME/AgriVibesJS-kassim/.env` sur le VPS à partir de `.env.example` et renseignez les valeurs de production. Le workflow ne copie ni ne remplace ce fichier. Chaque déploiement récupère la branche `main` et exécute `docker compose up --build --detach --remove-orphans`. Le volume PostgreSQL nommé est conservé.

Le dépôt est récupéré par le VPS avec son URL HTTPS. Si le dépôt GitHub est privé, il faudra aussi configurer un accès Git en lecture sur le VPS avant le premier déploiement.

Le frontend est publié sur le port `3000` de toutes les interfaces du VPS. Ouvrez TCP `3000` dans le firewall du VPS et dans le firewall réseau de l’hébergeur, puis accédez à `http://IP_PUBLIQUE:3000`. Cette adresse directe est en HTTP ; pour HTTPS, placez un proxy TLS devant l’application.

## PostgreSQL local sans Dockeriser les applications

Set the PostgreSQL values in `.env`, then start the database and initialize the memory schema/accounts:

```bash
docker compose --env-file .env up -d postgres
cd backend
npm install
npm run db:setup
npm test
```

`db:setup` generates the Prisma client, applies the checked-in migration and synchronizes the two user identities from `.env` (passwords are not stored in the database). It is safe to rerun. The PostgreSQL port is bound to localhost only. Start Docker Desktop before running the Compose command.

## Frontend

```bash
cp .env.example .env
cd frontend
npm run dev
```

Ouvrir <http://localhost:3000>, choisir l’un des deux profils configurés dans `.env`, puis cliquer sur **Se connecter**. Le mode exercice ne demande pas de mot de passe : toute personne pouvant accéder au site peut ouvrir les deux profils et consulter leurs historiques. Le proxy Next.js `frontend/src/app/api/chat/route.ts` vérifie la session puis transmet à Express l’identifiant du profil choisi. Les paramètres des profils et `AUTH_SESSION_SECRET` sont lus côté serveur et ne doivent pas être préfixés par `NEXT_PUBLIC_`.

Pour le déploiement Docker avec accès direct en HTTP sur le port 3000, Compose définit `AUTH_COOKIE_SECURE=false` afin que le navigateur renvoie le cookie de session. Cet accès HTTP ne chiffre pas le cookie. Si tu places plus tard un proxy HTTPS devant l’application, définis `AUTH_COOKIE_SECURE=true` dans le `.env` du VPS pour réactiver le drapeau `Secure`.

## Services Node

Dans un premier terminal, démarrez FieldSat MCP :

```bash
cd backend
npm install
npm run dev:fieldsat
```

Dans un second terminal, démarrez Express :

```bash
cd backend
npm run dev
```

FieldSat répond sur `http://127.0.0.1:8001/mcp` et `GET /health`; Express répond sur `http://127.0.0.1:8000`. Par défaut, `FIELDSAT_DEMO=true` évite les appels Copernicus. Pour utiliser les providers réels, mettre `FIELDSAT_DEMO=false` et renseigner les identifiants Copernicus dans le `.env` partagé.
