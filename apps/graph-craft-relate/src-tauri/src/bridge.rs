//! Canvas-MCP loopback bridge (Slice 5). A std-only HTTP/1.0 server on a
//! random loopback port plus Tauri commands for the webview poller.
//!
//! Flow: the `canvas-mcp` stdio server POSTs commands here; the frontend
//! poller dequeues them via `mcp_poll`, executes through
//! `window.__graphCraftCommands`, and posts results back. `GET /patch`
//! serves the latest canvas snapshot for the dirty-board protocol.
//!
//! Auth: per-run token in `Authorization: Bearer`, written with the port
//! to `<app-data>/canvas-mcp.json` for the server to discover.

use std::collections::{HashMap, VecDeque};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BridgeCmd {
    pub id: String,
    pub cmd: String,
    #[serde(default)]
    pub args: serde_json::Value,
    #[serde(default)]
    pub base_rev: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BridgeResult {
    pub ok: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub result: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Default)]
struct Inner {
    queue: VecDeque<BridgeCmd>,
    /// Results carry an insertion time so late answers (after the MCP server
    /// timed out) cannot grow the map forever.
    results: HashMap<String, (Instant, BridgeResult)>,
    patch: serde_json::Value,
    token: String,
}

#[derive(Debug, Clone)]
pub struct Bridge {
    inner: Arc<Mutex<Inner>>,
    port: u16,
}

impl Bridge {
    fn new(port: u16) -> Self {
        // Bootstrapping token: time + pid entropy is plenty until the
        // logged-in app publishes the session's agent token over it.
        let token = format!(
            "boot-{:x}-{:x}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0),
            std::process::id(),
        );
        let mut inner = Inner::default();
        inner.token = token;
        Self { inner: Arc::new(Mutex::new(inner)), port }
    }

    pub fn port(&self) -> u16 {
        self.port
    }

    fn token(&self) -> String {
        self.inner.lock().unwrap().token.clone()
    }

    /// Publish the session's agent token (login/boot). Rotating the token
    /// also drops queued work: commands enqueued under an old session must
    /// never execute after a login/logout transition.
    fn set_token(&self, token: String) {
        let mut inner = self.inner.lock().unwrap();
        inner.token = token;
        inner.queue.clear();
        inner.results.clear();
    }

    /// Disable agent access entirely (logout): no published credential.
    fn lock(&self) {
        let dead = format!(
            "locked-{:x}-{:x}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0),
            std::process::id(),
        );
        self.set_token(dead);
        self.inner.lock().unwrap().patch = serde_json::Value::Null;
    }

    fn authed(&self, headers: &HashMap<String, String>) -> bool {
        let want = format!("Bearer {}", self.token());
        headers.get("authorization").map(|v| v.trim() == want).unwrap_or(false)
    }
}

/// Parsed minimal HTTP request (request line + headers + exact body).
struct Request {
    method: String,
    path: String,
    query: String,
    headers: HashMap<String, String>,
    body: Vec<u8>,
}

