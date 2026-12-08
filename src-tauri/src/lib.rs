#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(mobile)]
    let builder = builder
        .plugin(tauri_plugin_iap::init())
        .plugin(tauri_plugin_opener::init());
    builder
        .run(tauri::generate_context!())
        .expect("error while running Deez Currency Calculator");
}
