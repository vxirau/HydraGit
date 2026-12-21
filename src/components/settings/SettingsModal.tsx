import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ImportPage } from "../imports/ImportPage";
import type {
  AppPreferences,
  ImportPreview,
  ImportRequest,
  ImportSourceInfo,
  IntegrationInput,
  IntegrationProvider,
  Profile,
  ProfileInput,
  ProfileSshInput,
} from "../../types";
import { useDialogs } from "../shared/Dialogs";
import { GeneralPage, GitPage, ResetPage } from "./PreferencePages";
import { ProfilesPage } from "./ProfilesPage";
import type { LeaveGuard, SettingsSection } from "./settingsShared";

interface SettingsModalProps {
  initialSection?: SettingsSection;
  preferences: AppPreferences;
  profiles: Profile[];
  activeProfile: Profile | null;
  savingPreferences: boolean;
  savingProfiles: boolean;
  savingSsh: boolean;
  savingIntegrations: boolean;
  resettingData: boolean;
  loadingImportSourceKey: string | null;
  applyingImports: boolean;
  importSources: ImportSourceInfo[];
  importPreviews: Record<string, ImportPreview | undefined>;
  importPreviewErrors: Record<string, string | null | undefined>;
  onClose: () => void;
  onSavePreferences: (preferences: AppPreferences) => void;
  onCreateProfile: (input: ProfileInput) => void;
  onUpdateProfile: (profileId: string, input: ProfileInput) => void;
  onDeleteProfile: (profileId: string) => void;
  onSelectProfile: (profileId: string) => void;
  onSaveProfileSsh: (profileId: string, input: ProfileSshInput) => void;
  onGenerateProfileSshKey: (profileId: string) => void;
  onUpdateIntegration: (profileId: string, input: IntegrationInput) => void;
  onDisconnectIntegration: (profileId: string, provider: IntegrationProvider) => void;
  onLoadPreview: (sourceKey: string) => void;
  onApplyImports: (imports: ImportRequest[]) => void;
  onResetAllData: () => void;
}

const sections: [SettingsSection, string][] = [
  ["general", "General"],
  ["git", "Git"],
  ["profiles", "Profiles"],
  ["import", "Import"],
  ["reset", "Reset"],
];

const focusable = "button:not(:disabled), input:not(:disabled), select:not(:disabled), summary";

export function SettingsModal({
  initialSection = "general",
  preferences,
  savingPreferences,
  resettingData,
  loadingImportSourceKey,
  applyingImports,
  importSources,
  importPreviews,
  importPreviewErrors,
  onClose,
  onSavePreferences,
  onLoadPreview,
  onApplyImports,
  onResetAllData,
  ...profileProps
}: SettingsModalProps) {
  const { confirm } = useDialogs();
  // `visit` remounts the page, so choosing the current section returns to its top level.
  const [page, setPage] = useState<{ section: SettingsSection; visit: number }>({ section: initialSection, visit: 0 });
  const sheetRef = useRef<HTMLDivElement>(null);
  const pressedBackdrop = useRef(false);
  const dirty = useRef(false);

  const guard = useMemo<LeaveGuard>(() => ({
    useDirty(next) {
      useEffect(() => {
        dirty.current = next;
        return () => {
          dirty.current = false;
        };
      }, [next]);
    },
    async leave(action) {
      const canLeave = !dirty.current || await confirm({
        title: "Discard unsaved changes?",
        confirmLabel: "Discard changes",
        destructive: true,
      });
      if (canLeave) action();
    },
  }), [confirm]);

  const requestClose = () => guard.leave(onClose);
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  useEffect(() => {
    const opener = document.activeElement;
    sheetRef.current?.focus();

    // Captured on the window, before App's own Escape handler, which would close
    // the settings without asking about unsaved changes.
    const handleKeyDown = (event: KeyboardEvent) => {
      const sheet = sheetRef.current;
      if (!sheet || document.querySelector("dialog[open]")) return;

      if (event.key === "Escape" && !event.isComposing) {
        event.preventDefault();
        event.stopPropagation();
        requestCloseRef.current();
      } else if (event.key === "Tab") {
        const stops = [...sheet.querySelectorAll<HTMLElement>(focusable)];
        const first = stops[0];
        const last = stops[stops.length - 1];
        const current = document.activeElement;
        const outside = !sheet.contains(current);
        if (event.shiftKey ? outside || current === first || current === sheet : outside || current === last) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  const changePreferences = (patch: Partial<AppPreferences>) => onSavePreferences({ ...preferences, ...patch });

  return (
    <div
      className="modalBackdrop"
      // Selecting text in a field can end outside the sheet; only a click that
      // also started on the backdrop closes.
      onPointerDown={(event) => {
        pressedBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedBackdrop.current && event.target === event.currentTarget) requestClose();
      }}
    >
      <div ref={sheetRef} className="settingsSheet" role="dialog" aria-modal="true" aria-label="Settings" tabIndex={-1}>
        <nav className="settingsNav" aria-label="Settings">
          {sections.map(([section, label]) => (
            <button
              key={section}
              type="button"
              aria-current={page.section === section ? "page" : undefined}
              onClick={() => guard.leave(() => setPage({ section, visit: page.visit + 1 }))}
            >
              {label}
            </button>
          ))}
        </nav>

        <section key={page.visit} className="settingsContent" aria-busy={savingPreferences}>
          {page.section === "general" ? <GeneralPage preferences={preferences} onChange={changePreferences} /> : null}
          {page.section === "git" ? <GitPage preferences={preferences} onChange={changePreferences} /> : null}
          {page.section === "profiles" ? <ProfilesPage guard={guard} {...profileProps} /> : null}
          {page.section === "import" ? (
            <ImportPage
              sources={importSources}
              previews={importPreviews}
              errors={importPreviewErrors}
              loadingKey={loadingImportSourceKey}
              applying={applyingImports}
              onLoadPreview={onLoadPreview}
              onApplyImports={onApplyImports}
            />
          ) : null}
          {page.section === "reset" ? <ResetPage resetting={resettingData} onReset={onResetAllData} /> : null}
        </section>

        <button className="iconButton settingsClose" type="button" onClick={requestClose}
          aria-label="Close settings" title="Close settings">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
