mod commands;
mod gate;
mod logging;
mod menu;
mod opening;
mod recents;
mod update;

use std::sync::atomic::AtomicU64;
use std::sync::Mutex;

use gate::StartupGate;
use recents::RecentsState;
use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder};
use update::UpdateState;

const DEFAULT_START_URL: &str = "https://snap3d.top/workspace";

pub struct DesktopState {
    pub start_url: Url,
    pub workspace_url: Url,
    pub zoom: AtomicU64,
    /** 网页上报的构建标识（Vercel commit 短哈希或 dev），用于「关于」面板定位问题。 */
    pub web_build: Mutex<String>,
}

pub fn allowed_navigation(url: &Url) -> bool {
    match url.scheme() {
        "http" | "https" => {}
        "about" => return true,
        "tauri" => return url.host_str() == Some("localhost"),
        _ => return false,
    }

    match url.host_str() {
        Some("snap3d.top") | Some("localhost") | Some("127.0.0.1") => true,
        Some(host) => host.ends_with(".snap3d.top"),
        None => false,
    }
}

fn workspace_url(start: &Url) -> Result<Url, String> {
    let mut url = start.clone();
    url.set_path("/workspace");
    url.set_query(None);
    url.set_fragment(None);
    Url::parse(url.as_str()).map_err(|error| format!("工作台地址无效：{error}"))
}

fn bridge_script() -> String {
    format!(
        r#"(function () {{
  try {{ document.documentElement.dataset.shell = "desktop"; }} catch (error) {{}}
  if (window.__SNAP3D_DESKTOP__) return;

  function resolveInvoke() {{
    return (window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke)
      || (window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke)
      || null;
  }}

  function call(command, payload) {{
    var invoke = resolveInvoke();
    if (!invoke) return Promise.reject(new Error("desktop bridge unavailable"));
    return invoke(command, payload);
  }}

  function report(level, message) {{
    call("log_web_event", {{ level: level, message: String(message).slice(0, 4000) }}).catch(function () {{}});
  }}

  function markReady() {{
    call("desktop_page_ready").catch(function () {{}});
  }}
  if (document.readyState === "loading") {{
    document.addEventListener("DOMContentLoaded", markReady, {{ once: true }});
  }} else {{
    markReady();
  }}

  window.addEventListener("error", function (event) {{
    report("error", (event.message || "error") + " @ " + (event.filename || "") + ":" + (event.lineno || 0));
  }});
  window.addEventListener("unhandledrejection", function (event) {{
    var reason = event.reason;
    report("error", "unhandledrejection: " + ((reason && (reason.stack || reason.message)) || reason));
  }});

  window.__SNAP3D_DESKTOP__ = {{
    version: "{version}",
    platform: "{platform}",
    ready: function () {{
      return call("desktop_page_ready").catch(function () {{}});
    }},
    saveFile: function (input) {{
      return call("save_export_file", {{
        fileName: input.name,
        dataBase64: input.dataBase64
      }});
    }},
    readSceneFile: function () {{
      return call("read_scene_file");
    }},
    takePendingScene: function () {{
      return call("take_pending_scene");
    }},
    recordRecentProject: function (input) {{
      return call("record_recent_project", {{
        id: input.id,
        name: input.name
      }});
    }},
    revealInFolder: function (path) {{
      return call("reveal_in_folder", {{ path: path }});
    }},
    copyText: function (text) {{
      return call("copy_text", {{ text: text }});
    }},
    setWebBuild: function (build) {{
      return call("set_web_build", {{ build: build }});
    }},
    onMenu: function (handler) {{
      var listen = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
      if (!listen) return function () {{}};
      var pending = listen("desktop-menu", function (event) {{
        try {{ handler(String(event.payload || "")); }} catch (error) {{ report("error", error); }}
      }});
      return function () {{
        pending.then(function (unlisten) {{ unlisten(); }}).catch(function () {{}});
      }};
    }},
    onOpenFile: function (handler) {{
      var listen = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
      if (!listen) return function () {{}};
      var pending = listen("desktop-open-file", function () {{
        try {{ handler(); }} catch (error) {{ report("error", error); }}
      }});
      return function () {{
        pending.then(function (unlisten) {{ unlisten(); }}).catch(function () {{}});
      }};
    }}
  }};

  var dragListen = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
  if (dragListen) {{
    dragListen("tauri://drag-drop", function (event) {{
      var paths = (event && event.payload && event.payload.paths) || [];
      var scenes = paths.filter(function (path) {{
        return /\.snap3d(\.json)?$/i.test(String(path));
      }});
      if (scenes.length) {{
        call("queue_dropped_scene", {{ paths: scenes }}).catch(function (error) {{
          report("warn", error);
        }});
      }}
    }}).catch(function () {{}});
  }}
}})();"#,
        version = env!("CARGO_PKG_VERSION"),
        platform = std::env::consts::OS,
    )
}

pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            opening::handle_launch_args(app, &args, true);
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(StartupGate::default())
        .on_menu_event(menu::handle_event)
        .setup(move |app| {
            let handle = app.handle().clone();
            logging::init(&handle);
            app.manage(RecentsState::load_from_disk(&handle));
            app.manage(UpdateState::load_from_disk(&handle));
            app.manage(opening::SceneOpenState::default());
            menu::build(&handle)?;

            let start = std::env::var("S3D_DESKTOP_START_URL")
                .unwrap_or_else(|_| DEFAULT_START_URL.to_string());
            let url = start
                .parse::<Url>()
                .map_err(|error| format!("启动地址无效：{error}"))?;
            let workspace = workspace_url(&url)?;

            app.manage(DesktopState {
                start_url: url.clone(),
                workspace_url: workspace,
                zoom: AtomicU64::new(100),
                web_build: Mutex::new(String::new()),
            });

            let navigation_handle = app.handle().clone();
            let new_window_handle = app.handle().clone();
            let script = bridge_script();

            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url.clone()))
                .title("Snap3D")
                .inner_size(1440.0, 900.0)
                .min_inner_size(1100.0, 720.0)
                .center()
                .initialization_script(&script)
                .on_navigation(move |target| {
                    if allowed_navigation(target) {
                        logging::write("info", "navigation", target.as_str());
                        navigation_handle
                            .state::<StartupGate>()
                            .arm(&navigation_handle, target);
                        true
                    } else {
                        logging::write("warn", "navigation", &format!("blocked {}", target));
                        false
                    }
                })
                // 分享预览等 target="_blank" 链接：复用独立的 preview 窗口，
                // 不占主窗口，也不触发主窗口的离线看门狗。
                .on_new_window(move |url, features| {
                    if !allowed_navigation(&url) {
                        logging::write("warn", "navigation", &format!("blocked new window {url}"));
                        return tauri::webview::NewWindowResponse::Deny;
                    }

                    if let Some(window) = new_window_handle.get_webview_window("preview") {
                        logging::write("info", "navigation", &format!("preview window {url}"));
                        let _ = window.navigate(url);
                        let _ = window.unminimize();
                        let _ = window.show();
                        let _ = window.set_focus();
                        return tauri::webview::NewWindowResponse::Deny;
                    }

                    logging::write("info", "navigation", &format!("open preview window {url}"));
                    match WebviewWindowBuilder::new(
                        &new_window_handle,
                        "preview",
                        WebviewUrl::External(url),
                    )
                    .title("Snap3D")
                    .inner_size(1200.0, 800.0)
                    .min_inner_size(900.0, 600.0)
                    .window_features(features)
                    .on_navigation(|target| allowed_navigation(target))
                    .build()
                    {
                        Ok(window) => tauri::webview::NewWindowResponse::Create { window },
                        Err(error) => {
                            logging::write(
                                "error",
                                "navigation",
                                &format!("open preview window failed: {error}"),
                            );
                            tauri::webview::NewWindowResponse::Deny
                        }
                    }
                })
                .build()?;

            let args: Vec<String> = std::env::args().collect();
            opening::handle_launch_args(app.handle(), &args, false);
            update::spawn_auto_check(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::save_export_file,
            commands::read_scene_file,
            commands::take_pending_scene,
            commands::queue_dropped_scene,
            commands::record_recent_project,
            commands::reveal_in_folder,
            commands::copy_text,
            commands::set_web_build,
            commands::log_web_event,
            commands::desktop_page_ready,
            commands::retry_remote,
            commands::open_logs
        ]);

    let app = builder
        .build(tauri::generate_context!())
        .expect("failed to build Snap3D desktop");

    app.run(|handle, event| {
        // Opened 只在 macOS/iOS/Android 存在；Windows 的文件关联走单实例转发 argv。
        #[cfg(target_os = "macos")]
        {
            if let tauri::RunEvent::Opened { urls } = event {
                for url in urls {
                    let Ok(path) = url.to_file_path() else {
                        continue;
                    };
                    if !opening::is_scene_file(&path) {
                        continue;
                    }
                    if let Err(error) = opening::queue(handle, &path, true) {
                        logging::write(
                            "warn",
                            "open",
                            &format!("open {} failed: {error}", path.display()),
                        );
                    }
                }
            }
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = (handle, event);
        }
    });
}
