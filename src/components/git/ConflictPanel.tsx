import type { FileChange } from "../../types";

interface ConflictPanelProps {
  conflicted: FileChange[];
  loadingConflictPath: string | null;
  onResolveSide: (filePath: string, side: "ours" | "theirs") => void;
  onMerge: (filePath: string) => void;
}

export function ConflictPanel({
  conflicted,
  loadingConflictPath,
  onResolveSide,
  onMerge,
}: ConflictPanelProps) {
  if (conflicted.length === 0) {
    return null;
  }

  return (
    <div className="panelSection mergeConflictPanel">
      <div className="sectionTitle">Merge Conflicts</div>
      <div className="conflictHint">
        <span>Current branch = ours</span>
        <span>Incoming branch = theirs</span>
      </div>
      <div className="changeList">
        {conflicted.map((change) => (
          <div key={`conflict-${change.path}`} className="changeRow isConflict isConflictRow">
            <div>
              <strong title={change.path}>{basename(change.path)}</strong>
              <span className="changePath">{change.path}</span>
              <span>{change.status}</span>
            </div>
            <div className="conflictActions">
              <button
                className="secondaryButton"
                onClick={() => onResolveSide(change.path, "ours")}
              >
                Use Current
              </button>
              <button
                className="secondaryButton"
                onClick={() => onResolveSide(change.path, "theirs")}
              >
                Use Incoming
              </button>
              <button className="primaryButton" onClick={() => onMerge(change.path)}>
                {loadingConflictPath === change.path ? "Opening..." : "Merge"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function basename(path: string) {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}
