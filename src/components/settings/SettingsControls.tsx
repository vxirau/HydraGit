import { ChevronLeft, ChevronsUpDown } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

/** One settings page: a title, one scrolling column, and an optional action bar. */
export function Page({
  title,
  status,
  onBack,
  backLabel,
  footer,
  onSubmit,
  children,
}: {
  title: string;
  status?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  footer?: ReactNode;
  onSubmit?: () => void;
  children: ReactNode;
}) {
  return (
    <form
      className="settingsPage"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit?.();
      }}
    >
      <header className="settingsHeader">
        {onBack ? (
          <button className="iconButton" type="button" onClick={onBack} aria-label={backLabel} title={backLabel} autoFocus>
            <ChevronLeft size={16} />
          </button>
        ) : null}
        <h2 className="truncate" title={title}>{title}</h2>
        {status}
      </header>
      <div className="settingsBody">{children}</div>
      {footer ? <footer className="settingsFooter">{footer}</footer> : null}
    </form>
  );
}

export function Row({
  label,
  note,
  as: Tag = "label",
  children,
}: {
  label: string;
  note?: string;
  /** Rows with several controls can't be a <label>: a click would hit the first one. */
  as?: "label" | "div";
  children: ReactNode;
}) {
  return (
    <Tag className="settingRow">
      <span className="settingLabel">
        {label}
        {note ? <small>{note}</small> : null}
      </span>
      <span className="settingControl">{children}</span>
    </Tag>
  );
}

export function Toggle({ checked, onChange }: { checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <input
      className="switch"
      type="checkbox"
      role="switch"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  name,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
  name: string;
}) {
  return (
    <span className="segmented" role="radiogroup" aria-label={name}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          className={value === option.value ? "isActive" : ""}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}

export function Select({ value, options, onChange }: {
  value: string;
  options: [value: string, label: string][];
  onChange: (next: string) => void;
}) {
  return (
    <span className="select">
      <select className="field" value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <ChevronsUpDown size={14} aria-hidden="true" />
    </span>
  );
}

/**
 * A field for settings that apply at once. It commits on blur or Enter rather
 * than on every keystroke, so a half-typed value never gets persisted.
 */
function CommitField({ value, parse, onCommit, ...input }: {
  value: string;
  /** Returns the value to store, or null to restore the previous one. */
  parse: (draft: string) => string | null;
  onCommit: (next: string) => void;
  type?: "number" | "text";
  min?: number;
  max?: number;
  step?: number;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  return (
    <input
      {...input}
      className="field"
      value={draft}
      spellCheck={false}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        const next = parse(draft) ?? value;
        setDraft(next);
        if (next !== value) onCommit(next);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

export function NumberField({ value, min, max, step, onCommit }: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onCommit: (next: number) => void;
}) {
  return (
    <CommitField
      type="number"
      min={min}
      max={max}
      step={step}
      value={String(value)}
      parse={(draft) => {
        const parsed = draft.trim() ? Number(draft) : NaN;
        return Number.isFinite(parsed) ? String(Math.min(max, Math.max(min, Math.round(parsed)))) : null;
      }}
      onCommit={(next) => onCommit(Number(next))}
    />
  );
}

/** Refuses to persist an empty value. */
export function RequiredTextField({ value, onCommit }: { value: string; onCommit: (next: string) => void }) {
  return <CommitField value={value} parse={(draft) => draft.trim() || null} onCommit={onCommit} />;
}
