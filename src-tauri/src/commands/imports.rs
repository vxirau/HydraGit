use crate::import_source;
use crate::imports::{self, BatchImportRequest, BatchImportResult, ImportSourceInfo};
use crate::state::AppState;
use anyhow::Result;
use tauri::State;

#[tauri::command]
pub async fn list_import_sources() -> Result<Vec<ImportSourceInfo>, String> {
    Ok(imports::list_import_sources())
}

#[tauri::command]
pub async fn preview_import(source_key: String) -> Result<import_source::ImportData, String> {
    imports::preview_import(source_key).await
}

#[tauri::command]
pub async fn apply_imports(
    state: State<'_, AppState>,
    input: BatchImportRequest,
) -> Result<BatchImportResult, String> {
    imports::apply_imports(state, input).await
}
