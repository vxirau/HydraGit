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
  return (
    <div className="panelSection">
      <div className="sectionTitle">Conflicts</div>
      <div className="conflictHint">
        <span>Current branch = ours</span>
        <span>Incoming branch = theirs</span>
      </div>
      <div className="changeList">
        {conflicted.map((change) => (
          <div key={`conflict-${change.path}`} className="changeRow isConflict isConflictRow">
            <div>
              <strong>{change.path}</strong>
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
        {conflicted.length === 0 ? <div className="emptyList">No conflicted files</div> : null}
      </div>
    </div>
  );
}
