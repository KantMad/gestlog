// Document pour la direction (bouton de l'onglet « Comparer les saisons ») — PUR, testé.
// Produit une page HTML autonome, à enregistrer en PDF. Les chiffres viennent de
// season-report-figures.ts ; les phrases dépendent des chiffres : une conclusion n'est écrite
// que si sa condition est vraie, et aucune cause n'est affirmée (les données n'en disent rien).

import type { NextSeason, ScData } from "@/lib/season-compare-db";
import { cumulativeRestock, PERIOD_MONTHS, productFilter, scValue, type ScCell } from "@/lib/season-compare";
import {
  FULL_SCOPE,
  isSeparate,
  pct,
  reportFigures,
  scopeParts,
  SEPARATE_BRAND,
  splitsBrand,
  type NamedCells,
  type ReportFigures,
  type ReportScope,
} from "@/lib/season-report-figures";

export interface ReportInput {
  today: string; // AAAA-MM-JJ
  winter: ScData;
  summer: ScData;
  next: NextSeason | null;
}

/** Mots qui changent quand le document est filtré. */
interface Words {
  filtered: boolean;
  what: string; // « MCS », ou ce qui est filtré
  goods: string; // « Collections MCS », ou « Uniquement … »
}
function wordsOf(scope: ReportScope): Words {
  const list = [scope.subCategory || scope.category, scope.search.trim(), scope.families.join(", ")].filter(Boolean);
  if (!list.length) return { filtered: false, what: "MCS", goods: "Collections MCS" };
  const what = `« ${esc(list.join(" · "))} »`;
  return { filtered: true, what, goods: `Uniquement ${what}` };
}
const LEVEL_TXT = {
  category: { head: "Catégorie", title: "catégorie par catégorie" },
  subCategory: { head: "Sous-catégorie", title: "sous-catégorie par sous-catégorie" },
  product: { head: "Produit", title: "les principaux produits" },
};
const MAX_BREAKDOWN = 11; // lignes par tableau : les deux doivent tenir sur une page A4

