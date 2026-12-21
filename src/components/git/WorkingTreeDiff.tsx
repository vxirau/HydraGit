import { invoke } from "@tauri-apps/api/core";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import type { RepoTab } from "../../types";
import type { SelectedWorkingTreeFile } from "./ChangesSidebar";
import { DiffView } from "./DiffView";

export function WorkingTreeDiff({
  refreshToken,
  activeTab,
  file,
  onClose,
}: {
  refreshToken?: number;
  activeTab: RepoTab;
  file: SelectedWorkingTreeFile;
  onClose: () => void;
}) {
  const [patch, setPatch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const untracked = !file.staged && file.status.toLowerCase().includes("untracked");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    invoke<string>("load_working_tree_file_diff", {
      repoPath: activeTab.path,
      filePath: file.path,
      staged: file.staged,
      untracked,
    })
      .then((nextPatch) => {
        if (!cancelled) {
          setPatch(nextPatch);
        }
      })
      .catch((nextError: unknown) => {
        if (!cancelled) {
          setError(nextError instanceof Error ? nextError.message : String(nextError));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab.path, file.path, file.staged, untracked, refreshToken]);

  const nameStart = file.path.lastIndexOf("/") + 1;

  return (
    <>
      <header className="fileDiffHeader">
        <h3 title={file.path}>
          <span className="truncate">{file.path.slice(0, nameStart)}</span>
          <strong className="truncate">{file.path.slice(nameStart)}</strong>
        </h3>
        <span className="fileDiffState">{file.staged ? "Staged" : "Not staged"}</span>
        <button type="button" className="iconButton small" onClick={onClose} aria-label="Close diff" title="Close diff">
          <X size={15} />
        </button>
      </header>
      {error ? (
        <div className="placeholder" role="alert"><p className="selectable">{error}</p></div>
      ) : patch.trim() ? (
        <DiffView patch={patch} filePath={file.path} />
      ) : (
        <div className="placeholder"><p>{loading ? "Loading diff…" : "No text changes to show"}</p></div>
      )}
    </>
  );
}
