#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! Desktop shell for graph-craft-relate. Thin by design: plugin wiring,
//! single-instance file forwarding, and (Slice 5) the canvas-MCP bridge.
//! All database I/O goes through the `relate serve` sidecar; the webview
//! bundle is the same code as the web app.

use tauri::{Emitter, Manager};

mod bridge;

/// Two free loopback ports for the sidecar (`--http`, `--mcp`). The caller
/// spawns immediately; on the rare race it retries with fresh ports.
#[tauri::command]
fn free_local_ports() -> Result<(u16, u16), String> {
    let port = || {
        std::net::TcpListener::bind("127.0.0.1:0")
            .and_then(|l| l.local_addr())
            .map(|a| a.port())
    };
    Ok((port().map_err(|e| e.to_string())?, port().map_err(|e| e.to_string())?))
}

/// Kill one of our `relate serve` sidecars by PID. The store path is
/// verified against `/proc/<pid>/cmdline` on Linux so a compromised webview
/// cannot use this as an arbitrary process-kill primitive.
#[tauri::command]
fn kill_sidecar(pid: u32, store: String) -> Result<(), String> {
    if pid == 0 || store.trim().is_empty() {
        return Err("bad sidecar identity".to_string());
    }
    #[cfg(target_os = "linux")]
    {
        let raw = std::fs::read(format!("/proc/{pid}/cmdline")).map_err(|e| e.to_string())?;
        let cmd = String::from_utf8_lossy(&raw).replace('\0', " ");
        if !cmd.contains("relate") || !cmd.contains(&store) {
            return Err(format!("pid {pid} is not the sidecar for this store"));
        }
        let status = std::process::Command::new("kill")
            .args(["-9", &pid.to_string()])
            .status()
            .map_err(|e| e.to_string())?;
        if !status.success() {
            return Err(format!("could not kill pid {pid}"));
        }
        return Ok(());
    }
    #[cfg(target_os = "windows")]
    {
        let _ = &store;
        let status = std::process::Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/F"])
            .status()
            .map_err(|e| e.to_string())?;
        if !status.success() {
            return Err(format!("could not kill pid {pid}"));
        }
        return Ok(());
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        let _ = &store;
        let status = std::process::Command::new("kill")
            .args(["-9", &pid.to_string()])
            .status()
            .map_err(|e| e.to_string())?;
        if !status.success() {
            return Err(format!("could not kill pid {pid}"));
        }
        Ok(())
    }
}


/// Current Omarchy theme + accent, read from the user's Omarchy config.
/// Returns None on non-Omarchy systems so the UI can hide the option.
#[derive(serde::Serialize)]
struct OmarchyTheme {
    name: String,
    mode: String,
    colors: std::collections::BTreeMap<String, String>,
}

fn omarchy_output(args: &[&str]) -> Option<String> {
    for bin in ["omarchy", "/usr/bin/omarchy"] {
        if let Ok(out) = std::process::Command::new(bin).args(args).output() {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
                if !text.is_empty() {
                    return Some(text);
                }
            }
        }
    }
    None
}

