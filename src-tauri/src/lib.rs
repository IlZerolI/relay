use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::process::{Child, Command};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;
use tauri::Manager;

struct BackendState(Mutex<Option<Child>>);

fn wait_for_backend() -> bool {
    let addr: SocketAddr = "127.0.0.1:8000".parse().expect("address");
    for _ in 0..30 {
        if let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(500)) {
            let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
            let _ = stream.write_all(b"GET /api/health HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n");
            let mut buffer = [0u8; 256];
            if let Ok(size) = stream.read(&mut buffer) {
                let response = String::from_utf8_lossy(&buffer[..size]);
                if response.contains("200 OK") {
                    return true;
                }
            }
        }
        thread::sleep(Duration::from_millis(500));
    }
    false
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(BackendState(Mutex::new(None)))
        .setup(|app| {
            let resource_dir = app.path().resource_dir().expect("resource dir");
            let mut backend_path = resource_dir.join("relay-backend.exe");
            if !backend_path.exists() {
                backend_path = resource_dir.join("binaries").join("relay-backend.exe");
            }
            if backend_path.exists() {
                match Command::new(&backend_path).spawn() {
                    Ok(child) => {
                        *app.state::<BackendState>().0.lock().unwrap() = Some(child);
                    }
                    Err(err) => {
                        eprintln!("Failed to start backend: {err}");
                    }
                }
            } else {
                eprintln!("Backend executable not found at {}", backend_path.display());
            }

            let ready = wait_for_backend();
            if !ready {
                eprintln!("Backend did not become ready in time.");
            }

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                if let Some(state) = window.try_state::<BackendState>() {
                    if let Some(mut child) = state.0.lock().unwrap().take() {
                        let _ = child.kill();
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running RELAY");
}
