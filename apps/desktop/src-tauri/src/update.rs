use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_updater::UpdaterExt;

use crate::{logging, DesktopState};

const CHECK_INTERVAL: Duration = Duration::from_secs(24 * 60 * 60);
const AUTO_CHECK_DELAY: Duration = Duration::from_secs(12);

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Prefs {
    auto_check: bool,
    last_check: String,
}

impl Default for Prefs {
    fn default() -> Self {
        Self {
            auto_check: true,
            last_check: String::new(),
        }
    }
}

/// 更新偏好（24h 自动检查开关与上次检查时间），持久化在应用配置目录。
pub struct UpdateState {
    prefs: Mutex<Prefs>,
    busy: AtomicBool,
}

fn store_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join("update.json"))
}

fn load(app: &AppHandle) -> Prefs {
    let Some(path) = store_path(app) else {
        return Prefs::default();
    };
    let Ok(text) = fs::read_to_string(path) else {
        return Prefs::default();
    };
    serde_json::from_str(&text).unwrap_or_default()
}

fn persist(app: &AppHandle, prefs: &Prefs) {
    let Some(path) = store_path(app) else {
        return;
    };
    if let Some(parent) = path.parent() {
        if let Err(error) = fs::create_dir_all(parent) {
            logging::write("warn", "update", &format!("create dir failed: {error}"));
            return;
        }
    }
    match serde_json::to_string_pretty(prefs) {
        Ok(text) => {
            if let Err(error) = fs::write(&path, text) {
                logging::write("warn", "update", &format!("write prefs failed: {error}"));
            }
        }
        Err(error) => logging::write("warn", "update", &format!("serialize failed: {error}")),
    }
}

impl UpdateState {
    pub fn load_from_disk(app: &AppHandle) -> Self {
        Self {
            prefs: Mutex::new(load(app)),
            busy: AtomicBool::new(false),
        }
    }

    pub fn auto_check(&self) -> bool {
        self.prefs
            .lock()
            .map(|prefs| prefs.auto_check)
            .unwrap_or(true)
    }

    pub fn toggle_auto_check(&self, app: &AppHandle) -> bool {
        let enabled = match self.prefs.lock() {
            Ok(mut prefs) => {
                prefs.auto_check = !prefs.auto_check;
                let enabled = prefs.auto_check;
                persist(app, &prefs);
                enabled
            }
            Err(_) => true,
        };
        logging::write(
            "info",
            "update",
            &format!("auto check {}", if enabled { "on" } else { "off" }),
        );
        enabled
    }

    fn should_auto_check(&self) -> bool {
        let Ok(prefs) = self.prefs.lock() else {
            return false;
        };
        if !prefs.auto_check {
            return false;
        }
        if prefs.last_check.is_empty() {
            return true;
        }
        let Ok(last) = DateTime::parse_from_rfc3339(&prefs.last_check) else {
            return true;
        };
        let elapsed = Utc::now().signed_duration_since(last.with_timezone(&Utc));
        elapsed.num_seconds() >= CHECK_INTERVAL.as_secs() as i64
    }

    fn record_check(&self, app: &AppHandle) {
        if let Ok(mut prefs) = self.prefs.lock() {
            prefs.last_check = Utc::now().to_rfc3339();
            persist(app, &prefs);
        }
    }

    fn try_begin(&self) -> bool {
        !self.busy.swap(true, Ordering::SeqCst)
    }

    fn end(&self) {
        self.busy.store(false, Ordering::SeqCst);
    }
}

fn platform_name() -> &'static str {
    match std::env::consts::OS {
        "macos" => "macOS",
        "windows" => "Windows",
        "linux" => "Linux",
        other => other,
    }
}

fn truncate(text: &str, limit: usize) -> String {
    let mut value: String = text.chars().take(limit).collect();
    if text.chars().count() > limit {
        value.push('…');
    }
    value
}

/** 菜单触发：手动检查更新，结果通过原生对话框反馈。 */
pub fn check_manual(app: &AppHandle) {
    let handle = app.clone();
    if !app.state::<UpdateState>().try_begin() {
        notice(app, "检查更新", "正在检查更新，请稍候。");
        return;
    }
    std::thread::spawn(move || {
        let state = handle.state::<UpdateState>();
        state.record_check(&handle);
        if let Err(error) = run_check(&handle, true) {
            logging::write("warn", "update", &format!("manual check failed: {error}"));
            notice(
                &handle,
                "检查更新失败",
                &format!("{}\n请确认网络可用后重试。", truncate(&error, 400)),
            );
        }
        state.end();
    });
}

