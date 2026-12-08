# RELAY desktop app

The desktop app uses Tauri. It bundles the FastAPI backend as a single executable.

## How it starts the backend

- The backend is built with PyInstaller as `src-tauri/binaries/relay-backend.exe`.
- Tauri includes that file as a resource.
- On startup, the Rust shell starts `relay-backend.exe`.
- The shell waits for `http://127.0.0.1:8000/api/health` to return OK.
- The window becomes visible only after the backend is ready.
- When the window closes, the shell stops the backend process.

## Rebuild the backend executable

Run these commands from the project root.

```bash
cd backend
python -m PyInstaller --onefile --name relay-backend --distpath ../src-tauri/binaries --add-data "app/migrations;app/migrations" run_backend.py
```

Stop any running `relay-backend.exe` before rebuilding. Windows locks the file while it runs.

## Rebuild the installer

Run these commands from the project root.

```bash
cd frontend
npm run build

cd ../src-tauri
cargo tauri build
```

The installers are written to:

- `src-tauri/target/release/bundle/msi/`
- `src-tauri/target/release/bundle/nsis/`

## Data location

The backend stores data in the RELAY data directory. The default is `~/.relay`. Set `RELAY_DATA_DIR` to use another folder.