#[tauri::command]
fn omarchy_theme() -> Result<Option<OmarchyTheme>, String> {
    if !cfg!(target_os = "linux") {
        return Ok(None);
    }
    let home = std::env::var("HOME").map_err(|_| "HOME is not set".to_string())?;
    let config = std::path::Path::new(&home).join(".config/omarchy");
    if !config.is_dir() {
        return Ok(None);
    }
    let Some(name) = omarchy_output(&["theme", "current"]) else {
        return Ok(None);
    };
    let dir = omarchy_output(&["theme", "dir", &name])
        .unwrap_or_else(|| config.join("themes").join(&name).to_string_lossy().into_owned());
    // Stock themes may keep colors only in the user's slugged overlay
    // (~/.config/omarchy/themes/tux-ninja/colors.toml), while `theme dir`
    // reports the stock display-name directory. Try both.
    let slug: String = name
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .trim_matches('-')
        .to_string();
    let candidates = [
        std::path::Path::new(&dir).join("colors.toml"),
        config.join("themes").join(&slug).join("colors.toml"),
        config.join("themes").join(&name).join("colors.toml"),
    ];
    let Some(colors_path) = candidates.into_iter().find(|p| p.is_file()) else {
        return Ok(None);
    };
    let text = std::fs::read_to_string(&colors_path)
        .map_err(|e| format!("read {}: {e}", colors_path.display()))?;
    let mut colors = std::collections::BTreeMap::new();
    let mut mode = "dark".to_string();
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let key = key.trim();
        let value = value.trim().trim_matches('"').trim_matches('\'').to_string();
        if key == "mode" {
            mode = value;
        } else if !key.is_empty() && !value.is_empty() {
            colors.insert(key.to_string(), value);
        }
    }
    Ok(Some(OmarchyTheme { name, mode, colors }))
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            // Slice 4 completes file intake; v0 focuses + forwards args.
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
                let _ = window.emit("single-instance-args", argv);
            }
        }))
        .invoke_handler(tauri::generate_handler![
            free_local_ports,
            kill_sidecar,
            bridge::mcp_poll,
            bridge::mcp_result,
            bridge::mcp_patch,
            bridge::mcp_info,
            bridge::mcp_set_agent_token,
            bridge::mcp_lock,
            omarchy_theme,
        ])
        .setup(|app| {
            let handle = bridge::start().map_err(Box::<dyn std::error::Error>::from)?;
            bridge::publish(app.handle(), &handle).map_err(Box::<dyn std::error::Error>::from)?;
            app.manage(handle);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running graph-craft-relate");
}

#[cfg(test)]
mod capability_tests {
    /// Shell scope soundness, mirroring tauri-plugin-shell semantics:
    /// - `args: true` passes argv through (correct for our own sidecar,
    ///   which takes several subcommand shapes no single template fits).
    /// - list scopes are positional templates: fixed entries are literal,
    ///   Var entries pull the passed arg at the same index. Any validator
    ///   in one must compile, or the plugin panics the app at startup.
    const CAPS: &str = include_str!("../capabilities/default.json");

    fn sidecar_entries(v: &serde_json::Value, out: &mut Vec<serde_json::Value>) {
        match v {
            serde_json::Value::Object(m) => {
                if m.get("sidecar") == Some(&serde_json::Value::Bool(true)) {
                    out.push(v.clone());
                }
                for x in m.values() {
                    sidecar_entries(x, out);
                }
            }
            serde_json::Value::Array(a) => {
                for x in a {
                    sidecar_entries(x, out);
                }
            }
            _ => {}
        }
    }

    fn validators(v: &serde_json::Value, out: &mut Vec<String>) {
        match v {
            serde_json::Value::Object(m) => {
                if let Some(s) = m.get("validator").and_then(|x| x.as_str()) {
                    out.push(s.to_string());
                }
                for x in m.values() {
                    validators(x, out);
                }
            }
            serde_json::Value::Array(a) => {
                for x in a {
                    validators(x, out);
                }
            }
            _ => {}
        }
    }

    #[test]
    fn shell_sidecar_scopes_are_sound() {
        let v: serde_json::Value = serde_json::from_str(CAPS).unwrap();
        let mut entries = Vec::new();
        sidecar_entries(&v, &mut entries);
        assert!(!entries.is_empty(), "expected sidecar scope entries");
        for e in &entries {
            assert_eq!(
                e.get("cmd").and_then(|c| c.as_str()),
                Some("binaries/relate"),
                "sidecar scope must pin our binary: {e}"
            );
            match e.get("args") {
                // open argv: only valid because this spawns our own pinned
                // binary directly (no shell), never user-chosen programs.
                Some(serde_json::Value::Bool(true)) => {}
                _ => {
                    let mut vals = Vec::new();
                    validators(e, &mut vals);
                    assert!(!vals.is_empty(), "list scope without validators: {e:?}");
                    for val in &vals {
                        // the plugin anchors each validator as ^...$ first
                        regex::Regex::new(&format!("^{val}$"))
                            .unwrap_or_else(|e| panic!("invalid validator {val:?}: {e}"));
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod omarchy_tests {
    #[test]
    fn reads_current_theme_when_available() {
        let home = std::env::var("HOME").unwrap_or_default();
        if !std::path::Path::new(&home).join(".config/omarchy").is_dir() {
            return;
        }
        let theme = super::omarchy_theme().expect("read Omarchy theme");
        let theme = theme.expect("expected an Omarchy theme");
        assert!(!theme.name.is_empty());
        assert!(theme.mode == "dark" || theme.mode == "light");
        assert!(theme.colors.contains_key("accent") || theme.colors.contains_key("background"));
    }
}
