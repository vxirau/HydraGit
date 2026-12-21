use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy)]
pub struct SnapshotOptions {
    pub commit_limit: usize,
}

#[derive(Debug, Clone, Default)]
pub struct GitIdentity {
    pub author_name: String,
    pub author_email: String,
    pub ssh_command: String,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConflictSide {
    Ours,
    Theirs,
}

/// A Git operation that stopped halfway.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum RepoOperation {
    Merge,
    Rebase,
    CherryPick,
    Revert,
    Other,
}

// Snapshot and history types
#[derive(Debug, Clone, Default, Serialize)]
pub struct RepoSnapshot {
    pub head_branch: String,
    pub upstream: Option<String>,
    pub ahead: usize,
    pub behind: usize,
    pub merge_in_progress: bool,
    pub operation: Option<RepoOperation>,
    pub merge_message: Option<String>,
    pub branches: Vec<BranchInfo>,
    pub remote_branches: Vec<BranchInfo>,
    pub history: Vec<HistoryEntry>,
    pub staged: Vec<FileChange>,
    pub unstaged: Vec<FileChange>,
    pub conflicted: Vec<FileChange>,
}

#[derive(Debug, Clone, Serialize)]
pub struct BranchInfo {
    pub name: String,
    pub hash: String,
    pub upstream: Option<String>,
    pub head: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct HistoryEntry {
    pub graph: String,
    pub hash: String,
    pub full_hash: String,
    pub parents: Vec<String>,
    pub author: String,
    pub author_email: String,
    pub date: String,
    pub subject: String,
    pub body_summary: String,
    pub decorations: String,
    pub refs: Vec<HistoryRef>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum HistoryRefKind {
    Head,
    LocalBranch,
    RemoteBranch,
    Tag,
    Other,
}

#[derive(Debug, Clone, Serialize)]
pub struct HistoryRef {
    pub name: String,
    pub kind: HistoryRefKind,
    pub current: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct FileChange {
    pub path: String,
    pub status: String,
    pub kind: FileChangeKind,
    /// Changed lines, when Git can count them: not for binary files.
    pub additions: Option<usize>,
    pub deletions: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum FileChangeKind {
    File,
    Directory,
    Submodule,
}

// Commit details types
#[derive(Debug, Clone, Serialize)]
pub struct CommitDetails {
    pub hash: String,
    pub short_hash: String,
    pub subject: String,
    pub body: String,
    pub author: String,
    pub author_email: String,
    pub date: String,
    pub parents: Vec<String>,
    pub refs: Vec<HistoryRef>,
    pub files: Vec<CommitFileChange>,
    pub changed_files: usize,
    pub additions: usize,
    pub deletions: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct CommitFileChange {
    pub path: String,
    /// Where a renamed or copied file came from.
    pub old_path: Option<String>,
    pub status: String,
    pub additions: usize,
    pub deletions: usize,
}

// Conflict resolution types
#[derive(Debug, Clone, Serialize)]
pub struct ConflictFile {
    pub path: String,
    /// Identifies the content the user is resolving, to notice later edits.
    pub fingerprint: String,
    pub chunks: Vec<ConflictChunk>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ConflictChunk {
    Context {
        text: String,
        start_line: usize,
    },
    Conflict {
        start_line: usize,
        ours: String,
        theirs: String,
        base: Option<String>,
        result: String,
    },
}

// Re-export submodules
pub mod branching;
pub mod commit;
pub mod history;
pub mod operations;
pub mod remote;
pub mod runner;
pub mod staging;
pub mod utils;
#[cfg(test)]
mod tests;
