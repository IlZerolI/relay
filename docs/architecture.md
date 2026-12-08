# RELAY architecture

## Components

- `backend/app`: FastAPI application, routers, models, schemas, and services.
- `backend/app/services/git.py`: read-only Git inspection through the Git CLI.
- `backend/app/services/handoff.py`: deterministic handoff generation from verified Git facts and recorded context.
- `backend/app/services/ai`: optional provider registry, prompt assembly, and fallback output.
- `frontend/src`: React application with routing, TanStack Query data fetching, and a dark-first Tailwind UI.

## Data

SQLite is stored in the RELAY data directory. Tables are normalized and migrated on startup. AI credentials are encrypted with a local Fernet key.

## Local-only access

The backend binds to `127.0.0.1` and validates the request host and origin. The frontend dev server proxies `/api` to the backend.

## Handoffs

Handoffs are generated from verified Git facts plus recorded developer context. Sections sourced from Git are tagged. RELAY never claims builds or tests were run unless evidence exists.
