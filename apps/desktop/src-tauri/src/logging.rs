use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

use tauri::Manager;

const MAX_LOG_BYTES: u64 = 5 * 1024 * 1024;

static LOG_DIR: OnceLock<PathBuf> = OnceLock::new();
static LOG_LOCK: Mutex<()> = Mutex::new(());

/// 初始化壳日志：写入系统日志目录，并接管 panic 以留下现场。
pub fn init(app: &tauri::AppHandle) {
    let dir = app
        .path()
        .app_log_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("snap3d-desktop-logs"));
    let _ = fs::create_dir_all(&dir);
    let _ = LOG_DIR.set(dir);

    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        write("error", "panic", &info.to_string());
        default_hook(info);
    }));

    write(
        "info",
        "shell",
        &format!(
            "Snap3D {} started on {}",
            env!("CARGO_PKG_VERSION"),
            std::env::consts::OS
        ),
    );
}

pub fn log_dir() -> Option<PathBuf> {
    LOG_DIR.get().cloned()
}

pub fn write(level: &str, scope: &str, message: &str) {
    let Some(dir) = log_dir() else {
        eprintln!("[{scope}] {message}");
        return;
    };

    let _guard = LOG_LOCK.lock();
    let path = dir.join("snap3d.log");

    if let Ok(metadata) = fs::metadata(&path) {
        if metadata.len() > MAX_LOG_BYTES {
            let rotated = dir.join("snap3d.log.1");
            let _ = fs::remove_file(&rotated);
            let _ = fs::rename(&path, rotated);
        }
    }

    let normalized = message.replace(['\r', '\n'], " ⏎ ");
    let line = format!(
        "{} {:<5} [{}] {}\n",
        chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f"),
        level.to_uppercase(),
        scope,
        normalized
    );

    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&path) {
        let _ = file.write_all(line.as_bytes());
    }
}
