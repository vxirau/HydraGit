import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { laneColor } from "./GraphLines";
import type { GraphRow } from "./layout";

const HEIGHT = 40;
const BAR_HEIGHT = 31;
const MIN_BAR = 12;
const MIN_BARS = 30;
const DAY = 86_400_000;
/** Days per bar. The shortest one that fits the width is used. */
const PERIODS = [1, 2, 3, 7, 14, 28, 91, 182, 365, 730, 1825];

interface Bar {
  count: number;
  /** Commits per lane color. */
  colors: Map<number, number>;
  firstRow: number;
}

/** Commits over time. A click scrolls the list to that period. */
export const ActivityStrip = memo(function ActivityStrip({
  rows,
  first,
  last,
  onReveal,
}: {
  rows: GraphRow[];
  /** The rows on screen. */
  first: number;
  last: number;
  onReveal: (row: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);

  useLayoutEffect(() => {
    const strip = ref.current;
    if (!strip) return undefined;
    const measure = () => setWidth(strip.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    return () => observer.disconnect();
  }, []);

  const days = useMemo(() => rows.map((row) => Date.parse(row.entry.date) / DAY), [rows]);
  const { bars, period, start } = useMemo(() => groupByPeriod(rows, days, width), [days, rows, width]);
  const highest = Math.max(1, ...bars.map((bar) => bar.count));
  const slot = width / bars.length;
  const barWidth = Math.max(0, Math.min(slot - 3, 12));

  const shown = days.slice(first, last).filter(Number.isFinite);
  const from = Math.floor((Math.min(...shown) - start) / period);
  const to = Math.floor((Math.max(...shown) - start) / period) + 1;

  function barUnder(event: MouseEvent<HTMLDivElement>) {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    return Math.max(0, Math.min(bars.length - 1, Math.floor(x / slot)));
  }

  const tip = hovered == null ? undefined : bars[hovered];

  return (
    <div
      ref={ref}
      className="activity"
      role="img"
      aria-label={`${rows.length.toLocaleString("en")} commits over time`}
      onMouseMove={(event) => setHovered(barUnder(event))}
      onMouseLeave={() => setHovered(null)}
      onClick={(event) => {
        const bar = bars[barUnder(event)];
        if (bar.count > 0) onReveal(bar.firstRow);
      }}
    >
      <svg width={width} height={HEIGHT} aria-hidden="true">
        {shown.length > 0 ? (
          <rect className="activityWindow" x={from * slot} width={(to - from) * slot} height={HEIGHT} />
        ) : null}
        {bars.map((bar, index) => {
          // The square root keeps quiet weeks visible next to a very busy one.
          const height = Math.max(4, Math.sqrt(bar.count / highest) * BAR_HEIGHT);
          let y = HEIGHT;
          return [...bar.colors].sort(([left], [right]) => left - right).map(([color, count]) => {
            const part = (height * count) / bar.count;
            y -= part;
            return (
              <rect
                key={`${index}-${color}`}
                className={index === hovered ? "isHovered" : index >= from && index < to ? "isShown" : undefined}
                x={(index + 0.5) * slot - barWidth / 2}
                y={y}
                width={barWidth}
                height={part}
                fill={laneColor(color)}
              />
            );
          });
        })}
      </svg>
      {hovered != null && tip && tip.count > 0 ? (
        <span className="activityTip" style={{ "--at": `${(hovered + 0.5) * slot}px` } as CSSProperties}>
          {periodText(start + hovered * period, period)}
          <strong>{tip.count === 1 ? "1 commit" : `${tip.count} commits`}</strong>
        </span>
      ) : null}
    </div>
  );
});

function groupByPeriod(rows: GraphRow[], days: number[], width: number) {
  let oldest = Infinity;
  let newest = -Infinity;
  for (const day of days) {
    if (!Number.isFinite(day)) continue;
    oldest = Math.min(oldest, day);
    newest = Math.max(newest, day);
  }
  if (newest < oldest) oldest = newest = 0;

  const most = Math.max(MIN_BARS, Math.floor(width / MIN_BAR));
  const span = newest - oldest + 1;
  const period = PERIODS.find((length) => span / length <= most) ?? Math.ceil(span / most);
  const count = Math.max(MIN_BARS, Math.ceil(span / period));
  // The newest commit is always in the last bar.
  const start = newest + 1 - count * period;
  const bars: Bar[] = Array.from({ length: count }, () => ({ count: 0, colors: new Map(), firstRow: 0 }));
  rows.forEach((row, index) => {
    const bar = bars[Math.floor((days[index] - start) / period)];
    if (!bar) return;
    if (bar.count === 0) bar.firstRow = index;
    bar.count += 1;
    bar.colors.set(row.color, (bar.colors.get(row.color) ?? 0) + 1);
  });
  return { bars, period, start };
}

// Days are counted in UTC, which is how `Date.parse` reads a plain date.
const dateFormat = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function periodText(start: number, period: number) {
  const from = dateFormat.format(start * DAY);
  return period === 1 ? from : `${from} to ${dateFormat.format((start + period - 1) * DAY)}`;
}
