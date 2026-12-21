import { ChevronRight, LoaderCircle } from "lucide-react";
import { useState } from "react";
import type { ImportPreview, ImportRequest, ImportSelection, ImportSourceInfo } from "../../types";
import { IdentityRows } from "../settings/IdentityRows";
import { Page, Row } from "../settings/SettingsControls";
import { integrationLabels } from "../settings/settingsShared";

interface ImportPageProps {
  sources: ImportSourceInfo[];
  previews: Record<string, ImportPreview | undefined>;
  errors: Record<string, string | null | undefined>;
  loadingKey: string | null;
  applying: boolean;
  onLoadPreview: (sourceKey: string) => void;
  onApplyImports: (imports: ImportRequest[]) => void;
}

export function ImportPage({ sources, previews, errors, loadingKey, applying, onLoadPreview, onApplyImports }: ImportPageProps) {
  const [sourceKey, setSourceKey] = useState<string | null>(null);
  const source = sources.find((item) => item.key === sourceKey);

  if (!source) {
    return (
      <Page title="Import">
        {sources.length === 0 ? <div className="placeholder">No apps to import from</div> : null}
        {sources.map((item) => (
          <button
            key={item.key}
            className="settingItem"
            type="button"
            onClick={() => {
              setSourceKey(item.key);
              if (!previews[item.key] && loadingKey !== item.key) onLoadPreview(item.key);
            }}
          >
            <span className="settingItemText truncate">{item.label}</span>
            <ChevronRight size={14} />
          </button>
        ))}
      </Page>
    );
  }

  const preview = previews[source.key];
  const error = errors[source.key];
  const back = { onBack: () => setSourceKey(null), backLabel: "Back to import" };
  const scanAgain = (
    <button className="button" type="button" onClick={() => onLoadPreview(source.key)}>Scan again</button>
  );

  if (loadingKey === source.key) {
    return (
      <Page title={source.label} {...back}>
        <div className="placeholder" role="status">
          <LoaderCircle size={16} className="spin" />
          Looking for profiles…
        </div>
      </Page>
    );
  }

  // A failed rescan must not hide a preview that already loaded.
  if (!preview || preview.profiles.length === 0) {
    return (
      <Page title={source.label} {...back}>
        <div className="placeholder" role={error ? "alert" : undefined}>
          {/* App prefixes the reason with the internal source key. */}
          <p className="selectable">
            {error ? error.replace(/^Import preview failed for [^:]*: /, "") : `No profiles found in ${source.label}`}
          </p>
          {scanAgain}
        </div>
      </Page>
    );
  }

  return (
    <ImportReview
      key={source.key}
      source={source}
      preview={preview}
      applying={applying}
      onScanAgain={() => onLoadPreview(source.key)}
      onApplyImports={onApplyImports}
      {...back}
    />
  );
}

