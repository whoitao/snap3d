use std::fs;
use std::path::{Path, PathBuf};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use tauri::{AppHandle, Emitter, Manager, State, Webview};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::DialogExt;

use crate::gate::StartupGate;
use crate::opening::{self, SceneFilePayload, SceneOpenState};
use crate::recents::RecentsState;
use crate::{logging, menu, DesktopState};

const MAX_EXPORT_BYTES: usize = 512 * 1024 * 1024;
const EXPORT_EXTENSIONS: &[&str] = &["glb", "gltf", "zip", "stl", "png", "json", "snap3d"];

fn sanitize_file_name(input: &str) -> String {
    let base = input
        .rsplit(|c| c == '/' || c == '\\')
        .next()
        .unwrap_or("snap3d")
        .trim();
    if base.is_empty() {
        "snap3d".to_string()
    } else {
        base.to_string()
    }
}

fn extension_of(name: &str) -> Option<String> {
    name.rsplit_once('.')
        .map(|(_, extension)| extension.to_ascii_lowercase())
}

fn dialog_path(path: tauri_plugin_dialog::FilePath) -> Result<PathBuf, String> {
    path.into_path()
        .map_err(|error| format!("保存路径无效：{error}"))
}

/// 能力清单允许本地调试源，但发布构建只信任 snap3d.top，防止本机任意网页调用原生命令。
fn ensure_trusted_page(webview: &Webview) -> Result<(), String> {
    let url = webview
        .url()
        .map_err(|error| format!("无法读取页面地址：{error}"))?;
    let host = url.host_str().unwrap_or_default();
    let local_dev = cfg!(debug_assertions) && matches!(host, "localhost" | "127.0.0.1");
    let trusted = match url.scheme() {
        "https" => host == "snap3d.top" || host.ends_with(".snap3d.top"),
        "http" => local_dev,
        _ => false,
    };

    if trusted {
        Ok(())
    } else {
        Err("当前页面无权使用桌面端能力".to_string())
    }
}

#[tauri::command]
pub async fn save_export_file(
    app: AppHandle,
    webview: Webview,
    file_name: String,
    data_base64: String,
) -> Result<Option<String>, String> {
    ensure_trusted_page(&webview)?;
    let file_name = sanitize_file_name(&file_name);
    let extension = extension_of(&file_name).ok_or_else(|| "文件名缺少扩展名".to_string())?;
    if !EXPORT_EXTENSIONS.contains(&extension.as_str()) {
        return Err(format!("不支持的文件类型：.{extension}"));
    }
    if data_base64.is_empty() {
        return Err("导出内容为空".to_string());
    }

    let bytes = STANDARD
        .decode(data_base64.as_bytes())
        .map_err(|_| "导出内容不是有效的 base64".to_string())?;
    if bytes.len() > MAX_EXPORT_BYTES {
        return Err("导出文件超过 512 MB".to_string());
    }

    let picked = app
        .dialog()
        .file()
        .set_file_name(&file_name)
        .add_filter(extension.to_uppercase(), &[extension.as_str()])
        .blocking_save_file();

    let Some(picked) = picked else {
        return Ok(None);
    };
    let path = dialog_path(picked)?;
    fs::write(&path, bytes).map_err(|error| format!("写入失败：{error}"))?;
    Ok(Some(path.display().to_string()))
}

pub fn pick_scene(app: &AppHandle) -> Result<Option<SceneFilePayload>, String> {
    let picked = app
        .dialog()
        .file()
        .add_filter("Snap3D 场景", &["snap3d", "json"])
        .blocking_pick_file();

    let Some(picked) = picked else {
        return Ok(None);
    };
    let path = dialog_path(picked)?;
    opening::read_scene(&path).map(Some)
}

#[tauri::command]
pub async fn read_scene_file(
    app: AppHandle,
    webview: Webview,
) -> Result<Option<SceneFilePayload>, String> {
    ensure_trusted_page(&webview)?;
    let payload = pick_scene(&app)?;
    if let Some(scene) = payload.as_ref() {
        opening::note_recent(&app, scene);
    }
    Ok(payload)
}

/** 冷启动 / 后台唤起后，页面主动取走待导入场景（一次性）。 */
#[tauri::command]
pub fn take_pending_scene(
    webview: Webview,
    state: State<'_, SceneOpenState>,
) -> Result<Option<SceneFilePayload>, String> {
    ensure_trusted_page(&webview)?;
    Ok(state.take())
}

