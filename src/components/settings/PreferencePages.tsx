import type { AppPreferences, DateFormat, PullStrategy } from "../../types";
import { useDialogs } from "../shared/Dialogs";
import { NumberField, Page, RequiredTextField, Row, Segmented, Select, Toggle } from "./SettingsControls";

interface PreferencesProps {
  preferences: AppPreferences;
  onChange: (patch: Partial<AppPreferences>) => void;
}

const dateFormats: { value: DateFormat; label: string }[] = [
  { value: "relative", label: "3 days ago" },
  { value: "absolute", label: "2026-07-15" },
];

const pullStrategies: { value: PullStrategy; label: string }[] = [
  { value: "merge", label: "Merge" },
  { value: "rebase", label: "Rebase" },
  { value: "ff-only", label: "Fast-forward only" },
];

const pullNotes: Record<PullStrategy, string> = {
  merge: "Creates a merge commit when both sides have new work.",
  rebase: "Replays your commits on top of the remote ones.",
  "ff-only": "Stops when both sides have new work.",
};

const fetchIntervals = [1, 5, 10, 15, 30, 60];

export function GeneralPage({ preferences, onChange }: PreferencesProps) {
  return (
    <Page title="General">
      <Row label="Reopen tabs at launch">
        <Toggle checked={preferences.remember_tabs} onChange={(remember_tabs) => onChange({ remember_tabs })} />
      </Row>
      <Row label="Confirm before discarding changes">
        <Toggle checked={preferences.confirm_discard} onChange={(confirm_discard) => onChange({ confirm_discard })} />
      </Row>
      <Row as="div" label="Commit dates">
        <Segmented
          name="Commit dates"
          value={preferences.date_format}
          options={dateFormats}
          onChange={(date_format) => onChange({ date_format })}
        />
      </Row>
      <Row label="Tab width in diffs">
        <NumberField
          value={preferences.diff_tab_width}
          min={1}
          max={8}
          onCommit={(diff_tab_width) => onChange({ diff_tab_width })}
        />
      </Row>
      <Row label="Commits loaded at first">
        <NumberField
          value={preferences.graph_commit_limit}
          min={50}
          max={5000}
          step={50}
          onCommit={(graph_commit_limit) => onChange({ graph_commit_limit })}
        />
      </Row>
    </Page>
  );
}

export function GitPage({ preferences, onChange }: PreferencesProps) {
  const interval = preferences.auto_fetch_interval_minutes;
  // Any stored interval stays selectable, also one that is not in the short list.
  const intervals = [...new Set([...fetchIntervals, ...(interval > 0 ? [interval] : [])])].sort((a, b) => a - b);

  return (
    <Page title="Git">
      <Row label="Default branch for new repositories">
        <RequiredTextField
          value={preferences.default_branch_name}
          onCommit={(default_branch_name) => onChange({ default_branch_name })}
        />
      </Row>
      <Row label="Fetch automatically">
        <Select
          value={String(interval)}
          options={[
            ["0", "Never"],
            ...intervals.map((minutes): [string, string] =>
              [String(minutes), minutes === 1 ? "Every minute" : `Every ${minutes} minutes`]),
          ]}
          onChange={(next) => onChange({ auto_fetch_interval_minutes: Number(next) })}
        />
      </Row>
      <Row label="Forget branches deleted on the remote">
        <Toggle checked={preferences.auto_prune} onChange={(auto_prune) => onChange({ auto_prune })} />
      </Row>
      <Row as="div" label="Pull with" note={pullNotes[preferences.pull_strategy]}>
        <Segmented
          name="Pull with"
          value={preferences.pull_strategy}
          options={pullStrategies}
          onChange={(pull_strategy) => onChange({ pull_strategy })}
        />
      </Row>
      <Row label="Stash changes while pulling">
        <Toggle checked={preferences.auto_stash} onChange={(auto_stash) => onChange({ auto_stash })} />
      </Row>
    </Page>
  );
}

export function ResetPage({ resetting, onReset }: { resetting: boolean; onReset: () => void }) {
  const { confirm } = useDialogs();

  async function askToReset() {
    const confirmed = await confirm({
      title: "Reset HydraGit?",
      message: "This cannot be undone.",
      confirmLabel: "Reset HydraGit",
      destructive: true,
    });
    if (confirmed) onReset();
  }

  return (
    <Page title="Reset">
      <Row
        as="div"
        label="Remove all profiles, settings and tabs"
        note="Your repositories stay where they are."
      >
        <button className="button danger" type="button" onClick={() => void askToReset()} disabled={resetting}>
          {resetting ? "Resetting…" : "Reset HydraGit…"}
        </button>
      </Row>
    </Page>
  );
}
