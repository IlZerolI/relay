# RELAY

RELAY is a local-first developer session continuity platform. It registers existing Git repositories, tracks sessions, decisions, blockers, next actions, and handoffs, and generates deterministic handoff documents. AI assistance is optional and clearly marked as interpretation.

## Requirements

- Python 3.11+
- Node.js 20+
- Git on PATH

## Backend

```bash
cd backend
python -m venv ../.venv
../.venv/Scripts/python.exe -m pip install -e .
../.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Set `RELAY_DATA_DIR` to override the data directory. The default is `~/.relay`.

## Frontend

```bash
cd frontend
npm install
npm run dev
```

The Vite dev server runs on `127.0.0.1:5173` and proxies `/api` to `127.0.0.1:8000`.

## Tests

```bash
cd backend && ../.venv/Scripts/python.exe -m pytest
cd frontend && npm run test && npm run build
```

## Follow-up workflows

- **Test results:** record a command, its result and an output excerpt on a session. RELAY never runs the command.
- **Handoff diff:** open a handoff and compare it line by line with an earlier handoff.
- **Decision prompts:** commits whose subject implies a choice appear as prompts on the project Decisions tab.
- **Roles:** the overview has a developer, reviewer and manager view. The choice is stored in the browser.
- **Local models:** Settings lists installed Ollama models and can ask Ollama to pull another one.
- **Device sync:** export all context as one JSON bundle and import it on another machine. Import never overwrites existing projects.
- **Plugins:** put JSON manifests in `<data dir>/plugins` to list integrations. RELAY does not run plugin commands.
- **Ticket links:** blockers and next actions accept a ticket URL.

## Desktop app

See `docs/desktop.md` for how the Tauri shell bundles and starts the backend, and how to rebuild it.

## Security notes

- The backend binds to `127.0.0.1` and rejects non-local hosts and origins.
- RELAY never commits, stashes, or modifies registered repositories during inspection.
- AI API keys are stored encrypted at rest with a local Fernet key.
- Every essential workflow has a deterministic fallback when AI is disabled or unavailable.
