# AgriVibe — Node.js application

> **Watch the AgriVibe demo:** [View the deployed system demo video on Google Drive](https://drive.google.com/file/d/1sjYiI3icKG6jSp0fuS4x2GGRCWzAFx5g/view?usp=sharing)

The project is organized around a Next.js frontend and an independent Express API:

```text
nextjsAgriibes/
├── .env        # variables shared by Next.js and Express
├── .env.example
├── frontend/   # Next.js + React + TypeScript + Tailwind CSS
└── backend/    # Express + TypeScript
```

Configure the environment once in `nextjsAgriibes/.env` (create it from `.env.example`). Both applications load this root file directly; do not create app-specific `.env` files.

## Start all services with Docker Compose

Configure `nextjsAgriibes/.env`, then run these commands from this directory:

```bash
docker compose up --build -d
docker compose ps
```

Compose starts PostgreSQL, FieldSat MCP, Express, and Next.js. The API applies Prisma migrations and synchronizes the two accounts at startup. The local addresses are `http://localhost:3000` (frontend), `http://localhost:8000/health` (API), `http://localhost:8001/health` (FieldSat), and PostgreSQL at `localhost:5432`. To stop the containers without deleting the data:

```bash
docker compose down
```

PostgreSQL data remains in the Docker volume `agrivibe-postgres`.

## Install Docker on a Linux VPS

The `scripts/install-docker.sh` script installs Docker Engine, Buildx, and the Docker Compose plugin from the official repositories on Ubuntu, Debian, RHEL, Rocky Linux, AlmaLinux, CentOS Stream, or Fedora. It detects an existing installation, enables the service at startup, and verifies `docker compose`. It does not start AgriVibe services or automatically grant the current user access to the `docker` group.

After cloning the repository on the VPS, run these commands from `nextjsAgriibes/`:

```bash
sudo bash scripts/install-docker.sh
docker --version
docker compose version
```

Then configure `.env` on the VPS and start AgriVibe with the Docker Compose command above. Do not commit `.env` to GitHub.

For the GPT-6.1 Terra and large embedding migration, also update `CHAT_MODEL`, `JUDGE_MODEL`, `EMBEDDING_MODEL`, `EMBEDDING_DIMENSION`, and `PINECONE_INDEX` in both your local `.env` and the VPS `.env`, following `.env.example`. Deployment then creates a new Pinecone index and re-indexes the sample PDFs; the old index remains intact.

## Automatic deployment with GitHub Actions

The `.github/workflows/deploy.yml` workflow deploys the repository to the VPS on every push to `main`. It can also be started manually from GitHub's **Actions** tab using **Run workflow**. Git must be installed. If Docker or its Compose plugin is missing, the workflow runs `scripts/install-docker.sh`; the SSH account must then be `root` or have passwordless `sudo`. To run Compose, the account must have direct access to the Docker daemon or passwordless `sudo` access.

Under **Settings → Secrets and variables → Actions**, configure these secrets:

- `SSH_HOST`: the VPS IP address or hostname;
- `SSH_USER`: the Linux account authorized to connect to the VPS;
- `SSH_KEY`: the private SSH key authorized for the `SSH_USER` account.

On the first deployment, the workflow clones the repository into `$HOME/AgriVibesJS-kassim` under the account specified by `SSH_USER`. Beforehand, create `$HOME/AgriVibesJS-kassim/.env` on the VPS from `.env.example` and enter the production values. The workflow does not copy or replace this file. Each deployment fetches the `main` branch and runs `docker compose up --build --detach --remove-orphans`. The named PostgreSQL volume is preserved.

The VPS fetches the repository using its HTTPS URL. If the GitHub repository is private, configure read-only Git access on the VPS before the first deployment.

The frontend is published on port `3000` on all VPS interfaces. Open TCP port `3000` in both the VPS firewall and the hosting provider's network firewall, then visit `http://PUBLIC_IP:3000`. This direct address uses HTTP; for HTTPS, put a TLS proxy in front of the application.

## Local PostgreSQL without containerizing the applications

Set the PostgreSQL values in `.env`, then start the database and initialize the memory schema and accounts:

```bash
docker compose --env-file .env up -d postgres
cd backend
npm install
npm run db:setup
npm test
```

`db:setup` generates the Prisma client, applies the checked-in migration, and synchronizes the two user identities from `.env` (passwords are not stored in the database). It is safe to run again. The PostgreSQL port is bound to localhost only. Start Docker Desktop before running the Compose command.

## Frontend

```bash
cp .env.example .env
cd frontend
npm run dev
```

Open <http://localhost:3000>, choose one of the two profiles configured in `.env`, then click **Sign in**. The exercise mode does not ask for a password: anyone who can access the site can open either profile and view its chat history. The Next.js proxy at `frontend/src/app/api/chat/route.ts` checks the session, then forwards the selected profile ID to Express. Profile settings and `AUTH_SESSION_SECRET` are read on the server and must not be prefixed with `NEXT_PUBLIC_`.

For Docker deployment with direct HTTP access on port 3000, Compose sets `AUTH_COOKIE_SECURE=false` so the browser sends the session cookie. This HTTP connection does not encrypt the cookie. If you later put an HTTPS proxy in front of the application, set `AUTH_COOKIE_SECURE=true` in the VPS `.env` to re-enable the `Secure` flag.

## Node services

In the first terminal, start FieldSat MCP:

```bash
cd backend
npm install
npm run dev:fieldsat
```

In a second terminal, start Express:

```bash
cd backend
npm run dev
```

FieldSat responds at `http://127.0.0.1:8001/mcp` and `GET /health`; Express responds at `http://127.0.0.1:8000`. By default, `FIELDSAT_DEMO=true` avoids Copernicus calls. To use the real providers, set `FIELDSAT_DEMO=false` and enter the Copernicus credentials in the shared `.env` file.
