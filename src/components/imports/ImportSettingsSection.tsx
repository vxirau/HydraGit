import { useEffect, useMemo, useState } from "react";
import { ImportSourceIcon } from "./ImportSourceIcon";
import type {
  GitHost,
  ImportPreview,
  ImportRequest,
  ImportSelection,
  ImportSourceInfo,
} from "../../types";

const hostLabels: Record<GitHost, string> = {
  GitHub: "GitHub",
  GitLab: "GitLab",
  SelfHostedGitLab: "Self-hosted GitLab",
  GenericGit: "Generic Git",
};

interface ImportSettingsSectionProps {
  importSources: ImportSourceInfo[];
  previews: Record<string, ImportPreview | undefined>;
  previewErrors: Record<string, string | null | undefined>;
  loadingSourceKey: string | null;
  applyingImports: boolean;
  onClose: () => void;
  onLoadPreview: (sourceKey: string) => void;
  onApplyImports: (imports: ImportRequest[]) => void;
}

export function ImportSettingsSection({
  importSources,
  previews,
  previewErrors,
  loadingSourceKey,
  applyingImports,
  onClose,
  onLoadPreview,
  onApplyImports,
}: ImportSettingsSectionProps) {
  const [draftSelections, setDraftSelections] = useState<Record<string, ImportSelection[]>>({});

  useEffect(() => {
    setDraftSelections((current) => {
      const next = { ...current };

      for (const source of importSources) {
        const preview = previews[source.key];
        if (!preview) {
          continue;
        }

        next[source.key] = preview.profiles.map((profile) => {
          const existing = current[source.key]?.find(
            (item) => item.source_ref === profile.source_ref,
          );

          return {
            source_ref: profile.source_ref,
            selected: existing?.selected ?? true,
            name: existing?.name ?? profile.name,
            host: existing?.host ?? profile.host,
            host_domain: existing?.host_domain ?? profile.host_domain,
            author_name: existing?.author_name ?? profile.author_name,
            author_email: existing?.author_email ?? profile.author_email,
            repos: profile.repo_paths.map((path) => {
              const existingRepo = existing?.repos.find((repo) => repo.path === path);
              return {
                path,
                selected: existingRepo?.selected ?? true,
              };
            }),
          };
        });
      }

      return next;
    });
  }, [importSources, previews]);

  const importSummary = useMemo(() => {
    let selectedSources = 0;
    let selectedProfiles = 0;
    let selectedRepos = 0;

    for (const source of importSources) {
      const drafts = draftSelections[source.key] ?? [];
      const hasSelectedProfiles = drafts.some((profile) => profile.selected);
      if (!hasSelectedProfiles) {
        continue;
      }

      selectedSources += 1;
      selectedProfiles += drafts.filter((profile) => profile.selected).length;
      selectedRepos += drafts.reduce((total, profile) => {
        if (!profile.selected) {
          return total;
        }
        return total + profile.repos.filter((repo) => repo.selected).length;
      }, 0);
    }

    return {
      selectedSources,
      selectedProfiles,
      selectedRepos,
    };
  }, [draftSelections, importSources]);

  function updateProfileSelection(
    sourceKey: string,
    sourceRef: string,
    updater: (profile: ImportSelection) => ImportSelection,
  ) {
    setDraftSelections((current) => ({
      ...current,
      [sourceKey]: (current[sourceKey] ?? []).map((profile) =>
        profile.source_ref === sourceRef ? updater(profile) : profile,
      ),
    }));
  }

  const importRequests = useMemo(
    () =>
      importSources
        .map((source) => ({
          source_key: source.key,
          profiles: draftSelections[source.key] ?? [],
        }))
        .filter((request) =>
          request.profiles.some(
            (profile) => profile.selected && profile.repos.some((repo) => repo.selected),
          ),
        ),
    [draftSelections, importSources],
  );

  return (
    <>
      <div className="settingsHeader">
        <div>
          <div className="sectionTitle">Import</div>
          <h3>Other Clients</h3>
          <p>
            Scan installed Git clients, review what HydraGit found, then import any combination of
            sources into HydraGit’s own SQLite-backed config storage as a one-time migration.
          </p>
        </div>
      </div>

      <div className="settingsReview">
        <div className="settingsReviewList">
          {importSources.map((source) => {
            const preview = previews[source.key];
            const drafts = draftSelections[source.key] ?? [];
            const previewError = previewErrors[source.key];
            const isLoading = loadingSourceKey === source.key;
            const selectedRepoCount = drafts.reduce((total, profile) => {
              if (!profile.selected) {
                return total;
              }
              return total + profile.repos.filter((repo) => repo.selected).length;
            }, 0);

            return (
              <section key={source.key} className="importSourceSection">
                <div className="importSourceHeader">
                  <div className="importSourceIdentity">
                    <div className="importSourceBadge">
                      <ImportSourceIcon source={source.key} size={24} />
                    </div>
                    <div className="importSourceMeta">
                      <h4>{source.label}</h4>
                      <p>
                        {preview
                          ? `${preview.profiles.length} profiles and ${selectedRepoCount} selected repositories ready to import`
                          : "No preview loaded yet"}
                      </p>
                    </div>
                  </div>

                  <button
                    className="secondaryButton"
                    type="button"
                    onClick={() => onLoadPreview(source.key)}
                    disabled={isLoading || applyingImports}
                  >
                    {isLoading
                      ? `Scanning ${source.label}...`
                      : preview
                        ? `Rescan ${source.label}`
                        : `Scan ${source.label}`}
                  </button>
                </div>

                {previewError && !preview ? (
                  <div className="settingsEmptyState compact">
                    <h4>{source.label} not ready</h4>
                    <p>{previewError}</p>
                  </div>
                ) : null}

                {!preview && !previewError && !isLoading ? (
                  <div className="settingsEmptyState compact">
                    <h4>Preview required</h4>
                    <p>
                      HydraGit will only import reviewed data. Scan this source first to inspect
                      profiles, repositories, and inferred Git identity metadata.
                    </p>
                  </div>
                ) : null}

                {isLoading ? (
                  <div className="settingsEmptyState compact">
                    <h4>Inspecting {source.label}</h4>
                    <p>
                      Reading local config files, resolving repositories, and preparing a migration
                      preview.
                    </p>
                  </div>
                ) : null}

                {preview ? (
                  <div className="importSourceProfiles">
                    {drafts.map((profile) => (
                      <article key={profile.source_ref} className="importProfileCard">
                        <div className="importProfileHeader">
                          <label className="importToggle">
                            <input
                              type="checkbox"
                              checked={profile.selected}
                              onChange={(event) =>
                                updateProfileSelection(source.key, profile.source_ref, (current) => ({
                                  ...current,
                                  selected: event.target.checked,
                                }))
                              }
                            />
                            <span>Import this profile</span>
                          </label>
                          <div className="newTabBadge">
                            {profile.repos.filter((repo) => repo.selected).length} repos
                          </div>
                        </div>

                        <div className="fieldGrid importFieldGrid">
                          <label>
                            <span>HydraGit profile name</span>
                            <input
                              value={profile.name}
                              onChange={(event) =>
                                updateProfileSelection(source.key, profile.source_ref, (current) => ({
                                  ...current,
                                  name: event.target.value,
                                }))
                              }
                            />
                          </label>
                          <label>
                            <span>Provider</span>
                            <select
                              value={profile.host}
                              onChange={(event) =>
                                updateProfileSelection(source.key, profile.source_ref, (current) => ({
                                  ...current,
                                  host: event.target.value as GitHost,
                                }))
                              }
                            >
                              {Object.entries(hostLabels).map(([value, label]) => (
                                <option key={value} value={value}>
                                  {label}
                                </option>
                              ))}
                            </select>
                          </label>
                          {profile.host === "SelfHostedGitLab" || profile.host === "GenericGit" ? (
                            <label className="fieldSpan">
                              <span>Host domain</span>
                              <input
                                value={profile.host_domain}
                                onChange={(event) =>
                                  updateProfileSelection(
                                    source.key,
                                    profile.source_ref,
                                    (current) => ({
                                      ...current,
                                      host_domain: event.target.value,
                                    }),
                                  )
                                }
                              />
                            </label>
                          ) : null}
                          <label>
                            <span>Author name</span>
                            <input
                              value={profile.author_name}
                              onChange={(event) =>
                                updateProfileSelection(source.key, profile.source_ref, (current) => ({
                                  ...current,
                                  author_name: event.target.value,
                                }))
                              }
                            />
                          </label>
                          <label>
                            <span>Author email</span>
                            <input
                              value={profile.author_email}
                              onChange={(event) =>
                                updateProfileSelection(source.key, profile.source_ref, (current) => ({
                                  ...current,
                                  author_email: event.target.value,
                                }))
                              }
                            />
                          </label>
                        </div>

                        <div className="importRepoList">
                          <div className="sectionTitle">Repositories</div>
                          {profile.repos.map((repo) => (
                            <label key={repo.path} className="importRepoRow">
                              <input
                                type="checkbox"
                                checked={repo.selected}
                                onChange={(event) =>
                                  updateProfileSelection(
                                    source.key,
                                    profile.source_ref,
                                    (current) => ({
                                      ...current,
                                      repos: current.repos.map((item) =>
                                        item.path === repo.path
                                          ? { ...item, selected: event.target.checked }
                                          : item,
                                      ),
                                    }),
                                  )
                                }
                              />
                              <div>
                                <strong>{repoNameFromPath(repo.path)}</strong>
                                <span>{repo.path}</span>
                              </div>
                            </label>
                          ))}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>

        <aside className="settingsSummary">
          <div className="newTabInfoCard">
            <h3>Import Summary</h3>
            <p>{importSummary.selectedSources} sources selected</p>
            <p>{importSummary.selectedProfiles} profiles selected</p>
            <p>{importSummary.selectedRepos} repositories selected</p>
          </div>

          <div className="newTabInfoCard">
            <h3>Migration Model</h3>
            <p>
              Imports are additive. You can scan and combine multiple clients in one apply step,
              and HydraGit converts the reviewed result into its own database and config folder.
            </p>
          </div>

          <div className="newTabInfoCard">
            <h3>Detected Sources</h3>
            <div className="importSourceSummaryList">
              {importSources.map((source) => {
                const preview = previews[source.key];
                return (
                  <div key={source.key} className="importSourceSummaryRow">
                    <div className="importSourceSummaryIdentity">
                      <ImportSourceIcon source={source.key} size={18} />
                      <span>{source.label}</span>
                    </div>
                    <strong>{preview ? `${preview.profiles.length} profiles` : "Not scanned"}</strong>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="newTabInfoCard">
            <h3>Skipped Paths</h3>
            <p>
              Invalid or missing working trees stay out of the migration. HydraGit only imports
              repositories it can validate locally.
            </p>
            <div className="importSkippedList">
              {importSources.flatMap((source) =>
                (previews[source.key]?.skipped_paths ?? []).slice(0, 4).map((path) => (
                  <code key={`${source.key}:${path}`}>{path}</code>
                )),
              )}
            </div>
          </div>
        </aside>
      </div>

      <div className="modalActions">
        <button className="secondaryButton" type="button" onClick={onClose}>
          Close
        </button>
        <button
          className="primaryButton"
          type="button"
          onClick={() => onApplyImports(importRequests)}
          disabled={
            applyingImports ||
            importSummary.selectedProfiles === 0 ||
            importSummary.selectedRepos === 0
          }
        >
          {applyingImports ? "Importing..." : "Import Selected"}
        </button>
      </div>
    </>
  );
}

function repoNameFromPath(path: string) {
  const trimmed = path.trim().replace(/\/+$/, "");
  if (!trimmed) {
    return path;
  }

  const segments = trimmed.split("/");
  return segments[segments.length - 1] || path;
}
