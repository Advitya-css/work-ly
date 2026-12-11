/**
 * The admin page's charts: plain SVG and HTML drawn on the server, no
 * chart library. They use Work-ly's own theme colours, so they follow the
 * light or dark theme like the rest of the app: plum (--chart-1) for
 * people and time, ochre (--chart-2) for Pro clicks, the border colour for
 * axes. Every mark has a <title>, so hovering shows its value.
 */

import type { ReactNode } from "react";

export const PLUM = "var(--chart-1)";
export const OCHRE = "var(--chart-2)";

const short = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** A small trend line beside a headline number. */
export function Spark({ values, color = PLUM, label }: { values: number[]; color?: string; label: string }) {
  if (values.length < 2 || values.every((v) => v === 0)) return <span className="block h-7" aria-hidden />;
  const max = Math.max(1, ...values);
  const w = 100;
  const h = 28;
  const step = w / (values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 2 - (v / max) * (h - 5)).toFixed(1)}`);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-7 w-full overflow-visible" preserveAspectRatio="none" role="img" aria-label={label}>
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth={1.75} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** One bar per day, oldest left, with the busiest day labelled. */
export function DailyBars({
  data,
  color = PLUM,
  format = (n: number) => String(n),
  label,
}: {
  data: { day: string; value: number }[];
  color?: string;
  format?: (n: number) => string;
  label: string;
}) {
  const W = 640;
  const H = 168;
  const top = 26;
  const bottom = 24;
  const plot = H - top - bottom;
  const max = Math.max(1, ...data.map((d) => d.value));
  const peak = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0);
  const slot = W / Math.max(1, data.length);
  const bar = Math.max(2, Math.min(14, slot - 4));
  const ticks = [0, Math.floor((data.length - 1) / 2), data.length - 1].filter((v, i, a) => a.indexOf(v) === i && data[v]);
  const empty = data.every((d) => d.value === 0);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
      {[0.5, 1].map((f) => (
        <line key={f} x1={0} x2={W} y1={top + plot * (1 - f)} y2={top + plot * (1 - f)} stroke="var(--border)" strokeDasharray="3 5" />
      ))}
      {data.map((d, i) => {
        const h = d.value > 0 ? Math.max(2, (d.value / max) * plot) : 0;
        const x = i * slot + (slot - bar) / 2;
        const y = top + plot - h;
        const r = Math.min(2, h);
        return (
          <g key={d.day}>
            <rect x={i * slot} y={top} width={slot} height={plot} fill="transparent">
              <title>{`${short(d.day)}: ${format(d.value)}`}</title>
            </rect>
            {h > 0 && (
              <path
                d={`M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + bar - r} Q${x + bar},${y} ${x + bar},${y + r} V${y + h} Z`}
                fill={color}
                opacity={i === peak ? 1 : 0.72}
                pointerEvents="none"
              />
            )}
          </g>
        );
      })}
      {!empty && data[peak] && (
        <text
          x={Math.min(W - 4, Math.max(4, peak * slot + slot / 2))}
          y={top + plot - (data[peak].value / max) * plot - 7}
          textAnchor={peak * slot < 40 ? "start" : peak * slot > W - 40 ? "end" : "middle"}
          fill="var(--foreground)"
          fontSize={12}
          fontWeight={600}
        >
          {format(data[peak].value)}
        </text>
      )}
      <line x1={0} x2={W} y1={top + plot} y2={top + plot} stroke="var(--border)" />
      {ticks.map((i) => (
        <text key={i} x={i * slot + slot / 2} y={H - 6} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"} fill="var(--muted-foreground)" fontSize={11.5}>
          {short(data[i].day)}
        </text>
      ))}
    </svg>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Active time by weekday and hour, in each person's own time. Plum, faint to full. */
export function HeatGrid({ grid, label }: { grid: number[][]; label: string }) {
  const max = Math.max(1, ...grid.flat());
  const cell = 20;
  const gap = 3;
  const left = 36;
  const W = left + 24 * (cell + gap);
  const H = 7 * (cell + gap) + 20;
  const steps = [0.14, 0.3, 0.48, 0.68, 0.86, 1];
  const opacityOf = (v: number) => (v <= 0 ? 0 : steps[Math.min(steps.length - 1, Math.floor((v / max) * steps.length))]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[540px]" style={{ maxWidth: W * 1.15 }} role="img" aria-label={label}>
      {grid.map((row, d) => (
        <g key={d}>
          <text x={0} y={d * (cell + gap) + cell / 2 + 4} fill="var(--muted-foreground)" fontSize={11}>
            {DAYS[d]}
          </text>
          {row.map((v, h) => (
            <g key={h}>
              <rect x={left + h * (cell + gap)} y={d * (cell + gap)} width={cell} height={cell} rx={3} fill="var(--muted)" />
              {v > 0 && <rect x={left + h * (cell + gap)} y={d * (cell + gap)} width={cell} height={cell} rx={3} fill={PLUM} opacity={opacityOf(v)} />}
              <rect x={left + h * (cell + gap)} y={d * (cell + gap)} width={cell} height={cell} fill="transparent">
                <title>{`${DAYS[d]} ${String(h).padStart(2, "0")}:00 - ${Math.round(v / 60)} min`}</title>
              </rect>
            </g>
          ))}
        </g>
      ))}
      {[0, 6, 12, 18].map((h) => (
        <text key={h} x={left + h * (cell + gap)} y={H - 3} fill="var(--muted-foreground)" fontSize={11}>
          {h === 0 ? "midnight" : h === 12 ? "noon" : h < 12 ? `${h}am` : `${h - 12}pm`}
        </text>
      ))}
    </svg>
  );
}

/** Steps from sign-up to paying: each bar against the first, with the step-to-step rate. */
export function FunnelBars({ steps }: { steps: { label: string; value: number }[] }) {
  const first = Math.max(1, steps[0]?.value ?? 1);
  return (
    <ol className="flex flex-col">
      {steps.map((s, i) => {
        const prev = i > 0 ? steps[i - 1].value : null;
        const rate = prev && s.value <= prev ? Math.round((s.value / prev) * 100) : null;
        return (
          <li key={s.label} className="grid grid-cols-[minmax(0,8.5rem)_1fr_4.5rem] items-center gap-4 border-b border-border py-2.5 text-sm last:border-b-0">
            <span className="truncate text-foreground">{s.label}</span>
            <span className="h-2 overflow-hidden rounded-full bg-muted" title={`${s.label}: ${s.value}`}>
              <span className="block h-full rounded-full" style={{ width: `${Math.max(s.value > 0 ? 1.5 : 0, (s.value / first) * 100)}%`, background: PLUM }} />
            </span>
            <span className="text-right tabular-nums">
              <span className="font-semibold text-foreground">{s.value.toLocaleString("en-US")}</span>
              {rate != null && <span className="ml-1.5 text-xs text-muted-foreground">{rate}%</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A ranked list with a thin bar under each row. */
export function BarList({ items, color = PLUM }: { items: { label: ReactNode; value: number; display: string; sub?: string }[]; color?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="flex flex-col">
      {items.map((item, i) => (
        <li key={i} className="flex flex-col gap-1.5 border-b border-border py-2.5 text-sm last:border-b-0">
          <span className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-foreground">{item.label}</span>
            <span className="shrink-0 tabular-nums">
              {item.sub && <span className="mr-2 text-xs text-muted-foreground">{item.sub}</span>}
              <span className="font-semibold text-foreground">{item.display}</span>
            </span>
          </span>
          <span className="h-1 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full" style={{ width: `${(item.value / max) * 100}%`, background: color }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** "Tuesday, 7-8pm" for the busiest hour and the busiest day, or null when empty. */
export function busiest(grid: number[][]): { hour: string; day: string } | null {
  let best = { d: -1, h: -1, v: 0 };
  grid.forEach((row, d) => row.forEach((v, h) => { if (v > best.v) best = { d, h, v }; }));
  if (best.d < 0) return null;
  const totals = grid.map((row) => row.reduce((a, b) => a + b, 0));
  const day = totals.indexOf(Math.max(...totals));
  const names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const fmt = (h: number) => (h === 0 ? "12am" : h === 12 ? "12pm" : h < 12 ? `${h}am` : `${h - 12}pm`);
  return { hour: `${names[best.d]}, ${fmt(best.h)} to ${fmt((best.h + 1) % 24)}`, day: names[day] };
}
