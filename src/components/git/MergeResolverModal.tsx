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
  return (
    <div className="modalBackdrop mergeBackdrop" onClick={onClose}>
      <div className="mergeModal" onClick={(event) => event.stopPropagation()}>
        <div className="mergeHeader">
          <div>
            <h3>Merge conflict resolver</h3>
            <p>{conflict.path}</p>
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

        <div className="mergeLegend">
          <span>Current</span>
          <span>Result</span>
          <span>Incoming</span>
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
                  <span>Conflict at line {chunk.start_line}</span>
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
                <div className="mergeColumns">
                  <pre className="mergePane mergePaneOurs">
                    <span>Current</span>
                    <code>{chunk.ours || "\n"}</code>
                  </pre>
                  <div className="mergePane mergePaneResult">
                    <span>Result</span>
                    <textarea
                      value={chunk.result}
                      rows={Math.max(6, chunk.result.split("\n").length + 1)}
                      onChange={(event) => onUpdateResult(index, event.target.value)}
                    />
                  </div>
                  <pre className="mergePane mergePaneTheirs">
                    <span>Incoming</span>
                    <code>{chunk.theirs || "\n"}</code>
                  </pre>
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
