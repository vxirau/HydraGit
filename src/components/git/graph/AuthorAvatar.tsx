import { useState } from "react";
import { md5 } from "./md5";

// Rows come and go while scrolling; ask for a missing picture only once.
const missing = new Set<string>();

export function AuthorAvatar({ author, email }: { author: string; email: string }) {
  const address = email.trim().toLowerCase();
  const [, setFailed] = useState("");

  return (
    <span className="commitAvatar" style={{ background: avatarColor(address || author) }} aria-hidden="true">
      {initials(author)}
      {address && !missing.has(address) ? (
        <img
          src={`https://www.gravatar.com/avatar/${md5(address)}?d=404&s=72`}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => {
            missing.add(address);
            setFailed(address);
          }}
        />
      ) : null}
    </span>
  );
}

function initials(author: string) {
  const parts = author.split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((part) => part[0].toUpperCase()).join("") || "?";
}

function avatarColor(seed: string) {
  let hash = 0;
  for (const character of seed) hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
  return `hsl(${hash % 360} 38% 40%)`;
}