/** Everything found starts selected; only what the user changes is stored here. */
function ImportReview({ source, preview, applying, onBack, backLabel, onScanAgain, onApplyImports }: {
  source: ImportSourceInfo;
  preview: ImportPreview;
  applying: boolean;
  onBack: () => void;
  backLabel: string;
  onScanAgain: () => void;
  onApplyImports: (imports: ImportRequest[]) => void;
}) {
  const [edits, setEdits] = useState<Record<string, Partial<ImportSelection>>>({});
  const [excluded, setExcluded] = useState<Record<string, string[]>>({});
  const [editing, setEditing] = useState<string | null>(null);

  const profiles = preview.profiles.map((profile): ImportSelection => ({
    source_ref: profile.source_ref,
    selected: true,
    name: profile.name,
    host: profile.host,
    host_domain: profile.host_domain,
    author_name: profile.author_name,
    author_email: profile.author_email,
    integrations: profile.integrations ?? [],
    ssh_private_key_path: profile.ssh_private_key_path ?? "",
    ssh_public_key_path: profile.ssh_public_key_path ?? "",
    use_ssh_agent: profile.use_ssh_agent ?? false,
    ...edits[profile.source_ref],
    repos: profile.repo_paths.map((path) => ({
      path,
      selected: !excluded[profile.source_ref]?.includes(path),
    })),
  }));
  const repoCount = profiles
    .filter((profile) => profile.selected)
    .reduce((total, profile) => total + profile.repos.filter((repo) => repo.selected).length, 0);

  function edit(ref: string, patch: Partial<ImportSelection>) {
    setEdits((current) => ({ ...current, [ref]: { ...current[ref], ...patch } }));
  }

  function toggleRepo(ref: string, path: string, selected: boolean) {
    setExcluded((current) => {
      const others = (current[ref] ?? []).filter((item) => item !== path);
      return { ...current, [ref]: selected ? others : [...others, path] };
    });
  }

  return (
    <Page
      title={source.label}
      onBack={onBack}
      backLabel={backLabel}
      onSubmit={() => onApplyImports([{ source_key: source.key, profiles }])}
      footer={
        <>
          <button className="button quiet" type="button" onClick={onScanAgain} disabled={applying}>Scan again</button>
          <button className="button primary" type="submit" disabled={applying || repoCount === 0}>
            {applying ? "Importing…" : `Import ${repoCount} ${repoCount === 1 ? "repository" : "repositories"}`}
          </button>
        </>
      }
    >
      {profiles.map((profile) => {
        const ref = profile.source_ref;
        const isEditing = editing === ref;
        return (
          <fieldset key={ref} className="importProfile" disabled={applying}>
            <div className="importRow">
              <label>
                <input type="checkbox" checked={profile.selected}
                  onChange={(event) => edit(ref, { selected: event.target.checked })} />
                <span className="settingItemText">
                  <span className="truncate">{profile.name}</span>
                  {profile.author_email ? <small className="truncate">{profile.author_email}</small> : null}
                </span>
              </label>
              <button className="button quiet" type="button" aria-expanded={isEditing}
                aria-label={`${isEditing ? "Close" : "Edit"} ${profile.name}`}
                onClick={() => setEditing(isEditing ? null : ref)}>
                {isEditing ? "Done" : "Edit"}
              </button>
            </div>

            {isEditing ? (
              <div className="settingFields">
                <IdentityRows value={profile} onChange={(patch) => edit(ref, patch)} />
                {profile.integrations?.length ? (
                  <Row as="div" label="Accounts">
                    {profile.integrations
                      .map(([provider, , username]) => `${integrationLabels[provider] ?? provider}${username ? ` (${username})` : ""}`)
                      .join(", ")}
                  </Row>
                ) : null}
              </div>
            ) : null}

            {profile.repos.map((repo) => (
              <div key={repo.path} className="importRow isRepo">
                <label title={repo.path}>
                  <input type="checkbox" checked={profile.selected && repo.selected} disabled={!profile.selected}
                    onChange={(event) => toggleRepo(ref, repo.path, event.target.checked)} />
                  <span className="truncate">{repoName(repo.path)}</span>
                  <small className="truncate">{parentFolder(repo.path)}</small>
                </label>
              </div>
            ))}
          </fieldset>
        );
      })}

      {preview.skipped_paths.length > 0 ? (
        <details className="disclosure">
          <summary>
            <ChevronRight size={14} />
            {preview.skipped_paths.length} {preview.skipped_paths.length === 1 ? "folder" : "folders"} skipped
          </summary>
          <ul className="selectable">
            {preview.skipped_paths.map((path) => <li key={path}>{path}</li>)}
          </ul>
        </details>
      ) : null}
    </Page>
  );
}

function repoName(path: string) {
  return path.replace(/\/+$/, "").split("/").pop() || path;
}

function parentFolder(path: string) {
  return path.replace(/\/+$/, "").replace(/\/[^/]*$/, "").replace(/^\/(Users|home)\/[^/]+/, "~");
}
