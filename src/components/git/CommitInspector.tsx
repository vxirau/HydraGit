import type { CommitDetails } from "../../types";

interface CommitInspectorProps {
  details?: CommitDetails;
  loading: boolean;
  onBack: () => void;
}

export function CommitInspector({
  details,
  loading,
  onBack,
}: CommitInspectorProps) {
  if (loading) {
    return (
      <div className="panelSection commitInspectorState">
        <div className="sectionTitle">Commit</div>
        <h3>Loading commit details</h3>
        <p>Gathering metadata and changed files for the selected revision.</p>
      </div>
    );
  }

  if (!details) {
    return (
      <div className="panelSection commitInspectorState">
        <div className="sectionTitle">Commit</div>
        <h3>No commit selected</h3>
        <p>Select a commit in the graph to inspect its metadata and changed files here.</p>
      </div>
    );
  }

  return (
    <div className="commitInspector">
      <div className="panelSection commitInspectorHeader">
        <div className="commitInspectorTopline">
          <span className="sectionTitle">Commit {details.short_hash}</span>
          <button className="secondaryButton" type="button" onClick={onBack}>
            Back To Changes
          </button>
        </div>
        <div className="commitInspectorTitleBlock">
          <h3>{details.subject}</h3>
          {details.body ? <p>{details.body}</p> : null}
        </div>
        <div className="commitInspectorMeta">
          <div className="historyAvatar commitInspectorAvatar">
            {avatarInitials(details.author)}
          </div>
          <div className="commitInspectorAuthor">
            <strong>{details.author}</strong>
            <span>{details.author_email}</span>
            <span>authored {details.date}</span>
          </div>
          <div className="commitInspectorParents">
            <span className="sectionTitle">Parents</span>
            <strong>{details.parents.length ? details.parents.join(", ") : "Initial commit"}</strong>
          </div>
        </div>
        <div className="commitInspectorStats">
          <span>{details.changed_files} files</span>
          <span>+{details.additions} additions</span>
          <span>-{details.deletions} deletions</span>
        </div>
      </div>

      <div className="panelSection commitInspectorFiles">
        <div className="commitInspectorFilesHeader">
          <div className="sectionTitle">Changed Files</div>
          <span>{details.changed_files} total</span>
        </div>
        <div className="changeList">
          {details.files.map((file) => (
            <div key={`${details.hash}-${file.path}`} className="changeRow commitFileRow">
              <div>
                <strong title={file.path}>{basename(file.path)}</strong>
                <span className="changePath">{file.path}</span>
                <span>{file.status}</span>
              </div>
              <div className="commitFileStats">
                <span className="commitFileAdditions">+{file.additions}</span>
                <span className="commitFileDeletions">-{file.deletions}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function basename(path: string) {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}

function avatarInitials(author: string) {
  const parts = author
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return "G";
  }
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
