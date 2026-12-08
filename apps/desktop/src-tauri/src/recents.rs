use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::logging;

const MAX_ITEMS: usize = 10;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentFile {
    pub path: String,
    pub name: String,
    pub opened_at: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentProject {
    pub id: String,
    pub name: String,
    pub opened_at: String,
}

#[derive(Default, Serialize, Deserialize)]
struct Recents {
    files: Vec<RecentFile>,
    projects: Vec<RecentProject>,
}

/// 最近文件 / 最近项目（各 10 条），持久化在应用配置目录。
pub struct RecentsState {
    inner: Mutex<Recents>,
}

fn store_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join("recent.json"))
}

fn load(app: &AppHandle) -> Recents {
    let Some(path) = store_path(app) else {
        return Recents::default();
    };
    let Ok(text) = fs::read_to_string(path) else {
        return Recents::default();
    };
    serde_json::from_str(&text).unwrap_or_default()
}

fn persist(app: &AppHandle, recents: &Recents) {
    let Some(path) = store_path(app) else {
        return;
    };
    if let Some(parent) = path.parent() {
        if let Err(error) = fs::create_dir_all(parent) {
            logging::write("warn", "recents", &format!("create dir failed: {error}"));
            return;
        }
    }
    match serde_json::to_string_pretty(recents) {
        Ok(text) => {
            if let Err(error) = fs::write(&path, text) {
                logging::write("warn", "recents", &format!("write failed: {error}"));
            }
        }
        Err(error) => logging::write("warn", "recents", &format!("serialize failed: {error}")),
    }
}

fn now() -> String {
    chrono::Local::now().to_rfc3339()
}

impl RecentsState {
    pub fn load_from_disk(app: &AppHandle) -> Self {
        Self {
            inner: Mutex::new(load(app)),
        }
    }

    fn snapshot(&self) -> Recents {
        self.inner
            .lock()
            .map(|recents| Recents {
                files: recents.files.clone(),
                projects: recents.projects.clone(),
            })
            .unwrap_or_default()
    }

    pub fn record_file(&self, app: &AppHandle, path: &str, name: &str) {
        let mut recents = match self.inner.lock() {
            Ok(guard) => guard,
            Err(_) => return,
        };
        recents.files.retain(|item| item.path != path);
        recents.files.insert(
            0,
            RecentFile {
                path: path.to_string(),
                name: name.to_string(),
                opened_at: now(),
            },
        );
        recents.files.truncate(MAX_ITEMS);
        persist(app, &recents);
    }

    pub fn record_project(&self, app: &AppHandle, id: &str, name: &str) {
        let mut recents = match self.inner.lock() {
            Ok(guard) => guard,
            Err(_) => return,
        };
        recents.projects.retain(|item| item.id != id);
        recents.projects.insert(
            0,
            RecentProject {
                id: id.to_string(),
                name: name.to_string(),
                opened_at: now(),
            },
        );
        recents.projects.truncate(MAX_ITEMS);
        persist(app, &recents);
    }

    pub fn file_at(&self, index: usize) -> Option<RecentFile> {
        self.inner
            .lock()
            .ok()
            .and_then(|recents| recents.files.get(index).cloned())
    }

    pub fn project_at(&self, index: usize) -> Option<RecentProject> {
        self.inner
            .lock()
            .ok()
            .and_then(|recents| recents.projects.get(index).cloned())
    }

    pub fn remove_file(&self, app: &AppHandle, path: &str) {
        let mut recents = match self.inner.lock() {
            Ok(guard) => guard,
            Err(_) => return,
        };
        recents.files.retain(|item| item.path != path);
        persist(app, &recents);
    }

    pub fn snapshot_for_menu(&self) -> (Vec<RecentFile>, Vec<RecentProject>) {
        let snapshot = self.snapshot();
        (snapshot.files, snapshot.projects)
    }
}