/** 拖拽进入窗口：只读第一个合法的 .snap3d，随后用事件通知页面。 */
#[tauri::command]
pub fn queue_dropped_scene(
    app: AppHandle,
    webview: Webview,
    paths: Vec<String>,
) -> Result<usize, String> {
    ensure_trusted_page(&webview)?;
    let mut queued = 0;
    for raw in paths.iter().take(8) {
        let path = PathBuf::from(raw);
        if !opening::is_scene_file(&path) {
            continue;
        }
        match opening::queue(&app, &path, false) {
            Ok(_) => {
                queued += 1;
                break;
            }
            Err(error) => logging::write("warn", "drop", &format!("{raw}: {error}")),
        }
    }
    if queued > 0 {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.set_focus();
        }
        if let Err(error) = app.emit(opening::OPEN_EVENT, ()) {
            logging::write("warn", "drop", &format!("emit open event failed: {error}"));
        }
    }
    Ok(queued)
}

/** 网页打开项目时登记到「最近项目」，供菜单快速回到。 */
#[tauri::command]
pub fn record_recent_project(
    app: AppHandle,
    webview: Webview,
    id: String,
    name: String,
) -> Result<(), String> {
    ensure_trusted_page(&webview)?;
    let id = id.trim();
    if id.is_empty() || id.len() > 64 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err("项目 ID 不合法".to_string());
    }
    let name: String = name.trim().chars().take(120).collect();
    let name = if name.is_empty() {
        "未命名项目".to_string()
    } else {
        name
    };

    if let Some(recents) = app.try_state::<RecentsState>() {
        recents.record_project(&app, id, &name);
    }
    menu::refresh(&app);
    Ok(())
}

#[tauri::command]
pub fn reveal_in_folder(webview: Webview, path: String) -> Result<(), String> {
    ensure_trusted_page(&webview)?;
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err("文件不存在".to_string());
    }
    reveal_path(&target)
}

#[tauri::command]
pub fn copy_text(app: AppHandle, webview: Webview, text: String) -> Result<(), String> {
    ensure_trusted_page(&webview)?;
    if text.len() > 1024 * 1024 {
        return Err("复制内容超过 1 MB".to_string());
    }
    app.clipboard()
        .write_text(text)
        .map_err(|error| format!("写入剪贴板失败：{error}"))
}

/** 网页上报构建标识，供「关于」面板展示；只接受短 ASCII 标识。 */
#[tauri::command]
pub fn set_web_build(app: AppHandle, webview: Webview, build: String) -> Result<(), String> {
    ensure_trusted_page(&webview)?;
    let build = build.trim();
    if build.len() > 64
        || !build
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
    {
        return Err("Web 构建标识不合法".to_string());
    }
    if let Ok(mut slot) = app.state::<DesktopState>().web_build.lock() {
        *slot = build.to_string();
    }
    logging::write("info", "web", &format!("build {}", build));
    Ok(())
}

#[tauri::command]
pub fn log_web_event(level: String, message: String) {
    let level = match level.as_str() {
        "error" | "warn" | "info" => level,
        _ => "info".to_string(),
    };
    let message: String = message.chars().take(4000).collect();
    logging::write(&level, "web", &message);
}

#[tauri::command]
pub fn desktop_page_ready(gate: State<'_, StartupGate>) {
    gate.mark_ready();
}

#[tauri::command]
pub fn retry_remote(app: AppHandle, gate: State<'_, StartupGate>) -> Result<(), String> {
    let url = app.state::<DesktopState>().start_url.clone();
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "主窗口不存在".to_string())?;
    gate.arm(&app, &url);
    window
        .navigate(url)
        .map_err(|error| format!("重新加载失败：{error}"))
}

#[tauri::command]
pub fn open_logs() -> Result<(), String> {
    let dir = logging::log_dir().ok_or_else(|| "日志目录尚未初始化".to_string())?;
    fs::create_dir_all(&dir).map_err(|error| format!("无法创建日志目录：{error}"))?;
    open_folder(&dir)
}

pub fn open_folder(path: &Path) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(path)
            .status()
            .map_err(|error| format!("无法打开目录：{error}"))?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(path)
            .status()
            .map_err(|error| format!("无法打开目录：{error}"))?;
        return Ok(());
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(path)
            .status()
            .map_err(|error| format!("无法打开目录：{error}"))?;
        return Ok(());
    }

    #[allow(unreachable_code)]
    Err("当前平台不支持打开目录".to_string())
}

fn reveal_path(path: &Path) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg("-R")
            .arg(path)
            .status()
            .map_err(|error| format!("无法打开 Finder：{error}"))?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(format!("/select,{}", path.display()))
            .status()
            .map_err(|error| format!("无法打开资源管理器：{error}"))?;
        return Ok(());
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let parent = path.parent().unwrap_or(path);
        std::process::Command::new("xdg-open")
            .arg(parent)
            .status()
            .map_err(|error| format!("无法打开文件管理器：{error}"))?;
        return Ok(());
    }

    #[allow(unreachable_code)]
    Err("当前平台不支持定位文件".to_string())
}
