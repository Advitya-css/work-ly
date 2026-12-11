/**
 * The admin page's charts: plain SVG and HTML drawn on the server, no
 * chart library. Dark surface only (admin is always dark). Colours are the
 * validated dark categorical steps: blue for people and time, orange for
 * Pro clicks. Every mark carries a <title>, so hovering shows its value.
 */

import type { ReactNode } from "react";

export const BLUE = "#338ced";
export const ORANGE = "#e76624";

const short = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** A small line under a headline number. */
export function Spark({ values, color = BLUE, label }: { values: number[]; color?: string; label: string }) {
  const max = Math.max(1, ...values);
  const w = 120;
  const h = 32;
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 2 - (v / max) * (h - 6)).toFixed(1)}`);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-8 w-full" preserveAspectRatio="none" role="img" aria-label={label}>
      <polygon points={`0,${h} ${pts.join(" ")} ${w},${h}`} fill={color} opacity={0.14} />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

/** One bar per day, oldest left. */
export function DailyBars({
  data,
  color = BLUE,
  format = (n: number) => String(n),
  label,
}: {
  data: { day: string; value: number }[];
  color?: string;
  format?: (n: number) => string;
  label: string;
}) {
  const W = 600;
  const H = 150;
  const top = 14;
  const bottom = 22;
  const max = Math.max(1, ...data.map((d) => d.value));
  const slot = W / Math.max(1, data.length);
  const bar = Math.max(2, slot - 2);
  const plot = H - top - bottom;
  const ticks = [0, Math.floor((data.length - 1) / 2), data.length - 1].filter((v, i, a) => a.indexOf(v) === i && data[v]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
      <line x1={0} x2={W} y1={top} y2={top} stroke="#27272a" strokeDasharray="2 4" />
      <text x={W} y={top - 4} textAnchor="end" fill="#71717a" fontSize={11}>
        {format(max)}
      </text>
      {data.map((d, i) => {
        const h = d.value > 0 ? Math.max(3, (d.value / max) * plot) : 0;
        const x = i * slot + (slot - bar) / 2;
        const y = top + plot - h;
        const r = Math.min(4, bar / 2, h);
        return (
          <g key={d.day}>
            <rect x={i * slot} y={top} width={slot} height={plot} fill="transparent">
              <title>{`${short(d.day)}: ${format(d.value)}`}</title>
            </rect>
            {h > 0 && (
              <path
                d={`M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + bar - r} Q${x + bar},${y} ${x + bar},${y + r} V${y + h} Z`}
                fill={color}
                pointerEvents="none"
              />
            )}
          </g>
        );
      })}
      <line x1={0} x2={W} y1={top + plot} y2={top + plot} stroke="#3f3f46" />
      {ticks.map((i) => (
        <text key={i} x={i * slot + slot / 2} y={H - 6} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"} fill="#71717a" fontSize={11}>
          {short(data[i].day)}
        </text>
      ))}
    </svg>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Sequential blue, dark mode: near the surface for little, full blue for most. */
const RAMP = ["#1c2533", "#173a63", "#1757ac", "#2370cd", "#338ced", "#6aabf1"];

/** Active time by weekday and hour, in each person's own time. */
export function HeatGrid({ grid, label }: { grid: number[][]; label: string }) {
  const max = Math.max(1, ...grid.flat());
  const cell = 22;
  const gap = 3;
  const left = 34;
  const W = left + 24 * (cell + gap);
  const H = 7 * (cell + gap) + 18;
  const stepOf = (v: number) => (v <= 0 ? -1 : Math.min(RAMP.length - 1, Math.floor((v / max) * RAMP.length)));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[520px]" style={{ maxWidth: W * 1.3 }} role="img" aria-label={label}>
      {grid.map((row, d) => (
        <g key={d}>
          <text x={0} y={d * (cell + gap) + cell / 2 + 4} fill="#71717a" fontSize={11}>
            {DAYS[d]}
          </text>
          {row.map((v, h) => {
            const s = stepOf(v);
            return (
              <rect key={h} x={left + h * (cell + gap)} y={d * (cell + gap)} width={cell} height={cell} rx={4} fill={s < 0 ? "#18181b" : RAMP[s]}>
                <title>{`${DAYS[d]} ${String(h).padStart(2, "0")}:00 - ${Math.round(v / 60)} min`}</title>
              </rect>
            );
          })}
        </g>
      ))}
      {[0, 6, 12, 18, 23].map((h) => (
        <text key={h} x={left + h * (cell + gap) + cell / 2} y={H - 2} textAnchor="middle" fill="#71717a" fontSize={11}>
          {h === 0 ? "12am" : h === 12 ? "12pm" : h < 12 ? `${h}am` : `${h - 12}pm`}
        </text>
      ))}
    </svg>
  );
}

/** Steps from sign-up to paying: each bar against the first, with the step-to-step rate. */
export function FunnelBars({ steps }: { steps: { label: string; value: number }[] }) {
  const first = Math.max(1, steps[0]?.value ?? 1);
  return (
    <ol className="flex flex-col gap-3">
      {steps.map((s, i) => {
        const prev = i > 0 ? steps[i - 1].value : null;
        const rate = prev && s.value <= prev ? Math.round((s.value / prev) * 100) : null;
        return (
          <li key={s.label} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
            <span className="truncate text-zinc-300">{s.label}</span>
            <span className="h-7 overflow-hidden rounded-md bg-zinc-800/60" title={`${s.label}: ${s.value}`}>
              <span className="block h-full rounded-md" style={{ width: `${Math.max(s.value > 0 ? 2 : 0, (s.value / first) * 100)}%`, background: BLUE, opacity: 1 - i * 0.12 }} />
            </span>
            <span className="w-24 text-right tabular-nums">
              <span className="font-semibold text-white">{s.value.toLocaleString("en-US")}</span>
              {rate != null && <span className="ml-1.5 text-xs text-zinc-500">{rate}%</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A ranked list with a bar behind each value. */
export function BarList({ items, color = BLUE }: { items: { label: ReactNode; value: number; display: string; sub?: string }[]; color?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((item, i) => (
        <li key={i} className="relative overflow-hidden rounded-md px-3 py-2 text-sm">
          <span aria-hidden className="absolute inset-y-0 left-0 rounded-md" style={{ width: `${(item.value / max) * 100}%`, background: color, opacity: 0.16 }} />
          <span className="relative flex items-center justify-between gap-3">
            <span className="min-w-0 truncate text-zinc-200">{item.label}</span>
            <span className="shrink-0 tabular-nums text-zinc-300">
              <span className="font-medium text-white">{item.display}</span>
              {item.sub && <span className="ml-2 text-xs text-zinc-500">{item.sub}</span>}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
