import { open } from "@tauri-apps/plugin-dialog";
import type { ProfileInput } from "../../types";
import { ProfileAvatar } from "../shared/ProfileAvatar";
import { hostLabels } from "./settingsShared";
import { Row, Select } from "./SettingsControls";

type Identity = Pick<ProfileInput, "name" | "host" | "host_domain" | "author_name" | "author_email">;

/** Who a profile is. Shared by the profile editor and the import review. */
export function IdentityRows({ value, autoFocus, onChange }: {
  value: Identity;
  autoFocus?: boolean;
  onChange: (patch: Partial<Identity>) => void;
}) {
  return (
    <>
      <Row label="Name">
        <input className="field" value={value.name} autoFocus={autoFocus}
          onChange={(event) => onChange({ name: event.target.value })} />
      </Row>
      <Row label="Author name">
        <input className="field" value={value.author_name} spellCheck={false}
          onChange={(event) => onChange({ author_name: event.target.value })} />
      </Row>
      <Row label="Author email">
        <input className="field" type="text" inputMode="email" value={value.author_email} spellCheck={false}
          autoCapitalize="off" onChange={(event) => onChange({ author_email: event.target.value })} />
      </Row>
      <Row label="Host">
        <Select value={value.host} options={Object.entries(hostLabels)}
          onChange={(host) => onChange({ host: host as Identity["host"] })} />
      </Row>
      {value.host === "SelfHostedGitLab" || value.host === "GenericGit" ? (
        <Row label="Host domain">
          <input className="field" value={value.host_domain} placeholder="git.example.com" spellCheck={false}
            autoCapitalize="off" onChange={(event) => onChange({ host_domain: event.target.value })} />
        </Row>
      ) : null}
    </>
  );
}

export function PictureRow({ draft, onChange }: { draft: ProfileInput; onChange: (draft: ProfileInput) => void }) {
  async function choose() {
    const path = await open({
      directory: false,
      multiple: false,
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }],
    });
    if (typeof path === "string" && path.trim()) onChange({ ...draft, profile_avatar_path: path });
  }

  return (
    <Row as="div" label="Picture">
      <span className="settingPicture"><ProfileAvatar profile={draft} /></span>
      {draft.profile_avatar_path ? (
        <button className="button quiet" type="button" onClick={() => onChange({ ...draft, profile_avatar_path: "" })}>
          Remove
        </button>
      ) : null}
      <button className="button" type="button" onClick={() => void choose()}>Choose…</button>
    </Row>
  );
}
