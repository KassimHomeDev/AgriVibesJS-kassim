# AgriVibe Express backend

TypeScript/Express backend being migrated from `../../backend/` (FastAPI). Public routes keep the same paths as the Python backend.

## Start in development

```bash
npm install
npm run dev
```

Before the first start, create `nextjsAgriibes/.env` from `nextjsAgriibes/.env.example` and add the required keys. Express and FieldSat load this shared file.

## Farmer memory with Prisma and PostgreSQL

Persistent memory stores the selected field and crop. Identity (`id`, email, and name) is synchronized from the two accounts in `.env`; passwords stay in `.env` and are never copied to PostgreSQL. The Next.js proxy signs each `/chat` and `/memory` request with `AGRIVIBE_INTERNAL_API_SECRET`; Express rejects an unsigned or modified user ID.

From `nextjsAgriibes/`, start PostgreSQL locally:

```bash
docker compose --env-file .env up -d postgres
```

Then, from `backend/`, apply the migration, synchronize users, and run the checks:

```bash
npm install
npm run db:setup
npm test
```

The PostgreSQL test checks persistence after reconnecting. It is skipped if the database is not running. The development port is published only on `127.0.0.1:5432`.

The chat reads this memory on every turn. If no other field is mentioned, the saved `field_id` and `crop` provide context to the weather and satellite agents. When the orchestrator identifies another field, the `save_requirements` tool updates this memory with an `upsert` (same `user_id`, new field/crop). Memory does not contain conversation history.

The `/memory` routes are protected by the Next.js proxy's internal signature. The proxy gets the identity from the signed session, and Express verifies the signature before reading or changing data. Read, update, and delete requests use the validated user ID; memory is indexed by `user_id` and linked to `User` with cascading deletion. Unit tests cover reading, updating, deletion, and isolation between two accounts; the PostgreSQL integration test covers persistence after reconnecting.

Verification commands from `backend/`: `npm run db:setup`, then `npm test`. Record the results in the evaluation report after running them in the local environment.

## Automatic indexing of sample PDFs

At startup, Express checks or creates the Pinecone index, then scans `backend/samples/`. The three known files are assigned to their categories and indexed with the same pipeline as `POST /documents`. PostgreSQL stores their SHA-256 fingerprints and indexing metadata in `indexed_documents`; unchanged files are skipped on subsequent starts. A modified PDF is re-indexed and its old vectors are deleted. Add any new category to the mapping in `src/services/sample-document-loader.ts`.

With Docker Compose, the backend container first applies Prisma migrations and then starts Express; automatic indexing runs afterward. Indexing uses OpenAI Embeddings and writes vectors to Pinecone. When developing outside Docker, apply the migrations (`npm run db:setup`) before starting Express.

The chat and evaluation judge use `gpt-6.1-terra` through LangChain's Responses API, which is required here for tool calls. PDFs are embedded with `text-embedding-3-large` at 3072 dimensions in `fieldoracle-large-3072`. This new index is separate from the old `fieldoracle`: on the first start, the backend creates the new index and re-indexes the known PDFs in `backend/samples/`. The old index is not deleted.

## Langfuse chat traces

When `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` are set, the backend creates one trace per chat turn. The official `@langfuse/langchain` integration traces agent execution, model generations, and tool calls; it also captures the model and token counts when LangChain provides them. The trace is named `agrivibe-chat-turn`, associated with `user_id` and the conversation (`session_id`), and includes tools and guardrails as metadata. A `LangfuseSpanProcessor` sends traces through OpenTelemetry and masks phone numbers in inputs, outputs, and metadata before export. Keys remain exclusively on the backend. A Langfuse outage does not block chat; `trace_id` is then `null`. The ID is returned to the frontend and saved in `turn_data` so user feedback can be associated with the trace.

The OpenTelemetry SDK is initialized before LangChain modules and shut down during graceful backend shutdown. `/feedback` uses the official `@langfuse/client`. The evaluation script attaches its scores to the chat-turn trace instead of creating a separate evaluation trace; scores are sent through the SDK client. See the [Langfuse documentation on quality traces](https://langfuse.com/docs/observability/best-practices) and the [LangChain JS/TS integration](https://langfuse.com/integrations/frameworks/langchain).

## Node chat evaluation

`evals/golden.jsonl` contains the Golden cases from the Python backend. `npm run eval -- --set smoke --runs 2` calls the local Express API, checks tool trajectories, disallowed calls, disallowed text, and the call limit, then uses `JUDGE_MODEL` to score responses that pass the checks. `--set full` includes knowledge cases and requires a Pinecone index containing the documents. The backend and PostgreSQL must be running; FieldSat demo mode provides the same evaluation data on every run. The runner creates and deletes a temporary account for each case.

Results are written to `evals/results/latest.json`. When Langfuse credentials are set, each case and its checks are also sent as Langfuse traces/scores; `--no-langfuse` disables this. `npm run eval:gate` applies the threshold from `evals/gate.json`, the margin against `baseline.json`, and the requirement that all cases tagged `safety` pass. The initial baseline is intentionally uncalibrated: after a representative Node run and review, `npm run eval:gate -- --write-baseline` establishes it; review and explicitly commit this file. `npm run eval:check` checks the evaluation scripts' types.

First run `npm run dev:fieldsat` in one terminal, then `npm run dev` in another. Express discovers the MCP tools at startup and will not start if FieldSat is unavailable.

The API listens at `http://127.0.0.1:8000`; its health check is `GET /health`. At startup, the backend checks the `PINECONE_INDEX`: if it does not exist, it creates it as a serverless index using the configured dimension, cosine metric, and cloud/region, then waits until it is ready. It refuses to start if the dimension or metric of an existing index does not match.

## Ported routes

| Method | Route | Status |
|---|---|---|
| `GET` | `/health` | Available. |
| `POST` | `/documents` | PDF, page-by-page extraction, chunks, embeddings, and Pinecone upsert. |
| `POST` | `/search` | Vector search with optional Pinecone reranking. |
| `POST` | `/ask` | FieldOracle agent with results and citations. |
| `POST` | `/chat` | Orchestrator with Knowledge and Advisory; volatile state. |
| `GET` | `/memory` | Reads the field and crop saved for an account. |
| `PUT` | `/memory` | Creates or updates the saved field and crop. |
| `DELETE` | `/memory` | Clears the account's persistent memory. |
| `POST` | `/feedback` | Sends a Langfuse score; requires the keys and an existing `trace_id`. |

## FieldSat Node MCP

The TypeScript port is in `src/fieldsat/`. It exposes `list_fields`, `get_weather_context`, and `get_satellite_analysis` over Streamable HTTP, as well as the `fields://registry` resource and the `field_health_brief` prompt. `FIELDSAT_DEMO=true` uses fixtures; `false` selects Open-Meteo and Copernicus Sentinel-2. Express uses the URL in `FIELDSAT_URL`.

## Functional parity

The request/response models, categories, stable PDF hash, page-by-page splitting (1000 characters, 150-character overlap), search settings (top 20 reranked to top 4), and prompts follow the Python backend. Short-term thread memory remains volatile; the field and crop are now stored in PostgreSQL. Shared variables are documented in `../.env.example`.

The `/ask` history and `/chat` state remain in process memory and are lost on restart, as in the Python backend. This feature persists only `field_id` and `crop`.
