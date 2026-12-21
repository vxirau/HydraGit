import { useEffect, useState } from "react";

interface LoadingContent {
  title: string;
  detail: string;
}

/** Startup shows only the mark; opening or cloning a repository names itself. */
export function LoadingTransition({
  content,
  startup = false,
}: {
  content: LoadingContent | null;
  startup?: boolean;
}) {
  const [displayed, setDisplayed] = useState(content);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (content) {
      setDisplayed(content);
      setLeaving(false);
      return;
    }
    setLeaving(true);
    const timer = window.setTimeout(() => setDisplayed(null), 160);
    return () => window.clearTimeout(timer);
  }, [content]);

  if (!displayed) return null;
  const line = <div className="progressLine" role="progressbar" aria-label={displayed.title} />;
  return (
    <div className={`${startup ? "startupScreen" : "modalBackdrop loadingScreen"} ${leaving ? "isLeaving" : ""}`}
      role="status" aria-live="polite" aria-hidden={leaving}>
      {startup ? (
        <>
          <img src="/hydragit.png" alt="" width={72} height={72} />
          {line}
        </>
      ) : (
        <div className="modalCard">
          <h2>{displayed.title}</h2>
          {line}
        </div>
      )}
    </div>
  );
}
