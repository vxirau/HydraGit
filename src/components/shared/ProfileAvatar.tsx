import { convertFileSrc } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";

interface ProfileAvatarLike {
  name: string;
  profile_avatar_path?: string;
}

interface ProfileAvatarProps {
  profile: ProfileAvatarLike | null;
  className?: string;
  imageClassName?: string;
}

export function ProfileAvatar({
  profile,
  className = "profileAvatar",
  imageClassName = "profileAvatarImage",
}: ProfileAvatarProps) {
  const avatarPath = profile?.profile_avatar_path?.trim() ?? "";
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [avatarPath]);

  const src = useMemo(() => {
    if (!avatarPath || broken) {
      return null;
    }
    return convertFileSrc(avatarPath);
  }, [avatarPath, broken]);

  const fallback = initialsForName(profile?.name ?? "");

  return (
    <span className={className} aria-hidden="true">
      {src ? (
        <img
          className={imageClassName}
          src={src}
          alt=""
          onError={() => setBroken(true)}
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