/** 启动后延迟执行 24h 一次的静默检查；发现更新才提示。 */
pub fn spawn_auto_check(app: &AppHandle) {
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(AUTO_CHECK_DELAY);
        let state = handle.state::<UpdateState>();
        if !state.should_auto_check() || !state.try_begin() {
            return;
        }
        state.record_check(&handle);
        if let Err(error) = run_check(&handle, false) {
            logging::write("warn", "update", &format!("auto check failed: {error}"));
        }
        state.end();
    });
}

fn run_check(app: &AppHandle, manual: bool) -> Result<(), String> {
    let current = app.package_info().version.to_string();
    logging::write("info", "update", &format!("check from {current}"));

    let update = tauri::async_runtime::block_on(async {
        let updater = app.updater().map_err(|error| error.to_string())?;
        updater.check().await.map_err(|error| error.to_string())
    })?;

    let Some(update) = update else {
        logging::write("info", "update", "already up to date");
        if manual {
            notice(app, "检查更新", &format!("已是最新版本（{current}）。"));
        }
        return Ok(());
    };

    logging::write(
        "info",
        "update",
        &format!("update available {} -> {}", current, update.version),
    );

    let mut prompt = format!(
        "发现新版本 {}（当前 {}）。\n\n是否立即下载并安装？安装完成后应用会重新启动。",
        update.version, current
    );
    if let Some(notes) = update
        .body
        .as_deref()
        .map(str::trim)
        .filter(|text| !text.is_empty())
    {
        prompt.push_str(&format!("\n\n更新说明：\n{}", truncate(notes, 600)));
    }
    let accepted = confirm(app, "发现新版本", &prompt, "下载并安装", "稍后");
    if !accepted {
        logging::write("info", "update", "update postponed by user");
        return Ok(());
    }

    let mut downloaded = 0u64;
    let mut next_log = 0u64;
    let result = tauri::async_runtime::block_on(update.download_and_install(
        |chunk, total| {
            downloaded += chunk as u64;
            if downloaded >= next_log {
                next_log = downloaded + 2 * 1024 * 1024;
                match total {
                    Some(total) => logging::write(
                        "info",
                        "update",
                        &format!("downloaded {downloaded}/{total} bytes"),
                    ),
                    None => {
                        logging::write("info", "update", &format!("downloaded {downloaded} bytes"))
                    }
                }
            }
        },
        || logging::write("info", "update", "download finished"),
    ));

    match result {
        Ok(()) => {
            logging::write("info", "update", "update installed, restarting");
            app.dialog()
                .message("更新已安装，Snap3D 将重新启动以应用新版本。")
                .title("更新完成")
                .buttons(MessageDialogButtons::Ok)
                .blocking_show();
            app.restart();
        }
        Err(error) => {
            let message = error.to_string();
            logging::write("error", "update", &format!("install failed: {message}"));
            let lower = message.to_lowercase();
            let body = if lower.contains("signature") || lower.contains("verify") {
                "更新包签名校验失败，已拒绝安装。\n请前往官网手动下载最新版本。".to_string()
            } else {
                format!(
                    "更新安装失败：{}\n请稍后重试，或前往官网手动下载最新版本。",
                    truncate(&message, 400)
                )
            };
            notice(app, "更新失败", &body);
        }
    }

    Ok(())
}

fn notice(app: &AppHandle, title: &str, message: &str) {
    app.dialog()
        .message(message)
        .title(title)
        .buttons(MessageDialogButtons::Ok)
        .show(|_| {});
}

fn confirm(app: &AppHandle, title: &str, message: &str, ok: &str, cancel: &str) -> bool {
    app.dialog()
        .message(message)
        .title(title)
        .buttons(MessageDialogButtons::OkCancelCustom(
            ok.to_string(),
            cancel.to_string(),
        ))
        .blocking_show()
}

/** 关于面板：壳版本、平台与网页上报的 Web 构建标识。 */
pub fn show_about(app: &AppHandle) {
    let version = app.package_info().version.to_string();
    let web_build = app
        .state::<DesktopState>()
        .web_build
        .lock()
        .map(|value| value.clone())
        .unwrap_or_default();
    let web_line = if web_build.is_empty() {
        "Web 构建：未知（页面尚未上报）".to_string()
    } else {
        format!("Web 构建：{web_build}")
    };
    let message = format!(
        "Snap3D 桌面端 {version}\n平台：{}\n{web_line}\n\n页面内容随官网部署即时更新，无需重新安装。",
        platform_name()
    );
    notice(app, "关于 Snap3D", &message);
}
