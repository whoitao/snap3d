use std::path::PathBuf;
use std::sync::atomic::Ordering;

use tauri::menu::{
    CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder,
};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

use crate::opening;
use crate::recents::RecentsState;
use crate::update::UpdateState;
use crate::{commands, logging, update, DesktopState};

pub const MENU_EVENT: &str = "desktop-menu";

pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let about = MenuItemBuilder::with_id("app-about", "关于 Snap3D").build(app)?;
    let check_updates = MenuItemBuilder::with_id("app-check-updates", "检查更新…").build(app)?;
    let auto_update = CheckMenuItemBuilder::with_id("app-toggle-auto-update", "自动检查更新")
        .checked(app.state::<UpdateState>().auto_check())
        .build(app)?;
    let open_logs = MenuItemBuilder::with_id("app-open-logs", "打开日志目录").build(app)?;
    let clear_data = MenuItemBuilder::with_id("app-clear-data", "清除网站数据…").build(app)?;
    let app_menu = SubmenuBuilder::new(app, "Snap3D")
        .item(&about)
        .item(&check_updates)
        .item(&auto_update)
        .separator()
        .item(&open_logs)
        .item(&clear_data)
        .separator()
        .item(&PredefinedMenuItem::quit(app, Some("退出 Snap3D"))?)
        .build()?;

    let new_project = MenuItemBuilder::with_id("file-new", "新建项目")
        .accelerator("CmdOrCtrl+N")
        .build(app)?;
    let projects = MenuItemBuilder::with_id("file-projects", "打开项目列表…")
        .accelerator("CmdOrCtrl+Shift+O")
        .build(app)?;
    let open_scene = MenuItemBuilder::with_id("file-open-scene", "打开本地场景…")
        .accelerator("CmdOrCtrl+O")
        .build(app)?;
    let save = MenuItemBuilder::with_id("file-save", "保存")
        .accelerator("CmdOrCtrl+S")
        .build(app)?;
    let save_as = MenuItemBuilder::with_id("file-save-as", "另存为场景文件…")
        .accelerator("CmdOrCtrl+Shift+S")
        .build(app)?;
    let export = MenuItemBuilder::with_id("file-export", "导出…")
        .accelerator("CmdOrCtrl+E")
        .build(app)?;
    let publish = MenuItemBuilder::with_id("file-publish", "发布…")
        .accelerator("CmdOrCtrl+Shift+P")
        .build(app)?;
    let reload = MenuItemBuilder::with_id("view-reload", "重新加载")
        .accelerator("CmdOrCtrl+R")
        .build(app)?;

    let (recent_files, recent_projects) = app.state::<RecentsState>().snapshot_for_menu();

    let mut files_menu = SubmenuBuilder::new(app, "最近文件");
    if recent_files.is_empty() {
        files_menu = files_menu.item(
            &MenuItemBuilder::with_id("recent-file-none", "暂无最近文件")
                .enabled(false)
                .build(app)?,
        );
    } else {
        for (index, item) in recent_files.iter().enumerate() {
            files_menu = files_menu.item(
                &MenuItemBuilder::with_id(format!("recent-file-{index}"), &item.name).build(app)?,
            );
        }
    }
    let files_menu = files_menu.build()?;

    let mut projects_menu = SubmenuBuilder::new(app, "最近项目");
    if recent_projects.is_empty() {
        projects_menu = projects_menu.item(
            &MenuItemBuilder::with_id("recent-project-none", "暂无最近项目")
                .enabled(false)
                .build(app)?,
        );
    } else {
        for (index, item) in recent_projects.iter().enumerate() {
            projects_menu = projects_menu.item(
                &MenuItemBuilder::with_id(format!("recent-project-{index}"), &item.name)
                    .build(app)?,
            );
        }
    }
    let projects_menu = projects_menu.build()?;

    let file_menu = SubmenuBuilder::new(app, "文件")
        .item(&new_project)
        .item(&projects)
        .item(&open_scene)
        .item(&files_menu)
        .item(&projects_menu)
        .separator()
        .item(&save)
        .item(&save_as)
        .item(&export)
        .item(&publish)
        .separator()
        .item(&reload)
        .separator()
        .item(&PredefinedMenuItem::close_window(app, Some("关闭窗口"))?)
        .build()?;

    let zoom_in = MenuItemBuilder::with_id("view-zoom-in", "放大")
        .accelerator("CmdOrCtrl+=")
        .build(app)?;
    let zoom_out = MenuItemBuilder::with_id("view-zoom-out", "缩小")
        .accelerator("CmdOrCtrl+-")
        .build(app)?;
    let zoom_reset = MenuItemBuilder::with_id("view-zoom-reset", "实际大小")
        .accelerator("CmdOrCtrl+0")
        .build(app)?;
    // Windows/Linux 的加速键解析器不接受 Meta（Cmd）修饰键，全屏用平台各自惯例快捷键。
    let fullscreen_accelerator = if cfg!(target_os = "macos") {
        "Ctrl+Cmd+F"
    } else {
        "F11"
    };
    let fullscreen = MenuItemBuilder::with_id("view-fullscreen", "切换全屏")
        .accelerator(fullscreen_accelerator)
        .build(app)?;
    let view_menu = SubmenuBuilder::new(app, "视图")
        .item(&zoom_in)
        .item(&zoom_out)
        .item(&zoom_reset)
        .separator()
        .item(&fullscreen)
        .build()?;

    let window_menu = SubmenuBuilder::new(app, "窗口")
        .item(&PredefinedMenuItem::minimize(app, Some("最小化"))?)
        .item(&PredefinedMenuItem::zoom(app, Some("缩放"))?)
        .build()?;

    let menu = MenuBuilder::new(app)
        .items(&[&app_menu, &file_menu, &view_menu, &window_menu])
        .build()?;
    app.set_menu(menu)?;
    Ok(())
}

