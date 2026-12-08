use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::recents::RecentsState;
use crate::{logging, menu};

pub const OPEN_EVENT: &str = "desktop-open-file";
const MAX_SCENE_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneFilePayload {
    pub name: String,
    pub path: String,
    pub text: String,
    pub node_count: usize,
}

/// 关联 / 拖拽 / 最近文件带进来的待导入场景；页面就绪后由桥取走。
#[derive(Default)]
pub struct SceneOpenState {
    pending: Mutex<Option<SceneFilePayload>>,
}

impl SceneOpenState {
    pub fn take(&self) -> Option<SceneFilePayload> {
        self.pending.lock().ok().and_then(|mut slot| slot.take())
    }

    fn store(&self, payload: SceneFilePayload) {
        if let Ok(mut slot) = self.pending.lock() {
            *slot = Some(payload);
        }
    }
}

/// 只接受 .snap3d 与旧版 .snap3d.json，拒绝其他扩展名。
pub fn is_scene_file(path: &Path) -> bool {
    let Some(name) = path.file_name().and_then(|value| value.to_str()) else {
        return false;
    };
    let name = name.to_ascii_lowercase();
    name.ends_with(".snap3d") || name.ends_with(".snap3d.json")
}

pub fn read_scene(path: &Path) -> Result<SceneFilePayload, String> {
    if !is_scene_file(path) {
        return Err("只支持 .snap3d 或 .snap3d.json 文件".to_string());
    }
    let metadata = std::fs::metadata(path).map_err(|error| format!("无法读取文件：{error}"))?;
    if metadata.len() > MAX_SCENE_BYTES {
        return Err("场景文件超过 64 MB".to_string());
    }

    let text = std::fs::read_to_string(path).map_err(|error| format!("无法读取文本：{error}"))?;
    let value: serde_json::Value =
        serde_json::from_str(&text).map_err(|error| format!("不是有效的 JSON：{error}"))?;
    let node_count = value
        .get("nodes")
        .and_then(|nodes| nodes.as_array())
        .map(|nodes| nodes.len())
        .ok_or_else(|| "缺少 nodes 数组，不是 Snap3D 场景".to_string())?;

    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("scene.snap3d")
        .to_string();

    // 统一成真实路径，避免同一文件经 /tmp 与 /private/tmp 重复出现在最近文件里。
    let display_path = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());

    Ok(SceneFilePayload {
        name,
        path: display_path.display().to_string(),
        text,
        node_count,
    })
}

fn focus_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// 读取并暂存一个场景文件；`notify` 为真时通知当前页面来取。
pub fn queue(app: &AppHandle, path: &Path, notify: bool) -> Result<SceneFilePayload, String> {
    let payload = read_scene(path)?;
    let state = app
        .try_state::<SceneOpenState>()
        .ok_or_else(|| "场景导入状态尚未初始化".to_string())?;
    state.store(payload.clone());
    note_recent(app, &payload);

    logging::write(
        "info",
        "open",
        &format!("queued {} ({} nodes)", payload.path, payload.node_count),
    );

    if notify {
        focus_main(app);
        if let Err(error) = app.emit(OPEN_EVENT, ()) {
            logging::write("warn", "open", &format!("emit open event failed: {error}"));
        }
    }

    Ok(payload)
}

/// 记录最近文件并重建「最近文件」菜单。
pub fn note_recent(app: &AppHandle, payload: &SceneFilePayload) {
    if let Some(recents) = app.try_state::<RecentsState>() {
        recents.record_file(app, &payload.path, &payload.name);
    }
    menu::refresh(app);
}

/// 从启动参数里找第一个存在的场景文件（兼容旧 .snap3d.json）。
pub fn file_from_args(args: &[String]) -> Option<PathBuf> {
    args.iter().find_map(|arg| {
        if arg.starts_with('-') {
            return None;
        }
        let path = PathBuf::from(arg);
        if path.is_file() && is_scene_file(&path) {
            Some(path)
        } else {
            None
        }
    })
}

/// 冷启动：文件先入队，页面挂载后会主动取走；二次启动需同时通知当前页面。
pub fn handle_launch_args(app: &AppHandle, args: &[String], notify: bool) {
    let Some(path) = file_from_args(args) else {
        return;
    };
    if let Err(error) = queue(app, &path, notify) {
        logging::write(
            "warn",
            "open",
            &format!("open launch file {} failed: {error}", path.display()),
        );
    }
}