fn read_request<R: Read>(reader: &mut BufReader<R>) -> Result<Request, String> {
    let mut line = String::new();
    reader.read_line(&mut line).map_err(|e| e.to_string())?;
    let mut parts = line.split_whitespace();
    let method = parts.next().unwrap_or("").to_string();
    let target = parts.next().unwrap_or("").to_string();
    if method.is_empty() || target.is_empty() {
        return Err("bad request line".to_string());
    }
    let (path, query) = match target.find('?') {
        Some(i) => (target[..i].to_string(), target[i + 1..].to_string()),
        None => (target, String::new()),
    };
    let mut headers = HashMap::new();
    loop {
        let mut h = String::new();
        reader.read_line(&mut h).map_err(|e| e.to_string())?;
        let h = h.trim();
        if h.is_empty() {
            break;
        }
        if let Some((k, v)) = h.split_once(':') {
            headers.insert(k.trim().to_lowercase(), v.trim().to_string());
        }
    }
    let len: usize = headers.get("content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
    let len = len.min(4 * 1024 * 1024);
    let mut body = vec![0u8; len];
    if len > 0 {
        reader.read_exact(&mut body).map_err(|e| e.to_string())?;
    }
    Ok(Request { method, path, query, headers, body })
}

fn respond(stream: &mut impl Write, status: u16, body: &str) {
    let reason = match status {
        200 => "OK",
        400 => "Bad Request",
        401 => "Unauthorized",
        404 => "Not Found",
        _ => "Error",
    };
    let _ = write!(
        stream,
        "HTTP/1.0 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
}

/// Route one request. Pure over (&Bridge, Request) for unit tests.
fn route(bridge: &Bridge, req: &Request) -> (u16, String) {
    if !bridge.authed(&req.headers) {
        return (401, r#"{"ok":false,"error":"unauthorized"}"#.to_string());
    }
    match (req.method.as_str(), req.path.as_str()) {
        ("POST", "/cmd") => {
            let parsed: Result<BridgeCmd, _> = serde_json::from_slice(&req.body);
            let cmd = match parsed {
                Ok(c) if !c.id.is_empty() && !c.cmd.is_empty() => c,
                _ => return (400, r#"{"ok":false,"error":"bad command envelope"}"#.to_string()),
            };
            let mut inner = bridge.inner.lock().unwrap();
            // Sweep results the MCP server stopped waiting for (TTL 60s).
            inner.results.retain(|_, (at, _)| at.elapsed() < Duration::from_secs(60));
            inner.queue.push_back(cmd);
            (200, r#"{"accepted":true}"#.to_string())
        }
        ("GET", "/result") => {
            let id = req.query.split('&').find_map(|p| p.strip_prefix("id=")).unwrap_or("");
            if id.is_empty() {
                return (400, r#"{"ok":false,"error":"missing id"}"#.to_string());
            }
            let deadline = Instant::now() + Duration::from_secs(10);
            loop {
                if let Some((_, r)) = bridge.inner.lock().unwrap().results.remove(id) {
                    return (200, serde_json::to_string(&r).unwrap());
                }
                if Instant::now() > deadline {
                    return (200, r#"{"ok":false,"error":"timeout"}"#.to_string());
                }
                std::thread::sleep(Duration::from_millis(50));
            }
        }
        ("GET", "/patch") => {
            let patch = bridge.inner.lock().unwrap().patch.clone();
            (200, serde_json::to_string(&patch).unwrap_or_else(|_| "null".to_string()))
        }
        _ => (404, r#"{"ok":false,"error":"not found"}"#.to_string()),
    }
}

fn serve_conn(bridge: Bridge, stream: std::net::TcpStream) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(15)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(15)));
    let mut reader = BufReader::new(stream.try_clone().unwrap());
    let mut stream = stream;
    match read_request(&mut reader) {
        Ok(req) => {
            let (status, body) = route(&bridge, &req);
            respond(&mut stream, status, &body);
        }
        Err(e) => respond(&mut stream, 400, &format!(r#"{{"ok":false,"error":{e:?}}}"#)),
    }
}

/// Start the bridge listener; returns the handle for Tauri state.
pub fn start() -> Result<Bridge, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let bridge = Bridge::new(port);
    let accept = bridge.clone();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            if let Ok(stream) = stream {
                let bridge = accept.clone();
                std::thread::spawn(move || serve_conn(bridge, stream));
            }
        }
    });
    Ok(bridge)
}

/// Publish `{port, token, pid}` where the stdio server looks for it.
pub fn publish(app: &AppHandle, bridge: &Bridge) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    write_doc(&dir, bridge.port(), &bridge.token())
}

fn write_doc(dir: &std::path::Path, port: u16, token: &str) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let doc = serde_json::json!({
        "port": port,
        "token": token,
        "pid": std::process::id(),
        "version": 1,
    });
    let path = dir.join("canvas-mcp.json");
    let raw = serde_json::to_string(&doc).unwrap();
    #[cfg(unix)]
    {
        // The token is a credential: owner-only, never world-readable.
        use std::os::unix::fs::OpenOptionsExt;
        let mut f = std::fs::OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .mode(0o600)
            .open(&path)
            .map_err(|e| e.to_string())?;
        f.write_all(raw.as_bytes()).map_err(|e| e.to_string())?;
    }
    #[cfg(not(unix))]
    {
        std::fs::write(&path, raw).map_err(|e| e.to_string())?;
    }
    #[cfg(unix)]
    {
        // create(true) keeps an existing file's mode; enforce owner-only.
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

#[tauri::command]
pub fn mcp_poll(bridge: tauri::State<'_, Bridge>) -> Vec<BridgeCmd> {
    bridge.inner.lock().unwrap().queue.drain(..).collect()
}

#[tauri::command]
pub fn mcp_result(bridge: tauri::State<'_, Bridge>, id: String, result: BridgeResult) {
    bridge.inner.lock().unwrap().results.insert(id, (Instant::now(), result));
}

#[tauri::command]
pub fn mcp_patch(bridge: tauri::State<'_, Bridge>, patch: serde_json::Value) {
    bridge.inner.lock().unwrap().patch = patch;
}

#[tauri::command]
pub fn mcp_info(bridge: tauri::State<'_, Bridge>) -> serde_json::Value {
    serde_json::json!({ "port": bridge.port(), "token": bridge.token() })
}

/// Rotate the bridge token to the session's agent token (or to a dead
/// value on logout) and republish the discovery file.
#[tauri::command]
pub fn mcp_set_agent_token(
    app: AppHandle,
    bridge: tauri::State<'_, Bridge>,
    token: String,
) -> Result<(), String> {
    if token.trim().is_empty() || token.len() > 256 {
        return Err("bad token".to_string());
    }
    bridge.set_token(token);
    publish(&app, &bridge)
}

/// Logout: disable agent access immediately and stop advertising the bridge.
/// The in-memory token becomes unguessable and is never written to disk.
#[tauri::command]
pub fn mcp_lock(app: AppHandle, bridge: tauri::State<'_, Bridge>) -> Result<(), String> {
    bridge.lock();
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let _ = std::fs::remove_file(dir.join("canvas-mcp.json"));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn authed(bridge: &Bridge) -> HashMap<String, String> {
        HashMap::from([("authorization".to_string(), format!("Bearer {}", bridge.token()))])
    }

    fn req(method: &str, path: &str, bridge: &Bridge, body: &[u8]) -> Request {
        Request {
            method: method.to_string(),
            path: path.to_string(),
            query: String::new(),
            headers: authed(bridge),
            body: body.to_vec(),
        }
    }

    #[test]
    fn rejects_missing_auth() {
        let b = Bridge::new(1);
        let r = Request {
            method: "GET".to_string(),
            path: "/patch".to_string(),
            query: String::new(),
            headers: HashMap::new(),
            body: vec![],
        };
        assert_eq!(route(&b, &r).0, 401);
    }

    #[test]
    fn cmd_rejects_bad_envelope() {
        let b = Bridge::new(1);
        let r = req("POST", "/cmd", &b, br#"{"nope":1}"#);
        assert_eq!(route(&b, &r).0, 400);
    }

    #[test]
    fn cmd_queues_and_result_roundtrips() {
        let b = Bridge::new(1);
        let r = req("POST", "/cmd", &b, br#"{"id":"a1","cmd":"fit","args":{"x":1}}"#);
        assert_eq!(route(&b, &r).0, 200);
        assert_eq!(b.inner.lock().unwrap().queue.len(), 1);
        b.inner.lock().unwrap().results.insert(
            "a1".to_string(),
            (Instant::now(), BridgeResult { ok: true, result: Some(serde_json::json!({"k": 1})), error: None }),
        );
        let mut g = req("GET", "/result", &b, b"");
        g.query = "id=a1".to_string();
        let (status, body) = route(&b, &g);
        assert_eq!(status, 200);
        assert!(body.contains(r#""ok":true"#), "{body}");
    }

    #[test]
    fn patch_echoes_last_heartbeat() {
        let b = Bridge::new(1);
        b.inner.lock().unwrap().patch = serde_json::json!({"dirty": 2});
        let r = req("GET", "/patch", &b, b"");
        assert_eq!(route(&b, &r).1, r#"{"dirty":2}"#);
    }

    #[test]
    fn unknown_route_404s() {
        let b = Bridge::new(1);
        let r = req("GET", "/nope", &b, b"");
        assert_eq!(route(&b, &r).0, 404);
    }

    #[test]
    fn token_rotation_kills_old_credential() {
        let b = Bridge::new(1);
        let before = authed(&b);
        b.set_token("gc_newvalue".to_string());
        let stale = Request {
            method: "GET".to_string(),
            path: "/patch".to_string(),
            query: String::new(),
            headers: before,
            body: vec![],
        };
        assert_eq!(route(&b, &stale).0, 401);
        let fresh = req("GET", "/patch", &b, b"");
        assert_eq!(route(&b, &fresh).0, 200);
    }

    #[test]
    fn write_doc_roundtrips() {
        let dir = std::env::temp_dir().join(format!("gc-bridge-test-{}", std::process::id()));
        write_doc(&dir, 4321, "tok").unwrap();
        let raw = std::fs::read_to_string(dir.join("canvas-mcp.json")).unwrap();
        let j: serde_json::Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(j["port"], 4321);
        assert_eq!(j["token"], "tok");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