/** 最近文件 / 项目变化后重建菜单；调用方可能来自工作线程，统一回主线程。 */
pub fn refresh(app: &AppHandle) {
    let handle = app.clone();
    if let Err(error) = app.run_on_main_thread(move || {
        if let Err(error) = build(&handle) {
            logging::write("warn", "menu", &format!("rebuild failed: {error}"));
        }
    }) {
        logging::write("warn", "menu", &format!("schedule rebuild failed: {error}"));
    }
}

pub fn handle_event(app: &AppHandle, event: tauri::menu::MenuEvent) {
    let id = event.id().as_ref();

    if let Some(index) = recent_index(id, "recent-file-") {
        open_recent_file(app, index);
        return;
    }
    if let Some(index) = recent_index(id, "recent-project-") {
        open_recent_project(app, index);
        return;
    }

    match id {
        "app-about" => update::show_about(app),
        "app-check-updates" => update::check_manual(app),
        "app-toggle-auto-update" => {
            app.state::<UpdateState>().toggle_auto_check(app);
            refresh(app);
        }
        "app-open-logs" => open_logs(),
        "app-clear-data" => clear_site_data(app),
        "file-projects" => {
            let url = app.state::<DesktopState>().workspace_url.clone();
            navigate(app, url);
        }
        "view-reload" => {
            if let Some(window) = app.get_webview_window("main") {
                if let Err(error) = window.reload() {
                    logging::write("error", "menu", &format!("reload failed: {error}"));
                }
            }
        }
        "view-zoom-in" => adjust_zoom(app, 10),
        "view-zoom-out" => adjust_zoom(app, -10),
        "view-zoom-reset" => set_zoom(app, 100),
        "view-fullscreen" => toggle_fullscreen(app),
        "file-new" | "file-open-scene" | "file-save" | "file-save-as" | "file-export"
        | "file-publish" => {
            let action = id.trim_start_matches("file-");
            logging::write("info", "menu", &format!("emit {action}"));
            if let Err(error) = app.emit(MENU_EVENT, action) {
                logging::write("error", "menu", &format!("emit {action} failed: {error}"));
            }
        }
        _ => {}
    }
}

fn recent_index(id: &str, prefix: &str) -> Option<usize> {
    id.strip_prefix(prefix)?.parse::<usize>().ok()
}

fn open_recent_file(app: &AppHandle, index: usize) {
    let handle = app.clone();
    std::thread::spawn(move || {
        let Some(recent) = handle.state::<RecentsState>().file_at(index) else {
            return;
        };
        let path = PathBuf::from(&recent.path);
        if let Err(error) = opening::queue(&handle, &path, true) {
            logging::write("warn", "menu", &format!("open recent failed: {error}"));
            handle
                .state::<RecentsState>()
                .remove_file(&handle, &recent.path);
            refresh(&handle);
            handle
                .dialog()
                .message(format!("无法打开：{}\n{error}", recent.path))
                .title("Snap3D · 打开失败")
                .show(|_| {});
        }
    });
}

fn open_recent_project(app: &AppHandle, index: usize) {
    let Some(project) = app.state::<RecentsState>().project_at(index) else {
        return;
    };
    if project.id.is_empty() {
        return;
    }
    let mut url = app.state::<DesktopState>().workspace_url.clone();
    url.set_path(&format!("/editor/{}", project.id));
    url.set_query(None);
    url.set_fragment(None);
    navigate(app, url);
}

fn navigate(app: &AppHandle, url: tauri::Url) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if let Err(error) = window.navigate(url) {
        logging::write("error", "menu", &format!("navigate failed: {error}"));
    }
}

fn adjust_zoom(app: &AppHandle, delta: i64) {
    let state = app.state::<DesktopState>();
    let current = state.zoom.load(Ordering::SeqCst) as i64;
    set_zoom(app, (current + delta).clamp(50, 200) as u64);
}

fn set_zoom(app: &AppHandle, percent: u64) {
    let state = app.state::<DesktopState>();
    state.zoom.store(percent, Ordering::SeqCst);

    if let Some(window) = app.get_webview_window("main") {
        if let Err(error) = window.set_zoom(percent as f64 / 100.0) {
            logging::write("error", "menu", &format!("zoom failed: {error}"));
        }
    }
    logging::write("info", "menu", &format!("zoom {percent}%"));
}

fn toggle_fullscreen(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let next = !window.is_fullscreen().unwrap_or(false);
    if let Err(error) = window.set_fullscreen(next) {
        logging::write("error", "menu", &format!("fullscreen failed: {error}"));
    }
}

fn open_logs() {
    let Some(dir) = logging::log_dir() else {
        return;
    };
    let _ = std::fs::create_dir_all(&dir);
    if let Err(error) = commands::open_folder(&dir) {
        logging::write("error", "menu", &format!("open log dir failed: {error}"));
    }
}

fn clear_site_data(app: &AppHandle) {
    let handle = app.clone();
    std::thread::spawn(move || {
        let confirmed = handle
            .dialog()
            .message("将清除桌面端的登录状态、Cookie 与缓存，然后回到工作台。")
            .title("清除网站数据")
            .buttons(tauri_plugin_dialog::MessageDialogButtons::OkCancelCustom(
                "清除".to_string(),
                "取消".to_string(),
            ))
            .blocking_show();

        if !confirmed {
            return;
        }

        if let Some(window) = handle.get_webview_window("main") {
            if let Err(error) = window.clear_all_browsing_data() {
                logging::write("error", "menu", &format!("clear data failed: {error}"));
            }
        }

        let url = handle.state::<DesktopState>().start_url.clone();
        navigate(&handle, url);
    });
}
