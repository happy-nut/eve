use std::sync::Mutex;
#[cfg(target_os = "macos")]
use tauri::Emitter;
use tauri::{Manager, WindowEvent};

pub mod cli;
pub mod core;
mod files;
mod mac;
pub mod mcp;
mod mcp_setup;
mod mem;
mod net;
mod update;
mod window;

#[derive(Default)]
struct Pending(Mutex<Vec<String>>);

#[tauri::command]
fn take_pending_files(pending: tauri::State<Pending>) -> Vec<String> {
    std::mem::take(&mut *pending.0.lock().unwrap())
}

#[derive(Default)]
struct PendingLink(Mutex<Option<String>>);

#[tauri::command]
fn take_pending_link(pending: tauri::State<PendingLink>) -> Option<String> {
    pending.0.lock().unwrap().take()
}

fn hide_instead_of_close(window: &tauri::Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event {
        api.prevent_close();
        let _ = window::hide_app(window.app_handle().clone());
    }
}

#[cfg(target_os = "macos")]
fn on_run(app: &tauri::AppHandle, event: tauri::RunEvent) {
    if let tauri::RunEvent::Opened { urls } = event {
        let paths: Vec<String> = urls
            .iter()
            .filter(|u| u.scheme() == "file")
            .filter_map(|u| u.to_file_path().ok())
            .map(|p| p.to_string_lossy().into_owned())
            .collect();
        if !paths.is_empty() {
            app.state::<Pending>().0.lock().unwrap().extend(paths.clone());
            let _ = app.emit("open-files", paths);
        }
        let inbox = open_inbox_if_asked(app, &urls);
        if let Some(link) = urls.iter().rev().find(|u| u.scheme() == "eve" && u.host_str() != Some("inbox")) {
            *app.state::<PendingLink>().0.lock().unwrap() = Some(link.to_string());
            let _ = app.emit("open-link", link.to_string());
        }
        if !(inbox && urls.len() == 1) {
            let _ = window::summon_window(app.clone());
        }
    }
}
#[cfg(not(target_os = "macos"))]
fn on_run(_: &tauri::AppHandle, _: tauri::RunEvent) {}

#[cfg(target_os = "macos")]
fn open_inbox_if_asked(app: &tauri::AppHandle, urls: &[tauri::Url]) -> bool {
    let inbox = urls.iter().any(|u| u.scheme() == "eve" && u.host_str() == Some("inbox"));
    if inbox {
        let _ = app.emit("inbox", ());
    }
    inbox
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .plugin(tauri_plugin_notification::init());
    #[cfg(target_os = "macos")]
    let builder = builder.on_web_content_process_terminate(window::page_ended);
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(Pending::default())
        .manage(PendingLink::default())
        .manage(mem::Marks::default())
        .setup(|app| {
            #[cfg(target_os = "macos")]
            window::hide_dock_as_saved(app.handle());
            mac::keep_page_awake(app.handle());
            mac::menu_without_close(app.handle())?;
            mac::alt_enter_to_page(app.handle());
            mem::watch(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            files::list_notes,
            files::write_note,
            files::take_inbox,
            files::answer_inbox,
            files::import_asset,
            files::save_asset,
            mac::pdf_thumb,
            mac::ql_preview,
            files::list_assets,
            files::read_asset,
            files::write_asset,
            net::github_post,
            net::share_start,
            net::share_stop,
            net::lan_get,
            net::open_url,
            net::youtube_port,
            mac::open_asset,
            net::fetch_url,
            files::read_file,
            files::write_file,
            mac::save_pdf,
            mac::save_image,
            files::list_folder,
            take_pending_files,
            take_pending_link,
            files::notes_path,
            window::toggle_window,
            window::is_front,
            window::show_window,
            window::summon_window,
            window::reveal_window,
            mac::set_ground,
            window::hide_app,
            window::set_dock_hidden,
            mac::is_default_for_markdown,
            mac::set_default_for_markdown,
            mcp_setup::mcp_clients,
            mcp_setup::mcp_connect,
            update::install_update,
            update::update_with_brew,
            mem::mem_mark
        ])
        .on_window_event(hide_instead_of_close)
        .build(tauri::generate_context!())
        .expect("error while building eve")
        .run(on_run);
}

#[cfg(test)]
mod tests {
    #[test]
    fn run_with_deadline_kills_a_hung_child() {
        let start = std::time::Instant::now();
        let err = super::mac::run_with_deadline(
            std::process::Command::new("/usr/bin/yes"),
            std::time::Duration::from_millis(300),
        )
        .unwrap_err();
        assert_eq!(err, "timed out");
        assert!(start.elapsed() < std::time::Duration::from_secs(5));
    }

    #[test]
    fn serve_once_answers_the_right_path_once() {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let me = super::net::SHARE.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
        let path = "0123456789abcdef0123456789abcdef";
        let server = std::thread::spawn(move || super::net::serve_once(listener, path, "SEALED", me, std::time::Duration::from_secs(10)));
        let get = |p: &str| {
            let mut c = std::net::TcpStream::connect(addr)?;
            c.write_all(format!("GET /{p} HTTP/1.1\r\nHost: x\r\n\r\n").as_bytes())?;
            let mut out = String::new();
            c.read_to_string(&mut out)?;
            Ok::<_, std::io::Error>(out)
        };
        assert!(get("ffffffffffffffffffffffffffffffff").unwrap().starts_with("HTTP/1.1 404"));
        let ok = get(path).unwrap();
        assert!(ok.starts_with("HTTP/1.1 200") && ok.ends_with("SEALED"), "{ok}");
        assert!(server.join().unwrap());
        assert!(get(path).is_err());
    }

    #[test]
    fn run_with_deadline_returns_output_of_a_quick_child() {
        let mut cmd = std::process::Command::new("/bin/echo");
        cmd.arg("hi");
        let out = super::mac::run_with_deadline(cmd, std::time::Duration::from_secs(5)).unwrap();
        assert_eq!(String::from_utf8_lossy(&out.stdout).trim(), "hi");
    }
}
