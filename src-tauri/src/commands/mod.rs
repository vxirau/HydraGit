pub mod app;
pub mod imports;
pub mod profiles;
pub mod repos;
pub mod system;

/// Errors reach the user as text, so include every cause: the outermost message
/// says what failed, and the innermost is what Git reported.
pub(crate) fn display_error(error: anyhow::Error) -> String {
    format!("{error:#}")
}
