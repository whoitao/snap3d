use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Duration;

use tauri::{AppHandle, Manager, Url};

use crate::logging;

const LOAD_TIMEOUT: Duration = Duration::from_secs(15);
const OFFLINE_PAGE: &str = "tauri://localhost/index.html";

/// 远程页面启动看门狗：页面脚本调用 desktop_page_ready 才取消计时，
/// 断网或白屏超时后切到本地错误页，错误页可调用 retry_remote 重试。
#[derive(Default)]
pub struct StartupGate {
    generation: AtomicU64,
    ready: AtomicBool,
}

impl StartupGate {
    pub fn arm(&self, app: &AppHandle, url: &Url) {
        let generation = self.generation.fetch_add(1, Ordering::SeqCst) + 1;
        self.ready.store(false, Ordering::SeqCst);

        if !matches!(url.scheme(), "http" | "https") {
            return;
        }

        let app = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(LOAD_TIMEOUT);
            let gate = app.state::<StartupGate>();
            if gate.generation.load(Ordering::SeqCst) != generation {
                return;
            }
            if gate.ready.load(Ordering::SeqCst) {
                return;
            }

            logging::write(
                "warn",
                "startup",
                &format!(
                    "no page ready within {}s, showing offline page",
                    LOAD_TIMEOUT.as_secs()
                ),
            );
            show_offline(&app);
        });
    }

    pub fn mark_ready(&self) {
        self.ready.store(true, Ordering::SeqCst);
    }
}

pub fn show_offline(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let Some(url) = offline_url(app) else {
        return;
    };
    logging::write("warn", "startup", &format!("open offline page {url}"));
    if let Err(error) = window.navigate(url) {
        logging::write(
            "error",
            "startup",
            &format!("open offline page failed: {error}"),
        );
    }
}

/** 开发态 tauri dev 由 CLI 注入 devUrl 托管 frontendDist，资源不会打进二进制。 */
fn offline_url(app: &AppHandle) -> Option<Url> {
    if let Some(mut url) = app.config().build.dev_url.clone() {
        url.set_path("/index.html");
        url.set_query(None);
        url.set_fragment(None);
        return Some(url);
    }
    OFFLINE_PAGE.parse().ok()
}
