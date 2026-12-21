import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

const avatarUrls = new Map<string, Promise<string>>();

/** The webview cannot read local files, so the backend hands over the bytes. */
function loadAvatar(path: string) {
  let url = avatarUrls.get(path);
  if (!url) {
    url = invoke<ArrayBuffer>("load_avatar", { path })
      .then((bytes) => URL.createObjectURL(new Blob([bytes])));
    url.catch(() => avatarUrls.delete(path));
    avatarUrls.set(path, url);
  }
  return url;
}

interface ProfileAvatarLike {
  name: string;
  profile_avatar_path?: string;
}

export function ProfileAvatar({ profile }: { profile: ProfileAvatarLike | null }) {
  const avatarPath = profile?.profile_avatar_path?.trim() ?? "";
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSrc(null);
    if (avatarPath) {
      loadAvatar(avatarPath).then(
        (url) => {
          if (!cancelled) setSrc(url);
        },
        () => undefined,
      );
    }
    return () => {
      cancelled = true;
    };
  }, [avatarPath]);

  const fallback = initialsForName(profile?.name ?? "");

  return (
    <span className="avatar" aria-hidden="true">
      {src ? (
        <img
          src={src}
          alt=""
          onError={() => setSrc(null)}
        />
      ) : (
        fallback
      )}
    </span>
  );
}

function initialsForName(name: string) {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  if (parts.length === 0) {
    return "P";
  }

  return parts.map((part) => part.charAt(0).toUpperCase()).join("");
}
