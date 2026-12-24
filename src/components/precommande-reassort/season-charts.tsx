"use client";

import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatEuro, formatNumber } from "@/lib/utils";
import { PERIOD_MONTHS, type CumulPoint, type ScCell, type ScSumUnit, type ScUnit } from "@/lib/season-compare";

/**
 * Couleurs des graphiques, clair et sombre. Une saison garde sa couleur quels que soient les
 * filtres : la plus récente est la plus marquée. Le réassort est mis en avant, la précommande en gris.
 */
export const CHART_VARS =
  "[--sc-s0:#0f4a96] [--sc-s1:#2e86e6] [--sc-s2:#84b9f3] [--sc-s3:#a3a3a3] [--sc-pre:#b4b4b4] [--sc-re:#f47230] [--sc-up:#0d9488] [--sc-down:#dc3c3d] [--sc-grid:#e7e7e7] [--sc-axis:#c2c2c2] " +
  "dark:[--sc-s0:#b6d5f8] dark:[--sc-s1:#519ced] dark:[--sc-s2:#1b64be] dark:[--sc-s3:#6b6b6b] dark:[--sc-pre:#6b6b6b] dark:[--sc-re:#e76624] dark:[--sc-grid:#303030] dark:[--sc-axis:#474747]";
/** `age` : 0 pour la saison la plus récente. */
export const seasonColor = (age: number) => `var(--sc-s${Math.min(age, 3)})`;

const TICK = { fontSize: 12, fill: "var(--muted-foreground)" };
const LABEL = { fontSize: 12, fill: "var(--foreground)" };
const compact = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumSignificantDigits: 3 });

export type ValueKind = ScUnit | "points" | "percent";
export function valueTxt(n: number | null, kind: ValueKind, signed = false): string {
  if (n == null) return "—";
  const sign = signed && n > 0 ? "+" : "";
  if (kind === "amount") return sign + formatEuro(n);
  if (kind === "qty") return sign + formatNumber(n);
  if (kind === "price") return `${sign}${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0€`;
  return `${sign}${n.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}\u00a0${kind === "points" ? "pts" : "%"}`;
}
const shortTxt = (n: number, kind: ValueKind, signed = false) =>
  kind === "points" || kind === "percent" || kind === "price"
    ? valueTxt(n, kind, signed)
    : `${signed && n > 0 ? "+" : ""}${compact.format(n)}${kind === "amount" ? "\u00a0€" : ""}`;

function ChartCard({ title, note, legend, height, children }: {
  title: string;
  note?: string;
  legend?: { label: string; color: string }[];
  height: number;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {note && <p className="text-sm text-muted-foreground">{note}</p>}
        {legend && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {legend.map((l) => (
              <span key={l.label} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: l.color }} />
                {l.label}
              </span>
            ))}
          </div>
        )}
      </CardHeader>
      <CardContent>
        <div style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            {children as React.ReactElement}
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

function Tip({ title, lines }: { title: string; lines: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-md border bg-background px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-medium">{title}</div>
      {lines.map((l) => (
        <div key={l.label} className="flex items-center gap-2">
          {l.color && <span className="h-2 w-2 rounded-sm" style={{ background: l.color }} />}
          <span className="text-muted-foreground">{l.label}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums">{l.value}</span>
        </div>
      ))}
    </div>
  );
}

export interface ChartSeason {
  name: string;
  age: number;
}

