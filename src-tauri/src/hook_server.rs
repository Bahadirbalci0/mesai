//! axum HTTP hook receiver. Binds to 127.0.0.1 only. Answers immediately and hands the
//! payload to a worker so Claude Code is never kept waiting.

use crate::hooks_installer::{PORT_RANGE, TOKEN_HEADER};
use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, State};
use axum::http::{HeaderMap, StatusCode};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::{Value, json};
use std::net::TcpListener;
use std::sync::Arc;
use tokio::sync::mpsc::UnboundedSender;

pub const BODY_LIMIT: usize = 256 * 1024;

#[derive(Clone)]
pub struct ServerState {
    pub token: Arc<String>,
    pub tx: UnboundedSender<(i64, Value)>,
}

/// Bind the first free port in the range on 127.0.0.1 (never 0.0.0.0).
pub fn bind_first_free(preferred: Option<u16>) -> Option<(TcpListener, u16)> {
    let ports = preferred.into_iter().chain(PORT_RANGE);
    for port in ports {
        if let Ok(l) = TcpListener::bind(("127.0.0.1", port)) {
            return Some((l, port));
        }
    }
    None
}

pub fn router(state: ServerState) -> Router {
    Router::new()
        .route("/hook", post(hook))
        .route("/health", get(health))
        .layer(DefaultBodyLimit::max(BODY_LIMIT))
        .with_state(state)
}

async fn health() -> Json<Value> {
    Json(json!({ "ok": true, "app": "ajan-ofisi" }))
}

async fn hook(State(st): State<ServerState>, headers: HeaderMap, body: Bytes) -> StatusCode {
    let ok = headers
        .get(TOKEN_HEADER)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v == st.token.as_str());
    if !ok {
        return StatusCode::UNAUTHORIZED;
    }
    if let Ok(v) = serde_json::from_slice::<Value>(&body) {
        let _ = st.tx.send((chrono::Utc::now().timestamp_millis(), v));
    }
    // empty 200 = no decision; Claude Code continues normally
    StatusCode::OK
}

pub async fn serve(listener: TcpListener, state: ServerState) -> std::io::Result<()> {
    listener.set_nonblocking(true)?;
    let l = tokio::net::TcpListener::from_std(listener)?;
    axum::serve(l, router(state)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::Body;
    use axum::http::Request;
    use tower::ServiceExt;

    fn st() -> (
        ServerState,
        tokio::sync::mpsc::UnboundedReceiver<(i64, Value)>,
    ) {
        let (tx, rx) = tokio::sync::mpsc::unbounded_channel();
        (
            ServerState {
                token: Arc::new("secret".into()),
                tx,
            },
            rx,
        )
    }

    fn req(token: Option<&str>, body: impl Into<Body>) -> Request<Body> {
        let mut b = Request::post("/hook").header("content-type", "application/json");
        if let Some(t) = token {
            b = b.header(TOKEN_HEADER, t);
        }
        b.body(body.into()).unwrap()
    }

    #[tokio::test]
    async fn rejects_bad_token() {
        let (s, _rx) = st();
        let r = router(s.clone()).oneshot(req(None, "{}")).await.unwrap();
        assert_eq!(r.status(), StatusCode::UNAUTHORIZED);
        let r = router(s).oneshot(req(Some("nope"), "{}")).await.unwrap();
        assert_eq!(r.status(), StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn accepts_and_forwards() {
        let (s, mut rx) = st();
        let r = router(s)
            .oneshot(req(
                Some("secret"),
                r#"{"hook_event_name":"Stop","session_id":"s"}"#,
            ))
            .await
            .unwrap();
        assert_eq!(r.status(), StatusCode::OK);
        assert_eq!(rx.recv().await.unwrap().1["hook_event_name"], "Stop");
    }

    #[tokio::test]
    async fn body_limit() {
        let (s, _rx) = st();
        let big = format!("{{\"x\":\"{}\"}}", "a".repeat(BODY_LIMIT + 10));
        let r = router(s).oneshot(req(Some("secret"), big)).await.unwrap();
        assert_eq!(r.status(), StatusCode::PAYLOAD_TOO_LARGE);
    }

    #[test]
    fn binds_loopback_only() {
        let (l, port) = bind_first_free(None).unwrap();
        assert!(PORT_RANGE.contains(&port));
        assert!(l.local_addr().unwrap().ip().is_loopback());
        // a second bind skips the busy port
        let (_l2, port2) = bind_first_free(Some(port)).unwrap();
        assert_ne!(port, port2);
    }
}
