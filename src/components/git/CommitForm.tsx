import { LoaderCircle } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { isMac } from "../../lib/platform";
import { ChangeStats, fileCount } from "./ChangeStats";

interface CommitFormProps {
  summary: string;
  description: string;
  /** Used when the summary is left empty while merging. */
  mergeSummary: string | null;
  stagedCount: number;
  stagedLines: { additions: number; deletions: number };
  branch?: string;
  blockedReason?: string;
  disabled: boolean;
  repositoryBusy: boolean;
  onSummaryChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onCommit: () => void;
}

/** Longer summaries are cut off in most Git tools. */
const SUMMARY_LENGTH = 50;

export function CommitForm({
  summary,
  description,
  mergeSummary,
  stagedCount,
  stagedLines,
  branch,
  blockedReason,
  disabled,
  repositoryBusy,
  onSummaryChange,
  onDescriptionChange,
  onCommit,
}: CommitFormProps) {
  const [committing, setCommitting] = useState(false);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const label = mergeSummary !== null ? "Finish merge"
    : stagedCount > 0 ? `Commit ${fileCount(stagedCount)} to ${branch}`
    : "Stage files to commit";
  const working = committing && repositoryBusy;

  // Other repository actions also set `repositoryBusy`; only a commit shows here.
  useEffect(() => {
    if (!repositoryBusy) setCommitting(false);
  }, [repositoryBusy]);

  useLayoutEffect(() => {
    const field = descriptionRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [description]);

  function commit() {
    setCommitting(true);
    onCommit();
  }

  return (
    <div
      className="commitForm"
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !disabled) {
          event.preventDefault();
          commit();
        }
      }}
    >
      <div className="messageField">
        <div className="messageSummary">
          <input
            value={summary}
            onChange={(event) => onSummaryChange(event.target.value)}
            placeholder={mergeSummary ?? "Summary"}
            aria-label="Commit summary"
          />
          {summary.length > SUMMARY_LENGTH ? <span title="Characters in the summary">{summary.length}</span> : null}
        </div>
        <textarea
          ref={descriptionRef}
          value={description}
          onChange={(event) => onDescriptionChange(event.target.value)}
          placeholder="Description"
          aria-label="Commit description"
          rows={2}
        />
      </div>
      <div className="commitActions">
        <button
          className="button primary"
          type="button"
          disabled={disabled}
          onClick={commit}
          title={blockedReason ?? `${label} (${isMac ? "⌘↩" : "Ctrl+Enter"})`}
        >
          {working ? <LoaderCircle size={15} className="spin" /> : null}
          <span className="truncate">{working ? "Committing…" : label}</span>
        </button>
        {stagedCount > 0 ? <ChangeStats {...stagedLines} /> : null}
      </div>
    </div>
  );
}