/** Précommande + réassort, une colonne par saison. */
export function TotalChart({ seasons, totals, unit, note }: { seasons: ChartSeason[]; totals: ScCell[]; unit: ScSumUnit; note?: string }) {
  const data = seasons.map((s, i) => {
    const pre = unit === "qty" ? totals[i].preQty : totals[i].preAmount;
    const re = unit === "qty" ? totals[i].restockQty : totals[i].restockAmount;
    return { name: s.name, pre, re, total: pre + re };
  });
  return (
    <ChartCard
      title={unit === "amount" ? "Chiffre par saison" : "Pièces par saison"}
      note={note}
      legend={[{ label: "Précommande", color: "var(--sc-pre)" }, { label: "Réassort", color: "var(--sc-re)" }]}
      height={280}
    >
      <BarChart data={data} margin={{ top: 24, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--sc-grid)" />
        <XAxis dataKey="name" tick={TICK} tickLine={false} axisLine={{ stroke: "var(--sc-axis)" }} />
        <YAxis tick={TICK} tickLine={false} axisLine={false} width={64} tickFormatter={(v) => shortTxt(v, unit)} />
        <Tooltip
          cursor={{ fill: "var(--muted)", opacity: 0.5 }}
          content={({ active, payload }) => {
            const d = active && payload?.[0]?.payload;
            return d ? (
              <Tip
                title={d.name}
                lines={[
                  { label: "Réassort", value: valueTxt(d.re, unit), color: "var(--sc-re)" },
                  { label: "Précommande", value: valueTxt(d.pre, unit), color: "var(--sc-pre)" },
                  { label: "Total", value: valueTxt(d.total, unit) },
                ]}
              />
            ) : null;
          }}
        />
        <Bar dataKey="pre" stackId="t" fill="var(--sc-pre)" maxBarSize={56} isAnimationActive={false} />
        <Bar dataKey="re" stackId="t" fill="var(--sc-re)" stroke="var(--card)" strokeWidth={2} radius={[5, 5, 0, 0]} maxBarSize={56} isAnimationActive={false}>
          <LabelList dataKey="total" position="top" style={{ ...LABEL, fontWeight: 600 }} formatter={(v) => shortTxt(Number(v), unit)} />
        </Bar>
      </BarChart>
    </ChartCard>
  );
}

/** Réassort cumulé au fil de la période, une courbe par saison. */
export function CumulChart({ seasons, points, type, unit }: { seasons: ChartSeason[]; points: CumulPoint[]; type: string; unit: ScSumUnit }) {
  const months = PERIOD_MONTHS[type];
  const data = points.map((p) => ({ x: p.x, day: p.day, ...Object.fromEntries(p.values.map((v, i) => [`s${i}`, v])) }));
  return (
    <ChartCard
      title="Réassort cumulé au fil de la période"
      note="Une courbe sous les autres au même jour : la saison est en retard."
      legend={seasons.map((s) => ({ label: s.name, color: seasonColor(s.age) }))}
      height={280}
    >
      <LineChart data={data} margin={{ top: 8, right: 12, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--sc-grid)" />
        <XAxis
          dataKey="x"
          type="number"
          domain={[0, 6]}
          ticks={[0, 1, 2, 3, 4, 5]}
          tickFormatter={(m) => months[m]}
          tick={TICK}
          tickLine={false}
          axisLine={{ stroke: "var(--sc-axis)" }}
        />
        <YAxis tick={TICK} tickLine={false} axisLine={false} width={64} tickFormatter={(v) => shortTxt(v, unit)} />
        <Tooltip
          cursor={{ stroke: "var(--sc-axis)" }}
          content={({ active, payload }) => {
            const d = active && payload?.[0]?.payload;
            return d ? (
              <Tip
                title={`Au ${d.day % 100} ${months[Math.floor(d.day / 100)]}`}
                lines={seasons.map((s, i) => ({ label: s.name, value: valueTxt(d[`s${i}`], unit), color: seasonColor(s.age) }))}
              />
            ) : null;
          }}
        />
        {seasons.map((s, i) => (
          <Line
            key={s.name}
            dataKey={`s${i}`}
            stroke={seasonColor(s.age)}
            strokeWidth={s.age === 0 ? 3 : 2}
            dot={false}
            activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ChartCard>
  );
}

const cut = (s: string) => (s.length > 24 ? `${s.slice(0, 23)}…` : s);

/** Barres côte à côte : une par saison, pour les principales lignes. */
export function GroupedChart({ title, note, seasons, rows, kind }: {
  title: string;
  note?: string;
  seasons: ChartSeason[];
  rows: { name: string; values: (number | null)[] }[];
  kind: ValueKind;
}) {
  const data = rows.map((r) => ({ name: r.name, ...Object.fromEntries(r.values.map((v, i) => [`s${i}`, v])) }));
  return (
    <ChartCard
      title={title}
      note={note}
      legend={seasons.map((s) => ({ label: s.name, color: seasonColor(s.age) }))}
      height={Math.max(160, rows.length * (seasons.length * 12 + 16) + 30)}
    >
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }} barGap={2} barCategoryGap={8}>
        <CartesianGrid horizontal={false} stroke="var(--sc-grid)" />
        <XAxis type="number" tick={TICK} tickLine={false} axisLine={false} tickFormatter={(v) => shortTxt(v, kind)} />
        <YAxis type="category" dataKey="name" width={150} interval={0} tick={TICK} tickFormatter={cut} tickLine={false} axisLine={{ stroke: "var(--sc-axis)" }} />
        <Tooltip
          cursor={{ fill: "var(--muted)", opacity: 0.5 }}
          content={({ active, payload }) => {
            const d = active && payload?.[0]?.payload;
            return d ? (
              <Tip title={d.name} lines={seasons.map((s, i) => ({ label: s.name, value: valueTxt(d[`s${i}`], kind), color: seasonColor(s.age) }))} />
            ) : null;
          }}
        />
        {seasons.map((s, i) => (
          <Bar key={s.name} dataKey={`s${i}`} fill={seasonColor(s.age)} radius={[0, 4, 4, 0]} maxBarSize={14} isAnimationActive={false} />
        ))}
      </BarChart>
    </ChartCard>
  );
}

/** Ce qui monte et ce qui baisse, de part et d'autre de zéro. */
export function ChangeChart({ title, note, rows, kind }: {
  title: string;
  note?: string;
  rows: { name: string; diff: number; detail: string }[];
  kind: ValueKind;
}) {
  // Place pour les valeurs au bout des barres, des deux côtés.
  const min = Math.min(0, ...rows.map((r) => r.diff));
  const max = Math.max(0, ...rows.map((r) => r.diff));
  const room = (max - min || 1) * 0.22;
  return (
    <ChartCard title={title} note={note} height={Math.max(160, rows.length * 44 + 10)}>
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 8, left: 0, bottom: 0 }}>
        <XAxis type="number" hide domain={[min < 0 ? min - room : 0, max > 0 ? max + room : 0]} />
        <YAxis type="category" dataKey="name" width={150} interval={0} tick={TICK} tickFormatter={cut} tickLine={false} axisLine={false} />
        <Tooltip
          cursor={{ fill: "var(--muted)", opacity: 0.5 }}
          content={({ active, payload }) => {
            const d = active && payload?.[0]?.payload;
            return d ? <Tip title={d.name} lines={[{ label: "Évolution", value: valueTxt(d.diff, kind, true) }, { label: "Détail", value: d.detail }]} /> : null;
          }}
        />
        <ReferenceLine x={0} stroke="var(--sc-axis)" />
        <Bar dataKey="diff" radius={4} maxBarSize={18} isAnimationActive={false}>
          {rows.map((r) => (
            <Cell key={r.name} fill={r.diff < 0 ? "var(--sc-down)" : "var(--sc-up)"} />
          ))}
          <LabelList
            dataKey="diff"
            content={(p) => {
              const v = Number(p.value);
              const x = Number(p.x);
              const w = Number(p.width);
              // Recharts donne une largeur négative aux barres qui partent vers la gauche.
              const tip = v < 0 ? Math.min(x, x + w) - 6 : Math.max(x, x + w) + 6;
              return (
                <text x={tip} y={Number(p.y) + Number(p.height) / 2} dy="0.35em" textAnchor={v < 0 ? "end" : "start"} style={LABEL}>
                  {shortTxt(v, kind, true)}
                </text>
              );
            }}
          />
        </Bar>
      </BarChart>
    </ChartCard>
  );
}
