use crate::imports::source;
use crate::imports::{BatchImportRequest, BatchImportResult, ImportSourceInfo};
use crate::state::AppState;
use anyhow::Result;
use tauri::State;

#[tauri::command]
pub async fn list_import_sources() -> Result<Vec<ImportSourceInfo>, String> {
    Ok(crate::imports::list_import_sources())
}

#[tauri::command]
pub async fn preview_import(source_key: String) -> Result<source::ImportData, String> {
    crate::imports::preview_import(source_key).await
}

#[tauri::command]
pub async fn apply_imports(
    state: State<'_, AppState>,
    input: BatchImportRequest,
) -> Result<BatchImportResult, String> {
    crate::imports::apply_imports(state, input).await
}
