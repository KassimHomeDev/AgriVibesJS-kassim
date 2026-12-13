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

Ouvrir <http://localhost:3000> et se connecter avec l’un des deux comptes configurés dans `.env`. Le proxy Next.js `frontend/src/app/api/chat/route.ts` vérifie la session puis transmet à Express l’identifiant du compte connecté. Les comptes et `AUTH_SESSION_SECRET` sont lus côté serveur et ne doivent pas être préfixés par `NEXT_PUBLIC_`.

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
