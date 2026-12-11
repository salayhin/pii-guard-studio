//! PII Guard Studio desktop shell.
//!
//! The detection engine runs in the web view (TypeScript). This side provides:
//! - the bundled Model, which returns spans for the engine (ADR 0005),
//! - an encrypted store (AES-256-GCM, key in the OS keychain),
//! - the tray / menu-bar icon,
//! - the current user name for the audit log.
//! No network access is granted to the app (see capabilities/default.json and the CSP).

pub mod ner;
mod tinysegmenter;
mod store;

use std::sync::OnceLock;

use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    path::BaseDirectory,
    AppHandle, Emitter, Manager,
};

#[tauri::command]
fn store_load(app: AppHandle) -> Result<Option<String>, String> {
    store::load(&app).map_err(|e| e.to_string())
}

#[tauri::command]
fn store_save(app: AppHandle, data: String, encrypt: bool) -> Result<(), String> {
    store::save(&app, &data, encrypt).map_err(|e| e.to_string())
}

#[tauri::command]
fn store_wipe(app: AppHandle) -> Result<(), String> {
    store::wipe(&app).map_err(|e| e.to_string())
}

/// Runs the Model on `text`. Loads it once, on first use. Async and off the main thread, so the window never freezes.
#[tauri::command]
async fn ner_find(app: AppHandle, text: String) -> Result<Vec<ner::ModelSpan>, String> {
    static NER: OnceLock<Result<ner::Ner, String>> = OnceLock::new();
    tauri::async_runtime::spawn_blocking(move || {
        let ner = NER
            .get_or_init(|| ner::Ner::load(&app.path().resolve("model", BaseDirectory::Resource).map_err(|e| e.to_string())?))
            .as_ref()
            .map_err(Clone::clone)?;
        ner.find(&text)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The OS and processor, for Settings → About.
#[tauri::command]
fn platform() -> String {
    format!("{} {}", std::env::consts::OS, std::env::consts::ARCH)
}

#[tauri::command]
fn current_user() -> String {
    std::env::var("USER")
        .or_else(|_| std::env::var("USERNAME"))
        .unwrap_or_else(|_| "local user".into())
}

#[tauri::command]
fn set_tray_visible(app: AppHandle, visible: bool) -> Result<(), String> {
    if let Some(tray) = app.tray_by_id("main") {
        tray.set_visible(visible).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            let show = MenuItem::with_id(app, "show", "Open PII Guard Studio", true, None::<&str>)?;
            let mask = MenuItem::with_id(app, "mask", "Mask clipboard", true, Some("CmdOrCtrl+Shift+M"))?;
            let quit = MenuItem::with_id(app, "quit", "Quit PII Guard Studio", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &mask, &quit])?;
            let mut tray = TrayIconBuilder::with_id("main")
                .tooltip("PII Guard Studio")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main(app),
                    "mask" => {
                        let _ = app.emit("tray-mask-clipboard", ());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            store_load,
            store_save,
            store_wipe,
            ner_find,
            current_user,
            platform,
            set_tray_visible
        ])
        .run(tauri::generate_context!())
        .expect("error while running PII Guard Studio");
}
