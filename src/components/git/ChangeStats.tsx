import type { ReactNode } from "react";

interface Counted {
  /** Null or missing when the lines cannot be counted, as in binary files. */
  additions?: number | null;
  deletions?: number | null;
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export function sumChanges(files: Counted[]) {
  let additions = 0;
  let deletions = 0;
  for (const file of files) {
    additions += file.additions ?? 0;
    deletions += file.deletions ?? 0;
  }
  return { additions, deletions };
}

export function fileCount(count: number) {
  return `${count.toLocaleString("en")} ${count === 1 ? "file" : "files"}`;
}

/** Two columns, so the numbers of a list line up. */
export function ChangeStats({ additions, deletions }: Counted) {
  return (
    <span className="changeStats">
      <span className="isAdded">{additions ? `+${compact.format(additions)}` : null}</span>
      <span className="isDeleted">{deletions ? `-${compact.format(deletions)}` : null}</span>
    </span>
  );
}

/** Heading of a set of changes: how much there is, and how much of it is new. */
export function ChangeSummary({ title, files, children }: { title: string; files: Counted[]; children?: ReactNode }) {
  const { additions, deletions } = sumChanges(files);
  return (
    <header className="changeSummary">
      <div className="paneHeader">
        <h2>{title}</h2>
        <ChangeStats additions={additions} deletions={deletions} />
        {children}
      </div>
      <div className={`changeBar ${additions + deletions > 0 ? "" : "isEmpty"}`} aria-hidden="true">
        <span className="isAdded" style={{ flexGrow: additions }} />
        <span className="isDeleted" style={{ flexGrow: deletions }} />
      </div>
    </header>
  );
}
