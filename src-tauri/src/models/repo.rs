use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RepoTab {
    pub id: String,
    pub name: String,
    pub path: String,
}
