import type { ConflictFile } from "../../types";

interface MergeResolverModalProps {
  conflict: ConflictFile;
  onClose: () => void;
  onSaveDraft: () => void;
  onMarkResolved: () => void;
  onApplyChoice: (index: number, mode: "ours" | "theirs" | "both") => void;
  onUpdateResult: (index: number, nextValue: string) => void;
}

export function MergeResolverModal({
  conflict,
  onClose,
  onSaveDraft,
  onMarkResolved,
  onApplyChoice,
  onUpdateResult,
}: MergeResolverModalProps) {
  const conflictTotal = conflict.chunks.filter((chunk) => chunk.kind === "conflict").length;

  return (
    <div className="modalBackdrop mergeBackdrop" onClick={onClose}>
      <div className="mergeModal" onClick={(event) => event.stopPropagation()}>
        <div className="mergeHeader">
          <div>
            <h3>Resolve Conflicts</h3>
            <p>{conflict.path}</p>
          </div>
          <div className="mergeSummary">
            <span>{conflictTotal} conflict{conflictTotal === 1 ? "" : "s"}</span>
            <span>{conflict.chunks.length} blocks</span>
          </div>
          <div className="mergeHeaderActions">
            <button className="secondaryButton" onClick={onClose}>
              Close
            </button>
            <button className="secondaryButton" onClick={onSaveDraft}>
              Save Draft
            </button>
            <button className="primaryButton" onClick={onMarkResolved}>
              Mark Resolved
            </button>
          </div>
        </div>

        <div className="mergeContent">
          {conflict.chunks.map((chunk, index) =>
            chunk.kind === "context" ? (
              <pre key={`context-${index}`} className="mergeContext">
                <span>{`Context ${chunk.start_line}`}</span>
                <code>{chunk.text}</code>
              </pre>
            ) : (
              <section key={`conflict-${index}`} className="mergeChunk">
                <div className="mergeChunkToolbar">
                  <div className="mergeChunkTitle">
                    <span>Conflict at line {chunk.start_line}</span>
                    <strong>{resultState(chunk.result, chunk.ours, chunk.theirs)}</strong>
                  </div>
                  <div className="mergeButtons">
                    <button className="secondaryButton" onClick={() => onApplyChoice(index, "ours")}>
                      Accept Current
                    </button>
                    <button className="secondaryButton" onClick={() => onApplyChoice(index, "both")}>
                      Accept Both
                    </button>
                    <button
                      className="secondaryButton"
                      onClick={() => onApplyChoice(index, "theirs")}
                    >
                      Accept Incoming
                    </button>
                  </div>
                </div>
                <div className="mergeLegend">
                  <span>Current</span>
                  <span>Result</span>
                  <span>Incoming</span>
                </div>
                <div className="mergeColumns">
                  <MergeCodePane label="Current" className="mergePaneOurs" text={chunk.ours} />
                  <div className="mergePane mergePaneResult">
                    <div className="mergePaneHeader">
                      <span>Result</span>
                      <small>Editable resolution</small>
                    </div>
                    <textarea
                      value={chunk.result}
                      rows={Math.max(6, chunk.result.split("\n").length + 1)}
                      onChange={(event) => onUpdateResult(index, event.target.value)}
                    />
                  </div>
                  <MergeCodePane label="Incoming" className="mergePaneTheirs" text={chunk.theirs} />
                </div>
                {chunk.base ? (
                  <details className="mergeBase">
                    <summary>Show base</summary>
                    <pre>
                      <code>{chunk.base}</code>
                    </pre>
                  </details>
                ) : null}
              </section>
            ),
          )}
        </div>
      </div>
    </div>
  );
}

function MergeCodePane({
  label,
  text,
  className,
}: {
  label: string;
  text: string;
  className: string;
}) {
  const lines = text.split("\n");
  return (
    <pre className={`mergePane ${className}`}>
      <div className="mergePaneHeader">
        <span>{label}</span>
        <small>{Math.max(0, lines.length - 1)} lines</small>
      </div>
      <code>
        {lines.map((line, index) => (
          <span key={`${label}-${index}`} className="mergeCodeLine">
            <span className="mergeLineNumber">{index + 1}</span>
            <span className="mergeLineText">{line || " "}</span>
          </span>
        ))}
      </code>
    </pre>
  );
}

function resultState(result: string, ours: string, theirs: string) {
  if (result === ours) {
    return "Current selected";
  }
  if (result === theirs) {
    return "Incoming selected";
  }
  if (result === `${ours}${theirs}`) {
    return "Both selected";
  }
  return "Manual edit";
}