const NB = "\u00a0";
const STABLE = 2; // en % : en dessous, on parle de stabilité
const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "’");
const spaced = (s: string) => s.replace(/[\u202f\u00a0 ]/g, NB);
const num = (n: number) => spaced(Math.round(n).toLocaleString("fr-FR")).replace("-", "−");
/** Euros arrondis au millier ; en dessous de 1 000 €, à l'euro. */
const eur = (n: number) => num(Math.abs(n) < 1000 ? n : Math.round(n / 1000) * 1000) + NB + "€";
const dec = (n: number, d: number) => spaced(n.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const price = (n: number) => dec(n, 2) + NB + "€";
const size = (n: number, d = 0) => dec(Math.abs(n), d) + NB + "%";
const signed = (n: number, d = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${size(n, d)}`;
const ratio = (a: number, b: number) => (b > 0 ? a / b : 0);
const plural = (n: number, one: string, many: string) => `${num(n)} ${n > 1 ? many : one}`;

/** « AH26 » → « Hiver 26 ». */
const seasonName = (code: string) => `${code.startsWith("AH") ? "Hiver" : "Été"} ${code.slice(2)}`;
const theSeason = (code: string) => `l’${seasonName(code).toLowerCase()}`;
const ofSeason = (code: string) => `de ${theSeason(code)}`;
const dayTxt = (type: string, day: number) => `${day % 100 === 1 ? "1er" : day % 100} ${LONG_MONTHS[type][Math.floor(day / 100)]}`;
const LONG_MONTHS: Record<string, string[]> = {
  AH: ["août", "septembre", "octobre", "novembre", "décembre", "janvier"],
  PE: ["février", "mars", "avril", "mai", "juin", "juillet"],
};
const PERIOD: Record<string, string> = { AH: "du 1er août au 31 janvier", PE: "du 1er février au 31 juillet" };

function change(a: number, b: number): string {
  const p = pct(a, b);
  if (p == null) return `<span class="mut">${b ? "nouveau" : "—"}</span>`;
  if (!b) return `<span class="dn">arrêté</span>`;
  if (p > 200) return `<span class="up">▲ ×${NB}${spaced((b / a).toLocaleString("fr-FR", { maximumFractionDigits: 1 }))}</span>`;
  return Math.abs(p) < 0.05 ? `<span class="mut">=</span>` : `<span class="${p > 0 ? "up" : "dn"}">${p > 0 ? "▲" : "▼"} ${signed(p)}</span>`;
}

const TAG = { pre: `<span class="tag tp">PRÉCOMMANDE</span>`, re: `<span class="tag tr">RÉASSORT</span>` };
const BLUE = ["#b9d3ee", "#6fa3d8", "#1f5fa8"];
const ORANGE = ["#f8cfae", "#f1a367", "#d9691c"];
const shades = (all: string[], n: number) => all.slice(-n);

const say = (text: string) => (text ? `<div class="say"><b>Ce qu’il faut retenir</b>${text}</div>` : "");

interface Line {
  name: string;
  hint?: string;
  values: number[];
  format: (n: number) => string;
  sub?: boolean;
}

const evolutionHeads = (codes: string[]) => {
  const n = codes.map((c) => c.slice(2));
  const l = n.length - 1;
  return l === 1 ? ["Évolution"] : [`${n[l]} / ${n[l - 1]}`, `${n[l]} / ${n[0]}`];
};

function table(kind: "pre" | "re", codes: string[], lines: Line[]): string {
  const l = codes.length - 1;
  return `<table class="${kind}"><thead><tr><th></th>${codes.map((c) => `<th>${seasonName(c)}</th>`).join("")}${evolutionHeads(codes)
    .map((h) => `<th>${h}</th>`)
    .join("")}</tr></thead><tbody>${lines
    .map(
      (r) =>
        `<tr class="${r.sub ? "sub" : ""}"><td><b>${esc(r.name)}</b>${r.hint ? `<small>${esc(r.hint)}</small>` : ""}</td>${r.values
          .map((v, i) => `<td class="${i === l ? "cur" : ""}">${v ? r.format(v) : "—"}</td>`)
          .join("")}<td>${change(r.values[l - 1], r.values[l])}</td>${l > 1 ? `<td>${change(r.values[0], r.values[l])}</td>` : ""}</tr>`
    )
    .join("")}</tbody></table>`;
}

function categoryTable(f: ReportFigures, kind: "pre" | "re"): string {
  const amount = kind === "pre" ? "preAmount" : "restockAmount";
  const qty = kind === "pre" ? "preQty" : "restockQty";
  const l = f.names.length - 1;
  const all = f.breakdown
    .filter((r) => r.cells[l][amount] > 0 || r.cells[l - 1][amount] > 0)
    .sort((a, b) => b.cells[l][amount] - a.cells[l][amount] || b.cells[l - 1][amount] - a.cells[l - 1][amount]);
  const rows = all.slice(0, MAX_BREAKDOWN);
  if (!rows.length) return `<p>Aucune commande pour le moment.</p>`;
  const part = (r: NamedCells, key: typeof amount | typeof qty, format: (n: number) => string) =>
    r.cells.map((c, i) => `<td class="${i === l ? "cur" : ""}">${c[key] ? format(c[key]) : "—"}</td>`).join("") +
    `<td>${change(r.cells[l - 1][key], r.cells[l][key])}</td>`;
  const heads = f.names.map((n) => `<th>${seasonName(n)}</th>`).join("") + `<th>${evolutionHeads(f.names)[0]}</th>`;
  const span = f.names.length + 1;
  return `<table class="${kind} cat"><thead><tr><th rowspan="2">${LEVEL_TXT[f.level].head}</th><th colspan="${span}" class="g">Montant</th><th colspan="${span}" class="g">Pièces</th></tr><tr>${heads}${heads}</tr></thead><tbody>${rows
    .map((r) => `<tr><td><b>${esc(r.name)}</b></td>${part(r, amount, eur)}${part(r, qty, num)}</tr>`)
    .join("")}</tbody></table>${all.length > rows.length ? `<p class="note">Les ${MAX_BREAKDOWN} plus gros montants, sur ${num(all.length)}.</p>` : ""}`;
}

function bars(title: string, values: number[], codes: string[], colors: string[]): string {
  const [W, H, B] = [320, 130, 56];
  const max = Math.max(...values, 1);
  const step = W / values.length;
  const c = shades(colors, values.length);
  return `<figure><figcaption>${title}</figcaption><svg viewBox="0 0 ${W} ${H + 42}">${values
    .map((v, i) => {
      const h = (v / max) * H;
      const x = step * i + (step - B) / 2;
      const y = 18 + H - h;
      return `<rect x="${x}" y="${y}" width="${B}" height="${h}" rx="3" fill="${c[i]}"/><text x="${x + B / 2}" y="${y - 6}" class="v">${eur(v)}</text><text x="${x + B / 2}" y="${H + 35}" class="a">${seasonName(codes[i])}</text>`;
    })
    .join("")}<line x1="0" x2="${W}" y1="${18 + H}" y2="${18 + H}" stroke="#bbb"/></svg></figure>`;
}

/** Graduation ronde juste au-dessus du maximum, en 3 pas. */
function niceStep(max: number): number {
  const raw = Math.max(max, 1) / 3;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].map((m) => m * p).find((s) => s >= raw)!;
}

function curve(d: ScData, f: ReportFigures): string {
  // Toute la période pour les saisons finies : la suite des anciennes courbes aide à se situer.
  const l = f.names.length - 1;
  const pts = cumulativeRestock(f.fullLines, f.indexes, d.type, "amount", f.names.map((_, i) => (i === l && f.inProgress ? f.untilDay : null)));
  const [W, H, L, R] = [680, 180, 70, 74];
  const step = niceStep(Math.max(...pts.flatMap((p) => p.values.map((v) => v ?? 0))));
  const X = (x: number) => L + (x / 6) * (W - L - R);
  const Y = (v: number) => 10 + H - (v / (3 * step)) * H;
  const colors = shades(ORANGE, f.names.length);
  // Étiquettes de fin de courbe : écartées si elles se touchent.
  const ends = f.names.map((n, i) => {
    const e = pts.filter((p) => p.values[i] != null).at(-1);
    return { i, n, x: X(e?.x ?? 0) + 6, y: Y(e?.values[i] ?? 0) + 4 };
  });
  for (const [k, e] of [...ends].sort((a, b) => a.y - b.y).entries()) {
    const above = [...ends].sort((a, b) => a.y - b.y)[k - 1];
    if (above && Math.abs(above.x - e.x) < 60 && e.y - above.y < 14) e.y = above.y + 14;
  }
  return `<figure><figcaption>Réassort cumulé, jour après jour</figcaption><svg viewBox="0 0 ${W} ${H + 36}">${[0, 1, 2, 3]
    .map((k) => `<line x1="${L}" x2="${W - R}" y1="${Y(k * step)}" y2="${Y(k * step)}" stroke="#e5e5e5"/><text x="${L - 6}" y="${Y(k * step) + 4}" class="a e">${num(k * step)} €</text>`)
    .join("")}${PERIOD_MONTHS[d.type].map((m, i) => `<text x="${X(i + 0.5)}" y="${H + 28}" class="a">${m}</text>`).join("")}${f.names
    .map((_, i) => {
      const path = pts
        .filter((p) => p.values[i] != null)
        .map((p, k) => `${k ? "L" : "M"}${X(p.x).toFixed(1)},${Y(p.values[i]!).toFixed(1)}`)
        .join("");
      return path ? `<path d="${path}" fill="none" stroke="${colors[i]}" stroke-width="${i === l ? 3.5 : 2.2}" stroke-linejoin="round"/>` : "";
    })
    .join("")}${ends.map((e) => `<text x="${e.x}" y="${e.y}" class="l">${seasonName(e.n)}</text>`).join("")}</svg></figure>
  <p class="note">Chaque courbe additionne les réassorts depuis le début de la période. Plus basse qu’une autre au même jour : la saison est en retard.</p>`;
}

function bridgeChart(f: ReportFigures): string {
  const l = f.names.length - 1;
  const b = f.bridge;
  const steps: { a: string; b: string; v: number; total?: boolean }[] = [
    { a: seasonName(f.names[l - 1]), b: "", v: f.total[l - 1].preAmount, total: true },
    { a: "Clients", b: "fidèles", v: b.loyal.diff },
    { a: "Clients", b: "partis", v: -b.lost.amount },
    { a: "Nouveaux", b: "clients", v: b.fresh.amount },
    ...b.chains.map((c) => ({ a: c.label, b: "", v: c.diff })),
    ...(b.brand ? [{ a: "Territoire", b: "d’homme", v: b.brand }] : []),
    { a: seasonName(f.names[l]), b: "", v: f.total[l].preAmount, total: true },
  ];
  const levels: number[] = [];
  let run = 0;
  for (const s of steps) levels.push((run = s.total ? s.v : run + s.v));
  const lo = Math.max(0, Math.min(...levels) * 0.8);
  const hi = Math.max(...levels, lo + 1);
  const [W, H, B] = [680, 185, 62];
  const step = W / steps.length;
  const Y = (v: number) => 24 + H - ((v - lo) / (hi - lo)) * H;
  return `<figure><figcaption>De la précommande ${ofSeason(f.names[l - 1])} à celle ${ofSeason(f.names[l])}</figcaption><svg viewBox="0 0 ${W} ${H + 66}">${steps
    .map((s, i) => {
      const from = s.total ? lo : levels[i - 1];
      const top = Y(Math.max(from, levels[i]));
      const x = step * i + (step - B) / 2;
      const color = s.total ? (i ? BLUE[2] : BLUE[1]) : s.v < 0 ? "#c8373a" : "#17806f";
      const label = `${s.total ? "" : s.v > 0 ? "+" : "−"}${num(Math.abs(s.v) / 1000)} k€`;
      return `<rect x="${x}" y="${top}" width="${B}" height="${Math.max(1, Y(Math.min(from, levels[i])) - top)}" rx="3" fill="${color}"/><text x="${x + B / 2}" y="${top - 6}" class="v">${label}</text><text x="${x + B / 2}" y="${H + 42}" class="a">${esc(s.a)}</text><text x="${x + B / 2}" y="${H + 56}" class="a">${s.b}</text>`;
    })
    .join("")}</svg><p class="note">k€ = milliers d’euros. En rouge, ce qui fait baisser ; en vert, ce qui fait monter. L’échelle ne part pas de zéro, pour que les écarts soient visibles.</p></figure>`;
}

/** « sans Territoire d'homme ni BHV », ou vide s'il n'y a rien à isoler. */
function without(f: ReportFigures): string {
  const l = f.names.length - 1;
  const list = [...(f.brand[l].preAmount || f.brand[l - 1].preAmount ? ["Territoire d’homme"] : []), ...f.chains.map((c) => esc(c.label))];
  return list.length ? `sans ${list.join(" ni ")}` : "";
}

const last2 = (f: ReportFigures, cells: ScCell[], key: keyof ScCell): [number, number] => [
  cells[f.names.length - 2][key],
  cells[f.names.length - 1][key],
];
const trend = (p: number | null) => (p == null ? "" : p > STABLE ? "monte" : p < -STABLE ? "baisse" : "est stable");

function preorderTitle(f: ReportFigures): string {
  const all = trend(pct(...last2(f, f.total, "preAmount")));
  const core = trend(pct(...last2(f, f.core, "preAmount")));
  return all !== core && core === "baisse" ? `la précommande ${all}, mais pas nos boutiques habituelles` : `la précommande ${all || "démarre"}`;
}

function preorderPage(f: ReportFigures, words: Words): string {
  const l = f.names.length - 1;
  const w = without(f);
  const core = pct(...last2(f, f.core, "preAmount"));
  const coreQty = pct(...last2(f, f.core, "preQty"));
  const shops = (c: ScCell[]) => c.map((x) => (x.preAmount ? x.clients : 0));
  const euros = (c: ScCell[]) => c.map((x) => x.preAmount);
  return `${TAG.pre}<h2>${seasonName(f.names[l])} : ${preorderTitle(f)}</h2>
${table("pre", f.names, [
  { name: "Montant total", hint: "Tout ce que les boutiques ont commandé avant la saison.", values: euros(f.total), format: eur },
  ...(w ? [
    ...(f.brand.some((c) => c.preAmount) ? [{ name: `dont ${SEPARATE_BRAND}`, hint: "Marque présentée à part de MCS.", values: euros(f.brand), format: eur, sub: true }] : []),
    ...f.chains.map((c) => ({ name: `dont ${c.label}`, hint: `${plural(shops(c.cells)[l], "magasin", "magasins")}, contre ${num(shops(c.cells)[l - 1])} la saison précédente.`, values: euros(c.cells), format: eur, sub: true })),
    { name: "dont toutes les autres boutiques", hint: words.filtered ? "Nos boutiques habituelles : c’est le chiffre à surveiller." : "Notre activité MCS habituelle : c’est le chiffre à surveiller.", values: euros(f.core), format: eur, sub: true },
  ] : []),
  { name: "Pièces", hint: "Nombre total de vêtements et accessoires commandés.", values: f.total.map((c) => c.preQty), format: num },
  ...(w ? [{ name: "Pièces des autres boutiques", hint: `${w[0].toUpperCase()}${w.slice(1)}.`, values: f.core.map((c) => c.preQty), format: num, sub: true }] : []),
  { name: "Prix moyen d’une pièce", hint: "Montant total divisé par le nombre de pièces.", values: f.total.map((c) => ratio(c.preAmount, c.preQty)), format: price },
  { name: "Boutiques ayant précommandé", hint: "Chaque magasin compte pour un.", values: f.preShops, format: num },
])}
<div class="two">${bars("Précommande totale", euros(f.total), f.names, BLUE)}${w ? bars(`${w[0].toUpperCase()}${w.slice(1)}`, euros(f.core), f.names, BLUE) : ""}</div>
${core == null || coreQty == null ? "" : say(
  `Entre ${theSeason(f.names[l - 1])} et ${theSeason(f.names[l])}, ${w ? "nos boutiques habituelles passent" : "la précommande passe"} de ${eur(f.core[l - 1].preAmount)} à ${eur(f.core[l].preAmount)}, soit <b>${signed(core)}</b>. En pièces : <b>${signed(coreQty)}</b>.${
    l > 1 && f.core[0].preAmount ? ` Depuis ${theSeason(f.names[0])}, l’évolution est de <b>${signed(pct(f.core[0].preAmount, f.core[l].preAmount)!)}</b>.` : ""
  }`
)}`;
}

function bridgePage(f: ReportFigures, words: Words): string {
  const b = f.bridge;
  const l = f.names.length - 1;
  const top = [...f.families].filter((x) => x.amounts[l - 1] && x.amounts[l]).map((x) => ({ ...x, diff: x.amounts[l] - x.amounts[l - 1] })).sort((x, y) => x.diff - y.diff)[0];
  return `${TAG.pre}<h2>${seasonName(f.names[l])} : d’où vient la différence</h2><p class="lead">On part de la saison précédente à gauche, on ajoute et on retire, et on arrive à la dernière saison à droite.</p>
${bridgeChart(f)}
<dl><dt>Clients fidèles : ${b.loyal.diff > 0 ? "+" : ""}${eur(b.loyal.diff)}</dt><dd>${plural(b.loyal.shops, "boutique a commandé", "boutiques ont commandé")} les deux saisons, et ${num(b.loyal.down)} ont baissé.${b.loyal.brandAmount ? ` Ces mêmes boutiques ont acheté ${eur(b.loyal.brandAmount)} de Territoire d’homme : une partie a peut-être remplacé du MCS.` : ""}</dd>
<dt>Clients partis : ${eur(-b.lost.amount)}</dt><dd>${plural(b.lost.shops, "boutique avait commandé", "boutiques avaient commandé")} la saison précédente, et rien en ${words.what} cette fois.${words.filtered ? " Elles achètent peut-être toujours d’autres produits." : ""}</dd>
<dt>Nouveaux clients : +${eur(b.fresh.amount)}</dt><dd>${plural(b.fresh.shops, "boutique", "boutiques")}. Certaines étaient peut-être déjà clientes sous un autre nom ou un autre compte.</dd></dl>
<h3>La même précommande, par catalogue</h3>
${table("pre", f.names, f.families.map((x) => ({ name: x.name, values: x.amounts, format: eur })))}
${top && top.diff < 0 ? say(`Le catalogue qui recule le plus est <b>${esc(top.name)}</b> : ${eur(top.diff)} sur un an (${signed(pct(top.amounts[l - 1], top.amounts[l])!)}).`) : ""}`;
}

function restockPage(d: ScData, f: ReportFigures): string {
  const l = f.names.length - 1;
  const euros = f.total.map((c) => c.restockAmount);
  const p = pct(euros[l - 1], euros[l]);
  const g = f.groupOrder;
  const until = f.untilDay != null && f.inProgress ? dayTxt(f.type, f.untilDay) : "";
  return `${TAG.re}<h2>${seasonName(f.names[l])} : le réassort ${trend(p) || "démarre"}</h2><p class="lead">${until ? `Toutes les saisons sont arrêtées au ${until}, pour être comparables.` : `Les saisons sont terminées : les chiffres sont complets.`}</p>
${table("re", f.names, [
  { name: "Montant", hint: `Commandé en cours de saison (${PERIOD[f.type]}).`, values: euros, format: eur },
  { name: "Pièces", hint: "Nombre de pièces prises en réassort.", values: f.total.map((c) => c.restockQty), format: num },
  { name: "Prix moyen d’une pièce", values: f.total.map((c) => ratio(c.restockAmount, c.restockQty)), format: price },
  { name: "Boutiques ayant fait du réassort", hint: `Sur ${plural(f.total[l].clients, "boutique cliente", "boutiques clientes")} cette saison.`, values: f.restockShops, format: num },
])}
<table class="re"><thead><tr><th></th>${f.names.map((n) => `<th>${seasonName(n)}</th>`).join("")}</tr></thead><tbody><tr><td><b>Réassort pour 100 € de précommande</b><small>Plus c’est haut, mieux la collection se revend.</small></td>${f.total
    .map((c, i) => `<td class="${i === l ? "cur" : ""}">${c.preAmount ? `${dec((c.restockAmount / c.preAmount) * 100, 1)}${NB}€` : "—"}</td>`)
    .join("")}</tr></tbody></table>
${curve(d, f)}
${g?.missing ? `<div class="warn"><b>La commande groupée des magasins ${esc(g.chain)} manque.</b> La saison précédente, ${num(g.previous.shops)} magasins ont commandé le même jour, le ${dayTxt(f.type, g.previous.day)}, pour ${eur(g.previous.amount)}. Rien de comparable cette saison${until ? " pour l’instant" : ""}.${g.restockChangeWithout != null ? ` Sans cette commande, le réassort serait à <b>${signed(g.restockChangeWithout)}</b> sur un an.` : ""}</div>` : ""}
${p == null ? "" : say(`Sur un an, le réassort est à <b>${signed(p)}</b>${l > 1 && euros[0] ? `, et à <b>${signed(pct(euros[0], euros[l])!)}</b> par rapport à ${theSeason(f.names[0])}` : ""}. ${num(f.restockShops[l])} boutiques en ont fait, contre ${num(f.restockShops[l - 1])} la saison précédente.`)}`;
}

/** Catégorie qui perd le plus en précommande, et celle qui gagne le plus en réassort. */
function categoryFacts(f: ReportFigures) {
  const l = f.names.length - 1;
  // Les produits changent chaque saison : leur évolution ne dit rien.
  const rows = (f.level === "product" ? [] : f.breakdown).map((r) => {
    const [a, b] = [r.cells[l - 1], r.cells[l]];
    return { name: r.name, pre: [a.preAmount, b.preAmount], re: [a.restockAmount, b.restockAmount] };
  });
  const diff = (x: number[]) => x[1] - x[0];
  const worst = [...rows].sort((a, b) => diff(a.pre) - diff(b.pre))[0];
  const best = [...rows].sort((a, b) => diff(b.re) - diff(a.re))[0];
  return {
    worst: worst && diff(worst.pre) < 0 ? { ...worst, diff: diff(worst.pre) } : null,
    best: best && diff(best.re) > 0 ? { ...best, diff: diff(best.re) } : null,
  };
}

function categoryPage(f: ReportFigures, words: Words): string {
  const { worst, best } = categoryFacts(f);
  const l = f.names.length - 1;
  const reworst = worst && pct(worst.re[0], worst.re[1]);
  const text = [
    worst &&
      `<b>${esc(worst.name)}</b> perd le plus en précommande : ${eur(worst.diff)} sur un an (${signed(pct(worst.pre[0], worst.pre[1])!, 0)}).${reworst == null ? "" : ` Son réassort est à ${signed(reworst, 0)}.`}`,
    best &&
      `<b>${esc(best.name)}</b> progresse le plus en réassort : +${eur(best.diff)}${pct(best.re[0], best.re[1]) == null ? "" : ` (${signed(pct(best.re[0], best.re[1])!, 0)})`}.`,
  ].filter(Boolean).join(" ");
  return `<h2>${seasonName(f.names[l])} : ${LEVEL_TXT[f.level].title}</h2><p class="lead">${f.brand.some((c) => c.preAmount) ? `${words.goods}, sans Territoire d’homme, pour comparer la même chose d’une saison à l’autre.` : words.filtered ? `${words.goods}, du plus gros montant au plus petit.` : "Du plus gros montant au plus petit."}${f.level === "product" ? " Beaucoup de produits changent chaque saison : « nouveau » et « arrêté » sont donc fréquents." : ""}</p>
${TAG.pre}${categoryTable(f, "pre")}${TAG.re}${categoryTable(f, "re")}<p class="note">${f.inProgress && f.untilDay != null ? `Réassort arrêté au ${dayTxt(f.type, f.untilDay)} pour toutes les saisons. ` : ""}Sur les petites lignes, quelques pièces suffisent à faire bouger le pourcentage.</p>
${say(text)}`;
}

const PRICE_MIN_QTY = 20; // en dessous, un prix moyen ne veut rien dire : pas d'évolution
const SUB_MIN_QTY = 100; // sous-catégories montrées : au moins 100 pièces sur les deux dernières saisons
const PRICE_ROWS = 30; // lignes par page A4

const priceOf = (c: ScCell, kind: "pre" | "restock") => scValue(c, kind, "price");
const priceChange = (a: ScCell, b: ScCell, kind: "pre" | "restock") => {
  const enough = [a, b].every((c) => scValue(c, kind, "qty")! >= PRICE_MIN_QTY);
  return enough ? pct(priceOf(a, kind)!, priceOf(b, kind)!) : null;
};

/** Prix moyen par catégorie et sous-catégorie : une page, ou plusieurs si la liste est longue. */
function pricePages(f: ReportFigures, words: Words): string[] {
  const l = f.names.length - 1;
  const qty = (c: ScCell) => c.preQty + c.restockQty;
  const rows = f.categories
    .filter((r) => qty(r.cells[l]) + qty(r.cells[l - 1]) > 0)
    .flatMap((r) => {
      const subs = f.subCategories.filter((s) => s.category === r.name && qty(s.cells[l]) + qty(s.cells[l - 1]) >= SUB_MIN_QTY);
      // Une seule sous-catégorie du même poids que la catégorie : elle répéterait la ligne.
      const useful = subs.length === 1 && qty(subs[0].cells[l]) === qty(r.cells[l]) ? [] : subs;
      // Filtre sur une sous-catégorie : la ligne porte son nom, pas celui de la catégorie.
      const name = f.level === "product" ? (f.subCategories.find((s) => s.category === r.name)?.name ?? r.name) : r.name;
      return [{ name, sub: false, cells: r.cells }, ...useful.map((s) => ({ name: !s.name || s.name === "Sans" ? "Autres" : s.name, sub: true, cells: s.cells }))];
    });
  if (!rows.length) return [];
  const side = (cells: ScCell[], kind: "pre" | "restock") => {
    const p = priceChange(cells[l - 1], cells[l], kind);
    return (
      cells
        .map((c, i) => {
          const v = priceOf(c, kind);
          return `<td class="${i === l ? (kind === "pre" ? "cp" : "cr") : ""}">${v ? price(v) : "—"}</td>`;
        })
        .join("") + `<td>${p == null ? `<span class="mut">—</span>` : change(100, 100 + p)}</td>`
    );
  };
  const heads = (cls: string) => [...f.names.map(seasonName), evolutionHeads(f.names)[0]].map((h) => `<th class="${cls}">${h}</th>`).join("");
  const span = f.names.length + 1;
  const head = `<thead><tr><th rowspan="2">Catégorie</th><th colspan="${span}" class="g bp">Prix moyen en précommande</th><th colspan="${span}" class="g br">Prix moyen en réassort</th></tr><tr>${heads("bp")}${heads("br")}</tr></thead>`;

  const moves = (f.level === "subCategory" ? f.subCategories : f.categories)
    .map((r) => ({ name: r.name, a: r.cells[l - 1], b: r.cells[l], p: priceChange(r.cells[l - 1], r.cells[l], "pre") }))
    .filter((m): m is typeof m & { p: number } => m.p != null && Math.abs(m.p) > STABLE)
    .sort((a, b) => b.p - a.p);
  const move = (m: (typeof moves)[number]) =>
    `<b>${esc(m.name)}</b> (${price(priceOf(m.a, "pre")!)} → ${price(priceOf(m.b, "pre")!)}, ${signed(m.p, 0)})`;
  const up = moves.filter((m) => m.p > 0).slice(0, 2);
  const down = moves.filter((m) => m.p < 0).slice(-2).reverse();
  const only = f.level === "product" ? moves[0] : undefined;
  const text = only
    ? `En précommande, le prix moyen passe de ${price(priceOf(only.a, "pre")!)} à ${price(priceOf(only.b, "pre")!)} sur un an (${signed(only.p, 0)}).`
    : [
    up.length && `En précommande, le prix moyen monte le plus pour ${up.map(move).join(" et ")}.`,
    down.length && `Il baisse le plus pour ${down.map(move).join(" et ")}.`,
  ].filter(Boolean).join(" ") || "En précommande, les prix moyens sont stables sur un an.";

  const chunks: (typeof rows)[] = [];
  for (const r of rows) {
    const current = chunks.at(-1);
    // On ne laisse pas un titre de catégorie seul en bas de page.
    if (!current || current.length >= PRICE_ROWS || (!r.sub && current.length >= PRICE_ROWS - 2)) chunks.push([r]);
    else current.push(r);
  }
  return chunks.map(
    (part, i) => `<h2>${seasonName(f.names[l])} : le prix moyen d’une pièce${i ? " (suite)" : ""}</h2>${
      i ? "" : `<p class="lead">Ce que les boutiques paient en moyenne par pièce, remises comprises. Ce n’est pas le prix en magasin.${f.brand.some((c) => c.preAmount) ? ` ${words.goods}, sans Territoire d’homme.` : words.filtered ? ` ${words.goods}.` : ""}</p>`
    }
<table class="neu cat">${head}<tbody>${part
      .map((r) => `<tr class="${r.sub ? "sub" : "main"}"><td><b>${esc(r.name)}</b></td>${side(r.cells, "pre")}${side(r.cells, "restock")}</tr>`)
      .join("")}</tbody></table>${
      i < chunks.length - 1 ? "" : `<p class="note">Un prix moyen peut monter sans hausse de tarif : il suffit que les boutiques choisissent des modèles plus chers. Évolution affichée à partir de ${PRICE_MIN_QTY} pièces par saison ; sous-catégories de moins de ${SUB_MIN_QTY} pièces non montrées.</p>${say(text)}`
    }`
  );
}

function nextFacts(next: NextSeason | null, scope: ReportScope) {
  if (!next) return null;
  const keep = productFilter(scope);
  const families = new Set(scope.families);
  const split = splitsBrand(scope);
  const rows = next.rows.filter((r) => keep(r.product) && (!families.size || families.has(r.family)));
  const s = (season: 0 | 1, key: "amount" | "qty", brand?: boolean) =>
    rows.filter((r) => r.season === season && (brand == null || (split && isSeparate(r.family)) === brand)).reduce((t, r) => t + r[key], 0);
  const both = <T,>(f: (season: 0 | 1) => T): [T, T] => [f(0), f(1)];
  const mcs = both((i) => s(i, "amount", false));
  if (!mcs[0] || !both((i) => s(i, "amount"))[1]) return null;
  return {
    next,
    lateAmount: rows.reduce((t, r) => t + (r.season === 0 ? r.late : 0), 0),
    total: both((i) => s(i, "amount")),
    brand: both((i) => s(i, "amount", true)),
    mcs,
    mcsQty: both((i) => s(i, "qty", false)),
    pct: pct(mcs[0], mcs[1])!,
  };
}

function watchPage(f: ReportFigures, n: ReturnType<typeof nextFacts>, date: string, words: Words): string {
  const l = f.names.length - 1;
  const amount = (v: number) => `<td>${v ? eur(v) : "—"}</td>`;
  const heads = [0, 1].map(() => [f.names[l - 1], f.names[l]]);
  return `${n ? `${TAG.pre}<h2>À surveiller : ${theSeason(n.next.name)}</h2><p class="lead">Précommandes enregistrées au ${date}, face à ${theSeason(n.next.previous)} à la même date un an plus tôt.</p>
${table("pre", [n.next.previous, n.next.name], [
  { name: "Montant total", values: n.total, format: eur },
  ...(n.brand[0] || n.brand[1] ? [
    { name: `dont ${SEPARATE_BRAND}`, values: n.brand, format: eur, sub: true },
    { name: words.filtered ? "dont tout le reste" : "dont collections MCS", values: n.mcs, format: eur, sub: true },
  ] : []),
  { name: words.filtered ? "Pièces" : "Pièces des collections MCS", values: n.mcsQty, format: num },
])}
${n.lateAmount > 0 ? `<p>Ce n’est pas fini : pour ${theSeason(n.next.previous)}, ${eur(n.lateAmount)} de précommandes étaient encore arrivées après cette date.</p>` : ""}` : ""}
${f.falling.length ? `<h2 style="margin-top:20px">${seasonName(f.names[l])} : les plus fortes baisses de clients</h2><p class="lead" style="margin-bottom:4px">${words.goods}${f.chains.length ? `, hors ${f.chains.map((c) => esc(c.label)).join(", ")}` : ""}.${f.inProgress ? " Réassort à la même date." : ""}</p>
<table class="neu cat"><thead><tr><th rowspan="2">Boutique</th><th colspan="2" class="g bp">Précommande</th><th colspan="2" class="g br">Réassort</th><th rowspan="2">Écart total</th></tr><tr>${heads
    .map((h, i) => h.map((c) => `<th class="${i ? "br" : "bp"}">${seasonName(c)}</th>`).join(""))
    .join("")}</tr></thead><tbody>${f.falling
    .map((r) => `<tr><td><b>${esc(r.name)}</b></td>${[r.prev.preAmount, r.last.preAmount, r.prev.restockAmount, r.last.restockAmount].map(amount).join("")}<td class="dn">${eur(r.diff)}</td></tr>`)
    .join("")}</tbody></table>
<p class="note">Un tiret veut dire aucune commande. À vérifier avant d’appeler : une boutique a pu fermer, ou commander sous un autre compte.</p>` : ""}`;
}

interface Point {
  title: string;
  text: string;
  decide?: string;
}
const points = (list: Point[]) =>
  `<ol class="k">${list.map((p) => `<li><b>${p.title}</b>${p.text}${p.decide ? `<br><i>À décider : ${p.decide}</i>` : ""}</li>`).join("")}</ol>`;

/** Points à retenir (page 1) et décisions (dernière page). */
export function reportPoints(main: ReportFigures, other: ReportFigures | null, n: ReturnType<typeof nextFacts>, words: Words) {
  const keys: Point[] = [];
  const decisions: Point[] = [];
  const l = main.names.length - 1;
  const b = main.bridge;
  const w = without(main);
  const core = pct(...last2(main, main.core, "preAmount"));

  if (b.loyal.pct != null) {
    const down = b.loyal.pct < -STABLE;
    keys.push({
      title: `Nos boutiques fidèles ${down ? `commandent ${size(b.loyal.pct)} de ${words.what} en moins` : b.loyal.pct > STABLE ? `commandent ${size(b.loyal.pct)} de ${words.what} en plus` : `commandent autant de ${words.what} qu’avant`}.`,
      text: `${plural(b.loyal.shops, "boutique a précommandé", "boutiques ont précommandé")} les deux dernières saisons, et ${num(b.loyal.down)} ont baissé leur commande.${
        b.loyal.brandAmount && b.loyal.pctWithBrand != null ? ` En ajoutant leurs achats de Territoire d’homme, elles sont à ${signed(b.loyal.pctWithBrand, 0)}.` : ""
      }`,
    });
    if (down)
      decisions.push({
        title: "Appeler les boutiques fidèles qui baissent.",
        text: `Elles pèsent ${eur(Math.abs(b.loyal.diff))} de précommande en moins. Commencer par la liste de la page précédente et demander la raison : stock restant, trésorerie, prix, produits ?`,
        decide: "qui appelle, et avant quelle date.",
      });
  }
  const added = b.brand + b.chains.reduce((s, c) => s + c.diff, 0);
  if (w && added > 0 && core != null)
    keys.push({
      title: `${[...(b.brand ? ["Territoire d’homme"] : []), ...b.chains.map((c) => esc(c.label))].join(" et ")} : ${eur(added)} de plus.`,
      text: `${w[0].toUpperCase()}${w.slice(1)}, la précommande passe de ${eur(main.core[l - 1].preAmount)} à ${eur(main.core[l].preAmount)} (${signed(core)}).`,
    });
  const re = pct(...last2(main, main.total, "restockAmount"));
  const g = main.groupOrder;
  if (re != null)
    keys.push({
      title: `Le réassort ${trend(re)} (${signed(re)} sur un an${main.inProgress ? ", à la même date" : ""}).`,
      text: g?.missing
        ? `Il manque la commande groupée des magasins ${esc(g.chain)} (${eur(g.previous.amount)} la saison précédente).${g.restockChangeWithout != null ? ` Sans elle, le réassort serait à ${signed(g.restockChangeWithout, 0)}.` : ""}`
        : `${num(main.restockShops[l])} boutiques en ont fait, contre ${num(main.restockShops[l - 1])} la saison précédente.`,
    });
  if (g?.missing && main.inProgress)
    decisions.push({
      title: `Savoir si les magasins ${esc(g.chain)} vont commander.`,
      text: `Leur commande groupée a pesé ${eur(g.previous.amount)} la saison précédente.`,
      decide: "les relancer tout de suite si rien n’est prévu.",
    });
  for (const c of main.chains) {
    const mcs = main.total[l].preAmount - main.brand[l].preAmount;
    decisions.push({
      title: `Ne pas dépendre de ${esc(c.label)}.`,
      text: `${plural(c.cells[l].clients, "magasin a commandé", "magasins ont commandé")} ${eur(c.cells[l].preAmount)}, soit ${size((c.cells[l].preAmount / mcs) * 100)} des précommandes ${words.filtered ? "de " : ""}${words.what}. ${
        c.cells[l].restockAmount ? `Leur réassort : ${eur(c.cells[l].restockAmount)}.` : "Ils n’ont fait aucun réassort à ce jour."
      } Si cette commande ne se renouvelle pas, la baisse apparaîtra d’un coup.`,
      decide: "vérifier comment les ventes se passent dans ces magasins.",
    });
  }
  const weak = [main, other].flatMap((f) => {
    const worst = f && categoryFacts(f).worst; // rien au niveau produit
    const p = worst && pct(worst.pre[0], worst.pre[1]);
    return f && worst && p != null && p < -5 ? [`${esc(worst.name)} (${seasonName(f.names.at(-1)!).toLowerCase()}) : ${eur(worst.diff)}, soit ${signed(p, 0)} sur un an`] : [];
  });
  const kind = main.level === "category" ? "catégorie" : "sous-catégorie";
  if (weak.length)
    decisions.push({
      title: `Revoir ${weak.length > 1 ? `les ${kind}s` : `la ${kind}`} qui ${weak.length > 1 ? "perdent" : "perd"} le plus.`,
      text: `En précommande : ${weak.join(" ; ")}.`,
      decide: "garder, réduire ou renouveler ces gammes.",
    });
  if (other) {
    const o = other.names.length - 1;
    const p = pct(...last2(other, other.total, "preAmount"));
    const r = pct(...last2(other, other.total, "restockAmount"));
    const oc = pct(...last2(other, other.core, "preAmount"));
    if (p != null)
      keys.push({
        title: `${seasonName(other.names[o])} : la précommande ${trend(p)}${r == null ? "" : `, le réassort ${trend(r)}`}.`,
        text: `Précommande ${signed(p)}${r == null ? "" : `, réassort ${signed(r)}`} par rapport à ${theSeason(other.names[o - 1])}.${without(other) && oc != null ? ` ${without(other)[0].toUpperCase()}${without(other).slice(1)}, la précommande est à ${signed(oc)}.` : ""}`,
      });
  }
  if (n) {
    keys.push({
      title: `${seasonName(n.next.name)} ${n.pct < -STABLE ? "part en retard" : n.pct > STABLE ? "part en avance" : "part au même niveau"}.`,
      text: `${n.brand[1] ? "Hors Territoire d’homme, la" : "La"} précommande est à ${signed(n.pct)} par rapport à ${theSeason(n.next.previous)} à la même date.`,
    });
    if (n.pct < -STABLE)
      decisions.push({
        title: `Relancer les précommandes ${ofSeason(n.next.name)}.`,
        text: `${words.filtered ? "Les précommandes" : "Les collections MCS"} ont ${eur(n.mcs[0] - n.mcs[1])} de retard sur l’an dernier à la même date.`,
        decide: "un plan de relance, avec une date.",
      });
  }
  if (main.brand[l].preAmount)
    decisions.push({
      title: "Suivre Territoire d’homme à part.",
      text: `La marque pèse ${eur(main.brand[l].preAmount)} de précommande. Mélangée au reste, elle fausse la lecture de MCS. Son réassort : ${main.brand[l].restockAmount ? eur(main.brand[l].restockAmount) : "aucun"}.`,
      decide: "présenter toujours les deux marques séparément.",
    });
  return { keys, decisions };
}

function headline(f: ReportFigures, words: Words): { title: string; text: string } {
  const [before, now] = last2(f, f.total, "preAmount");
  if (!before)
    return {
      title: "Une nouveauté de cette saison",
      text: `Rien n’avait été précommandé pour ${theSeason(f.names.at(-2)!)} : il n’y a pas encore d’évolution à mesurer. ${plural(f.preShops.at(-1)!, "boutique a précommandé", "boutiques ont précommandé")} ${eur(now)} pour ${theSeason(f.names.at(-1)!)}.`,
    };
  const all = pct(before, now) ?? 0;
  const core = pct(...last2(f, f.core, "preAmount")) ?? 0;
  const s = theSeason(f.names.at(-1)!);
  const w = without(f);
  if (w && core < -STABLE && all >= -STABLE)
    return {
      title: "La baisse est réelle, mais des nouveautés la cachent",
      text: `À première vue, la précommande ${ofSeason(f.names.at(-1)!)} ${all > STABLE ? "repart à la hausse" : "est stable"} (${signed(all)}). Mais ${w}, nos boutiques habituelles commandent moins (${signed(core)}).`,
    };
  const of = words.filtered ? ` de ${words.what}` : "";
  const title = core < -STABLE ? `Nos boutiques commandent moins${of}` : core > STABLE ? `Nos boutiques commandent plus${of}` : "L’activité est stable";
  return { title, text: `La précommande de ${s} est à ${signed(all)} par rapport à la saison précédente${w ? `, et à ${signed(core)} ${w}` : ""}.` };
}

const CSS = `@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font:13.2px/1.5 "Helvetica Neue",Helvetica,Arial,sans-serif;color:#1c1c1c;-webkit-print-color-adjust:exact;print-color-adjust:exact}
section{width:210mm;min-height:296mm;padding:14mm 15mm 18mm;position:relative;background:#fff}section+section{break-before:page}
footer{position:absolute;left:15mm;right:15mm;bottom:8mm;display:flex;justify-content:space-between;color:#8a8a8a;font-size:10.5px}
h1{font-size:29px;line-height:1.15;margin:0 0 4px}h2{font-size:21px;line-height:1.25;margin:0 0 6px}h3{font-size:15px;margin:16px 0 6px}p{margin:0 0 9px}.lead{color:#555;font-size:14px;margin-bottom:12px}
.tag{display:inline-block;color:#fff;font-weight:700;font-size:11px;letter-spacing:.05em;border-radius:4px;padding:2px 8px;margin-bottom:6px}.tp{background:#1f5fa8}.tr{background:#d9691c}
.cards{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0 16px}.card{border-radius:8px;padding:12px 14px}.card.p{background:#eaf2fa}.card.r{background:#fdf0e5}.card p{margin:0}.big{font-size:25px;font-weight:700;line-height:1.2}.card small{color:#555;font-size:12px;display:block}
ol.k{padding:0;margin:0;list-style:none;counter-reset:k}ol.k li{counter-increment:k;position:relative;padding:0 0 10px 34px;break-inside:avoid}ol.k li:before{content:counter(k);position:absolute;left:0;top:1px;width:23px;height:23px;border-radius:50%;background:#1c1c1c;color:#fff;font-weight:700;font-size:12.5px;text-align:center;line-height:23px}ol.k li>b{display:block;font-size:14.2px}
table{width:100%;border-collapse:collapse;margin:8px 0 12px}th{font-size:11.5px;text-align:right;padding:6px;color:#fff;font-weight:600;white-space:nowrap}th:first-child{text-align:left}.pre th,th.bp{background:#1f5fa8}.re th,th.br{background:#d9691c}.neu th{background:#444}.neu th.bp{background:#1f5fa8}.neu th.br{background:#d9691c}tr+tr th:first-child{text-align:right}th.g{text-align:center;border-left:2px solid #fff}
td{padding:6px;border-bottom:1px solid #e4e4e4;text-align:right;white-space:nowrap;vertical-align:top;font-variant-numeric:tabular-nums}td:first-child{text-align:left;white-space:normal}td small{display:block;color:#666;font-size:11.3px;line-height:1.35}.sub td:first-child{padding-left:18px}.sub b{font-weight:500}.cur{font-weight:700}.pre .cur{background:#eaf2fa}.re .cur{background:#fdf0e5}tr{break-inside:avoid}
.cat td,.cat th{font-size:11.2px;padding:4.5px 4px}.scope{background:#1c1c1c;color:#fff;border-radius:6px;padding:8px 13px}.main td{border-top:1px solid #aaa}.main td:first-child{font-weight:700}.cp{background:#eaf2fa}.cr{background:#fdf0e5}.up{color:#0f6b5c;font-weight:600}.dn{color:#b8282c;font-weight:600}.mut{color:#777}
.say{border-left:4px solid #1c1c1c;background:#f5f5f5;padding:9px 13px;margin:10px 0;border-radius:0 6px 6px 0;break-inside:avoid}.say b:first-child{display:block;margin-bottom:2px}.warn{border:1px solid #d9b45a;background:#fff8e6;border-radius:6px;padding:9px 13px;margin:10px 0;break-inside:avoid}
.two{display:grid;grid-template-columns:1fr 1fr;gap:22px}figure{margin:8px 0;break-inside:avoid}figcaption{font-weight:600;font-size:12.5px;margin-bottom:2px}svg{width:100%;display:block}svg text{font-family:inherit;fill:#1c1c1c}svg .v{font-size:12.5px;font-weight:700;text-anchor:middle}svg .a{font-size:11.5px;fill:#666;text-anchor:middle}svg .a.e{text-anchor:end}svg .l{font-size:12px;font-weight:600}.note{font-size:11.5px;color:#666}
dl{margin:0}dt{font-weight:700;margin-top:9px}dd{margin:0;color:#333}
#bar{position:sticky;top:0;z-index:1;display:flex;gap:14px;align-items:center;justify-content:center;background:#1c1c1c;color:#fff;padding:10px 16px}#bar button{font:inherit;font-weight:700;border:0;border-radius:6px;padding:8px 16px;background:#fff;color:#1c1c1c;cursor:pointer}
@media screen{body{background:#ddd}main{width:210mm;margin:16px auto;outline:none}section{margin-bottom:16px;box-shadow:0 1px 6px #0003}}@media print{#bar{display:none}}`;

function guidePage(f: ReportFigures): string {
  const l = f.names.length - 1;
  const [a, b] = last2(f, f.total, "preAmount");
  const p = pct(a, b);
  const rate = f.total[l].preAmount ? (f.total[l].restockAmount / f.total[l].preAmount) * 100 : 0;
  const code = f.names[l];
  return `<h2>Comment lire ce document</h2><p class="lead">Deux couleurs, partout les mêmes : le bleu pour la précommande, l’orange pour le réassort. Les deux sont toujours séparés, en euros comme en pièces.</p>
<div class="cards"><div class="card p">${TAG.pre}<p>La commande que la boutique passe <b>avant la saison</b>, sur catalogue. Elle montre la <b>confiance</b> du client dans la collection.</p></div><div class="card r">${TAG.re}<p>La commande que la boutique repasse <b>pendant la saison</b>, sur notre stock. Elle montre ce qui <b>se vend vraiment</b> en magasin.</p></div></div>
<h3>Les mots utilisés</h3><dl>
<dt>${seasonName(code)}</dt><dd>La collection, pas l’année civile : c’est la collection ${esc(code)}.</dd>
<dt>Période de réassort</dt><dd>D’août à fin janvier pour l’hiver, de février à fin juillet pour l’été.</dd>
<dt>À la même date</dt><dd>Quand une saison n’est pas terminée, le réassort des saisons précédentes est arrêté au même jour. Sinon, la saison en cours semblerait toujours en baisse.</dd>
<dt>Réassort pour 100 € de précommande</dt><dd>${rate ? `Exemple : ${dec(rate, 1)} € veut dire que pour 100 € précommandés, les boutiques ont repris ${dec(rate, 1)} € de marchandise pendant la saison. ` : ""}Plus c’est haut, mieux la collection se vend.</dd>
<dt>Prix moyen d’une pièce</dt><dd>Le montant divisé par le nombre de pièces. S’il monte, le montant baisse moins vite que les quantités.</dd></dl>
<h3>Lire une ligne de tableau</h3>
${table("pre", f.names, [{ name: "Montant", hint: "Exemple", values: f.total.map((c) => c.preAmount), format: eur }])}
<p>On lit : « Les boutiques ont précommandé ${eur(b)} pour ${theSeason(code)}${p == null ? "" : `. C’est ${size(p, 1)} ${p >= 0 ? "de plus" : "de moins"} que pour ${theSeason(f.names[l - 1])}`}. »</p>
<p><span class="up">▲ vert</span> : ça monte. <span class="dn">▼ rouge</span> : ça baisse. La colonne colorée est la saison la plus récente.${l > 1 ? ` <b>${evolutionHeads(f.names)[0]}</b> compare ${theSeason(code)} à ${theSeason(f.names[l - 1])}, <b>${evolutionHeads(f.names)[1]}</b> à ${theSeason(f.names[0])}.` : ""}</p>
<div class="warn"><b>D’où viennent les chiffres.</b> Des commandes passées par les boutiques dans TIO, en montants nets. Ce sont des <b>commandes</b>, pas des factures : ce qui est livré et facturé peut être plus bas. La PLV, les emballages et les offres promotionnelles sur stock ne sont pas comptés. Les montants sont arrondis au millier d’euros ; les pourcentages sont calculés sur les chiffres exacts.</div>`;
}

/** Nom du filtre, pour le titre du fichier : sans les signes interdits dans un nom de fichier. */
const fileScope = (parts: string[]) => (parts.length ? ` - ${parts.join(" - ").replace(/[\\/:*?"<>|«»]/g, "").replace(/ › /g, " ").replace(/\s+/g, " ").trim()}` : "");

/** Page HTML complète, ou null s'il n'y a pas deux saisons complètes à comparer. */
export function buildSeasonReport({ today, winter, summer, next }: ReportInput, scope: ReportScope = FULL_SCOPE): { title: string; html: string } | null {
  const both = [winter, summer]
    .map((d) => ({ d, f: reportFigures(d, scope), from: d.seasons.at(-1)?.from ?? "" }))
    .filter((x): x is { d: ScData; f: ReportFigures; from: string } => !!x.f)
    .sort((a, b) => b.from.localeCompare(a.from));
  if (!both.length) return null;
  const [main, other] = both;
  const words = wordsOf(scope);
  const parts = scopeParts(scope);
  const n = nextFacts(next, scope);
  const y = new Date(`${today}T00:00:00Z`);
  y.setUTCDate(y.getUTCDate() - 1);
  const long = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const date = long(y);
  const f = main.f;
  const l = f.names.length - 1;
  const { keys, decisions } = reportPoints(f, other?.f ?? null, n, words);
  const head = headline(f, words);
  const w = without(f);
  const names = (x: ReportFigures) => x.names.map((c) => seasonName(c).toLowerCase()).join(", ");
  const card = (key: "pre" | "re") => {
    const [amount, qty] = key === "pre" ? (["preAmount", "preQty"] as const) : (["restockAmount", "restockQty"] as const);
    return `<div class="card ${key === "pre" ? "p" : "r"}">${TAG[key]}<div class="big">${eur(f.total[l][amount])}</div><small>${seasonName(f.names[l])}${key === "re" && f.inProgress ? `, au ${date}` : ""} · ${num(f.total[l][qty])} pièces<br>${change(f.total[l - 1][amount], f.total[l][amount])} par rapport à ${theSeason(f.names[l - 1])}${key === "re" && f.inProgress ? ", à la même date" : ""}${
      key === "pre" && w ? `<br>${change(f.core[l - 1][amount], f.core[l][amount])} ${w}` : ""
    }</small></div>`;
  };
  const season = (x: { d: ScData; f: ReportFigures }) => [
    preorderPage(x.f, words),
    // Sans précommande la saison précédente, il n’y a pas d’écart à expliquer.
    ...(last2(x.f, x.f.total, "preAmount")[0] ? [bridgePage(x.f, words)] : []),
    restockPage(x.d, x.f),
    categoryPage(x.f, words),
    ...pricePages(x.f, words),
  ];
  const pages = [
    `<h1>Précommandes et réassorts MCS</h1><p class="lead">${both.map((x) => names(x.f)).join(", ").replace(/^./, (c) => c.toUpperCase())}. Situation au ${date}, d’après les commandes des boutiques.</p>${
      parts.length ? `<p class="scope"><b>Document filtré : ${esc(parts.join(" · "))}.</b> Tous les chiffres ne concernent que cette sélection, pas toute l’activité.</p>` : ""
    }
<h2>${head.title}</h2><p>${head.text}</p><div class="cards">${card("pre")}${card("re")}</div>${points(keys)}`,
    guidePage(f),
    ...season(main),
    ...(other ? season(other) : []),
    ...(n || f.falling.length ? [watchPage(f, n, date, words)] : []),
    `<h2>Conclusions et décisions à prendre</h2><p class="lead">Les chiffres montrent où ça bouge. Ils ne disent pas pourquoi : seules les boutiques peuvent répondre.</p>
${decisions.length ? points(decisions) : "<p>Aucun point d’alerte dans les chiffres.</p>"}
<div class="warn"><b>Les limites de ces chiffres.</b> ${f.inProgress ? `La saison ${seasonName(f.names[l]).toLowerCase()} n’est pas terminée : son réassort va encore évoluer. ` : ""}Les montants sont des commandes, pas des factures. Une boutique qui change de nom ou de compte peut apparaître à la fois comme partie et comme nouvelle.</div>`,
  ];
  const title = `MCS - Précommandes et réassorts${fileScope(parts)} - ${today.split("-").reverse().join("-")}`;
  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<div id="bar"><span>Relis et corrige : clique sur un texte pour le modifier.</span><button id="save" type="button">Enregistrer en PDF</button></div>
<main contenteditable="true" spellcheck="false">${pages
    .map((p, i) => `<section>${p.replace(/ ([:;?!»])/g, `${NB}$1`).replace(/« /g, `«${NB}`)}<footer><span>MCS · Précommandes et réassorts${parts.length ? ` · ${esc(parts.join(" · "))}` : ""} · ${long(new Date(`${today}T00:00:00Z`))}</span><span>${i + 1}</span></footer></section>`)
    .join("")}</main></body></html>`;
  return { title, html };
}
