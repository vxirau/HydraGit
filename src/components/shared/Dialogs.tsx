import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel: string;
  destructive?: boolean;
}

interface PromptOptions {
  title: string;
  label: string;
  confirmLabel: string;
  initialValue?: string;
}

interface DialogService {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  /** Resolves to the trimmed text, or null when cancelled. */
  prompt: (options: PromptOptions) => Promise<string | null>;
}

type DialogRequest =
  | { id: number; kind: "confirm"; options: ConfirmOptions; resolve: (confirmed: boolean) => void }
  | { id: number; kind: "prompt"; options: PromptOptions; resolve: (value: string | null) => void };

const DialogContext = createContext<DialogService | null>(null);

/**
 * In-app replacement for `window.confirm` and `window.prompt`. Tauri turns the
 * first into an async function, so `if (confirm(...))` is always true, and
 * macOS does not implement the second at all.
 */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<DialogRequest[]>([]);
  const nextId = useRef(0);

  const service = useMemo<DialogService>(() => ({
    confirm: (options) => new Promise((resolve) => {
      const id = ++nextId.current;
      setQueue((current) => [...current, { id, kind: "confirm", options, resolve }]);
    }),
    prompt: (options) => new Promise((resolve) => {
      const id = ++nextId.current;
      setQueue((current) => [...current, { id, kind: "prompt", options, resolve }]);
    }),
  }), []);

  const close = useCallback((request: DialogRequest) => {
    setQueue((current) => current.filter((item) => item !== request));
  }, []);

  const active = queue[0];
  return (
    <DialogContext.Provider value={service}>
      {children}
      {active ? <Dialog key={active.id} request={active} onClose={() => close(active)} /> : null}
    </DialogContext.Provider>
  );
}

export function useDialogs() {
  const service = useContext(DialogContext);
  if (!service) throw new Error("useDialogs needs a DialogProvider");
  return service;
}

function Dialog({ request, onClose }: { request: DialogRequest; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(request.kind === "prompt" ? request.options.initialValue ?? "" : "");
  const destructive = request.kind === "confirm" && request.options.destructive;
  const canSubmit = request.kind === "confirm" || value.trim().length > 0;

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // Closing, not just unmounting, is what returns focus to where it was.
    return () => dialog?.close();
  }, []);

  function cancel() {
    if (request.kind === "confirm") request.resolve(false);
    else request.resolve(null);
    onClose();
  }

  function submit() {
    if (!canSubmit) return;
    if (request.kind === "confirm") request.resolve(true);
    else request.resolve(value.trim());
    onClose();
  }

  return (
    <dialog
      ref={ref}
      className="modalCard"
      aria-labelledby="appDialogTitle"
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      // Keys pressed here must not reach the shortcuts of the view underneath.
      onKeyDown={(event) => event.stopPropagation()}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <h2 id="appDialogTitle">{request.options.title}</h2>
        {request.kind === "confirm" && request.options.message ? <p>{request.options.message}</p> : null}
        {request.kind === "prompt" ? (
          <label className="formField">
            {request.options.label}
            <input
              className="field"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              onFocus={(event) => event.target.select()}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoFocus
            />
          </label>
        ) : null}
        <div className="modalActions">
          <button type="button" className="button" onClick={cancel} autoFocus={destructive}>
            Cancel
          </button>
          <button
            type="submit"
            className={`button ${destructive ? "danger" : "primary"}`}
            disabled={!canSubmit}
            autoFocus={request.kind === "confirm" && !destructive}
          >
            {request.options.confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
