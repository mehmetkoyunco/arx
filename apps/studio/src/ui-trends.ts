import type { ScorecardSnapshot, TrafficLightStatus } from "@arx-hq/contracts";
import { escapeHtml, STUDIO_TEXT, type StudioLanguage } from "./i18n.js";

export const STUDIO_HISTORY_LIMIT = 12;

export interface StudioHistoryPoint {
  readonly timestamp: string;
  readonly score: number;
  readonly status: TrafficLightStatus;
  readonly executedCollectors: number | null;
  readonly coverage: "complete" | "incomplete" | "unknown";
}

export function calculateRunDelta(
  current: ScorecardSnapshot,
  history: readonly ScorecardSnapshot[],
): {
  readonly pri: number;
  readonly findings: number;
  readonly provisional: boolean;
} | null {
  const timestamp = Date.parse(current.timestamp);
  const baseline = history
    .filter(
      (run) =>
        run.coverage?.status === "complete" &&
        Date.parse(run.timestamp) < timestamp,
    )
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
  return baseline
    ? {
        pri: Number((current.overallScore - baseline.overallScore).toFixed(2)),
        findings: current.findings.length - baseline.findings.length,
        provisional: current.coverage?.status !== "complete",
      }
    : null;
}

export function renderPriTrend(
  history: readonly StudioHistoryPoint[],
  lang: StudioLanguage,
): string {
  if (history.length === 0) return "";

  const text = STUDIO_TEXT[lang];
  const date = new Intl.DateTimeFormat(lang, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
  const number = new Intl.NumberFormat(lang);
  const left = 38;
  const right = 404;
  const top = 14;
  const bottom = 158;
  const runs = [...history]
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
    .slice(-STUDIO_HISTORY_LIMIT);
  const yFor = (score: number) => bottom - (score / 100) * (bottom - top);
  const points = runs.map((run, index) => ({
    run,
    x:
      runs.length === 1
        ? (left + right) / 2
        : left + (index / (runs.length - 1)) * (right - left),
    y: yFor(run.score),
  }));
  const coordinates = points
    .map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ");
  const grid = [0, 25, 50, 75, 100]
    .map((score) => {
      const y = yFor(score);
      return `<line x1="${left}" y1="${y}" x2="${right}" y2="${y}"/><text x="28" y="${y}" text-anchor="end" dominant-baseline="middle">${score}</text>`;
    })
    .join("");
  const dots = points
    .map(({ run, x, y }) => {
      const timestamp = date.format(new Date(run.timestamp));
      const collectors =
        run.executedCollectors === null
          ? text.unknown
          : number.format(run.executedCollectors);
      const summary = escapeHtml(
        `${timestamp} UTC · PRI ${number.format(run.score)}/100 · ${text[run.status]} · ${text.executed}: ${collectors}`,
      );
      return `<g class="trend-point ${run.status}" tabindex="0" role="img" aria-label="${summary}" data-run-summary="${summary}" transform="translate(${x.toFixed(2)},${y.toFixed(2)})"><title>${summary}</title><circle class="trend-hit" r="12"/><circle class="trend-dot" r="4.5"/></g>`;
    })
    .join("");
  const area =
    points.length > 1
      ? `<polygon class="trend-area" points="${left},${bottom} ${coordinates} ${right},${bottom}"/><polyline class="trend-line" points="${coordinates}"/>`
      : "";
  return `<svg class="trend-svg" viewBox="0 0 420 174" role="group" aria-label="${escapeHtml(text.trendTitle)}"><g class="trend-grid" aria-hidden="true">${grid}</g>${area}${dots}</svg>`;
}
