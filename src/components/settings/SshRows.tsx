import { open } from "@tauri-apps/plugin-dialog";
import { ChevronRight } from "lucide-react";
import type { ProfileSshInput } from "../../types";
import { Row, Segmented, Toggle } from "./SettingsControls";

export interface SshDraft {
  custom: boolean;
  command: string;
  keys: ProfileSshInput;
}

type KeyPath = "ssh_private_key_path" | "ssh_public_key_path";

/** Mirrors effective_ssh_command in the Rust backend, with the managed paths shortened. */
function sshCommand(keys: ProfileSshInput) {
  return [
    'ssh -F /dev/null -o UserKnownHostsFile="<HydraGit>/ssh/known_hosts" -o GlobalKnownHostsFile=/dev/null',
    "-o StrictHostKeyChecking=accept-new -o ConnectTimeout=20 -o BatchMode=yes",
    keys.use_ssh_agent ? "" : "-o IdentityAgent=none",
    keys.ssh_private_key_path.trim() ? '-i "<HydraGit-managed-key>" -o IdentitiesOnly=yes' : "",
  ].filter(Boolean).join(" ");
}

export function SshRows({ draft, saving, onChange, onGenerateKey }: {
  draft: SshDraft;
  saving: boolean;
  onChange: (draft: SshDraft) => void;
  onGenerateKey: () => void;
}) {
  const { custom, keys } = draft;

  function changeKeys(patch: Partial<ProfileSshInput>) {
    onChange({ ...draft, keys: { ...keys, ...patch } });
  }

  function keyRow(label: string, field: KeyPath, note?: string) {
    async function browse() {
      const path = await open({ directory: false, multiple: false });
      if (typeof path === "string") changeKeys({ [field]: path });
    }

    return (
      <Row as="div" label={label} note={note}>
        <input
          className="field"
          value={keys[field]}
          title={keys[field]}
          aria-label={label}
          placeholder="None"
          spellCheck={false}
          autoCapitalize="off"
          onChange={(event) => changeKeys({ [field]: event.target.value })}
        />
        <button className="button" type="button" onClick={() => void browse()} aria-label={`Choose ${label.toLowerCase()}`}>
          Choose…
        </button>
      </Row>
    );
  }

  return (
    <>
      <Row as="div" label="Connect with">
        <Segmented
          name="Connect with"
          value={custom ? "command" : "keys"}
          options={[{ value: "keys", label: "Agent and keys" }, { value: "command", label: "Custom command" }]}
          onChange={(next) => onChange({ ...draft, custom: next === "command" })}
        />
      </Row>

      {custom ? (
        <Row label="SSH command">
          <input
            className="field code"
            value={draft.command}
            placeholder="ssh -i ~/.ssh/id_ed25519"
            spellCheck={false}
            autoCapitalize="off"
            onChange={(event) => onChange({ ...draft, command: event.target.value })}
          />
        </Row>
      ) : (
        <>
          <Row label="Use the SSH agent">
            <Toggle checked={keys.use_ssh_agent} onChange={(use_ssh_agent) => changeKeys({ use_ssh_agent })} />
          </Row>
          {keyRow("Private key", "ssh_private_key_path", "HydraGit keeps its own copy.")}
          {keyRow("Public key", "ssh_public_key_path")}
          <Row as="div" label="New key pair for this profile">
            <button className="button" type="button" onClick={onGenerateKey} disabled={saving}>Generate</button>
          </Row>
          <details className="disclosure">
            <summary><ChevronRight size={14} />SSH command</summary>
            <code className="selectable">{sshCommand(keys)}</code>
          </details>
        </>
      )}
    </>
  );
}
