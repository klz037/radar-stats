use crate::telemetry::{HealthUpdate, SharedStore};
use axum::{
    extract::{DefaultBodyLimit, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::post,
    Json, Router,
};
use serde_json::json;
use tauri::{AppHandle, Emitter};

pub const HEALTH_ADDRESS: &str = "127.0.0.1:37621";

#[derive(Clone)]
struct HealthState {
    app: AppHandle,
    store: SharedStore,
}

pub fn bind() -> Result<std::net::TcpListener, String> {
    let listener = std::net::TcpListener::bind(HEALTH_ADDRESS).map_err(|error| {
        format!("Could not bind Apple Health receiver at {HEALTH_ADDRESS}: {error}")
    })?;
    listener
        .set_nonblocking(true)
        .map_err(|error| format!("Could not configure Apple Health receiver: {error}"))?;
    Ok(listener)
}

pub async fn serve(
    listener: std::net::TcpListener,
    app: AppHandle,
    store: SharedStore,
) -> Result<(), String> {
    let listener = tokio::net::TcpListener::from_std(listener)
        .map_err(|error| format!("Could not start Apple Health receiver: {error}"))?;
    let router = Router::new()
        .route("/update/health", post(update_health))
        .layer(DefaultBodyLimit::max(8 * 1024))
        .with_state(HealthState { app, store });
    axum::serve(listener, router)
        .await
        .map_err(|error| format!("Apple Health receiver stopped: {error}"))
}

async fn update_health(
    State(state): State<HealthState>,
    Json(payload): Json<HealthUpdate>,
) -> Result<Json<crate::telemetry::TelemetryView>, HealthError> {
    let view = state
        .store
        .lock()
        .await
        .update_health(payload)
        .map_err(HealthError::bad_request)?;
    if let Err(error) = state.app.emit("telemetry-updated", &view) {
        eprintln!("Could not emit Apple Health telemetry update: {error}");
    }
    Ok(Json(view))
}

struct HealthError {
    status: StatusCode,
    message: String,
}

impl HealthError {
    fn bad_request(message: String) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            message,
        }
    }
}

impl IntoResponse for HealthError {
    fn into_response(self) -> Response {
        (self.status, Json(json!({ "error": self.message }))).into_response()
    }
}
