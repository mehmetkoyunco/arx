import {
  type CollectorCoverage,
  hasPillarScore,
  PILLARS,
  type Pillar,
  type PillarStatus,
  type ScorecardSnapshot,
  type TrafficLightStatus,
} from "@arx-hq/contracts";
import { STUDIO_TEXT, type StudioLanguage } from "./i18n.js";
import {
  calculateRunDelta,
  renderPriTrend,
  STUDIO_HISTORY_LIMIT,
  type StudioHistoryPoint,
} from "./ui-trends.js";

export { STUDIO_HISTORY_LIMIT } from "./ui-trends.js";

export interface ExecutiveGauge {
  readonly id: "progress" | "health" | "security" | "designSpeed";
  readonly labelTr: string;
  readonly labelEn: string;
  readonly score: number | null;
  readonly status: PillarStatus;
  readonly summaryTr: string;
  readonly summaryEn: string;
}

export interface StudioRepairCard {
  readonly id: string;
  readonly pillar: Pillar;
  readonly severity: string;
  readonly plainSummary: string;
  readonly repairHint: string;
  readonly location: string | null;
  readonly autoFixable: boolean;
}

export interface StudioViewModel {
  readonly status: TrafficLightStatus;
  readonly blocked: boolean;
  readonly canPublish: boolean;
  readonly overallScore: number;
  readonly incomplete: boolean;
  readonly unavailableChecks: readonly Extract<
    CollectorCoverage,
    { status: "unavailable" }
  >[];
  readonly notApplicablePillars: readonly Pillar[];
  readonly verdictTr: string;
  readonly verdictEn: string;
  readonly gauges: readonly ExecutiveGauge[];
  readonly radarSvg: string;
  readonly radarSvgTr: string;
  readonly repairCards: readonly StudioRepairCard[];
  readonly historyPoints: readonly StudioHistoryPoint[];
  readonly trendSvg: string;
  readonly trendSvgTr: string;
  readonly runDelta: ReturnType<typeof calculateRunDelta>;
}

function summarizeGauge(
  scorecard: ScorecardSnapshot,
  pillars: readonly Pillar[],
): Pick<ExecutiveGauge, "score" | "status"> {
  const summaries = pillars.map((pillar) => scorecard.pillarScores[pillar]);
  if (summaries.some((summary) => summary.status === "unavailable")) {
    return { score: null, status: "unavailable" };
  }
  const active = summaries.filter((summary) => hasPillarScore(summary.status));

  if (active.length === 0) {
    return { score: null, status: "not_applicable" };
  }
  const sum = active.reduce((acc, s) => acc + s.score, 0);
  const hasBlocker = active.some((s) => s.counts.blocker > 0);
  const score = Math.round(sum / active.length);
  return { score, status: gaugeStatus(score, hasBlocker) };
}

function gaugeStatus(score: number, hasBlocker: boolean): TrafficLightStatus {
  if (hasBlocker || score < 65) {
    return "red";
  }
  if (score < 85) {
    return "yellow";
  }
  return "green";
}

export function renderStudioRadarSvg(
  scorecard: ScorecardSnapshot,
  lang: StudioLanguage = "en",
): string {
  const t = STUDIO_TEXT[lang];
  const cx = 170;
  const cy = 170;
  const maxR = 112;
  const count = PILLARS.length;

  const rings = [0.25, 0.5, 0.75, 1].map((ratio) => {
    const pts = PILLARS.map((_, idx) => {
      const a = (Math.PI * 2 * idx) / count - Math.PI / 2;
      return `${(cx + Math.cos(a) * maxR * ratio).toFixed(1)},${(cy + Math.sin(a) * maxR * ratio).toFixed(1)}`;
    }).join(" ");
    return `<polygon points="${pts}" fill="none" stroke="var(--border, #334155)" stroke-width="1" opacity="0.7"/>`;
  });

  const axes = PILLARS.map((pillar, idx) => {
    const a = (Math.PI * 2 * idx) / count - Math.PI / 2;
    const x2 = (cx + Math.cos(a) * maxR).toFixed(1);
    const y2 = (cy + Math.sin(a) * maxR).toFixed(1);
    const lx = (cx + Math.cos(a) * (maxR + 24)).toFixed(1);
    const ly = (cy + Math.sin(a) * (maxR + 18)).toFixed(1);
    const pillarStatus = scorecard.pillarScores[pillar].status;
    const status =
      pillarStatus === "skipped" || pillarStatus === "not_applicable"
        ? t.notApplicable
        : t[pillarStatus];
    return `<line x1="${cx}" y1="${cy}" x2="${x2}" y2="${y2}" stroke="var(--border, #475569)" stroke-width="1" opacity="0.65"/><text x="${lx}" y="${ly}" text-anchor="middle" dominant-baseline="middle" font-size="9" font-weight="600" fill="var(--muted, #cbd5e1)"><title>${pillar}: ${status}</title>${pillar}</text>`;
  });

  const polygonPts = PILLARS.map((pillar, idx) => {
    const s = scorecard.pillarScores[pillar];
    const ratio = hasPillarScore(s.status)
      ? Math.max(0.06, s.score / 100)
      : 0.14;
    const a = (Math.PI * 2 * idx) / count - Math.PI / 2;
    return `${(cx + Math.cos(a) * maxR * ratio).toFixed(1)},${(cy + Math.sin(a) * maxR * ratio).toFixed(1)}`;
  }).join(" ");

  const stroke =
    scorecard.blocked || scorecard.status === "red"
      ? "#ef4444"
      : scorecard.status === "yellow"
        ? "#eab308"
        : "#22c55e";
  const fill =
    scorecard.blocked || scorecard.status === "red"
      ? "rgba(239,68,68,0.28)"
      : scorecard.status === "yellow"
        ? "rgba(234,179,8,0.28)"
        : "rgba(34,197,94,0.28)";

  return `<svg viewBox="0 0 340 340" width="320" height="320" role="img" aria-label="${t.radar}" xmlns="http://www.w3.org/2000/svg">${rings.join("")}${axes.join("")}<polygon points="${polygonPts}" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/></svg>`;
}

export function buildStudioViewModel(
  scorecard: ScorecardSnapshot,
  history: readonly ScorecardSnapshot[] = [],
): StudioViewModel {
  const healthMetrics = summarizeGauge(scorecard, [
    "CODE",
    "ARCH",
    "TEST",
    "OPS",
  ]);
  const secMetrics = summarizeGauge(scorecard, ["SEC"]);
  const designMetrics = summarizeGauge(scorecard, [
    "DESIGN",
    "UX_A11Y",
    "PERF",
    "SEO",
  ]);
  const coverage = scorecard.coverage;
  const incomplete = coverage?.status === "incomplete";
  const canPublish =
    !scorecard.blocked && scorecard.status === "green" && !incomplete;

  const gauges: ExecutiveGauge[] = [
    {
      id: "progress",
      labelTr: "İlerleme (PRI)",
      labelEn: "Readiness (PRI)",
      score: incomplete
        ? scorecard.overallScore
        : Math.round(scorecard.overallScore),
      status: scorecard.status,
      summaryTr: incomplete
        ? "Kontrol kapsamı eksik; puan geçicidir."
        : canPublish
          ? "Üretim standartlarına ulaşıldı."
          : "Yayın öncesi çözülmesi gereken bulgular var.",
      summaryEn: incomplete
        ? "Coverage is incomplete; this score is provisional."
        : canPublish
          ? "Production standards met."
          : "Findings remain before release.",
    },
    {
      id: "health",
      labelTr: "Sistem Sağlığı",
      labelEn: "System Health",
      ...healthMetrics,
      summaryTr: "Kod kalitesi, mimari, testler ve derleme sağlığı.",
      summaryEn: "Code quality, architecture, tests, and build health.",
    },
    {
      id: "security",
      labelTr: "Güvenlik",
      labelEn: "Security",
      ...secMetrics,
      summaryTr:
        scorecard.pillarScores.SEC.counts.blocker > 0
          ? "Kritik güvenlik engeli tespit edildi!"
          : "Anahtar, yetki ve güvenlik kontrolleri.",
      summaryEn:
        scorecard.pillarScores.SEC.counts.blocker > 0
          ? "Critical security Blocker detected!"
          : "Secrets, auth, and security checks.",
    },
    {
      id: "designSpeed",
      labelTr: "Tasarım & Hız",
      labelEn: "Design & Speed",
      ...designMetrics,
      summaryTr: "Tasarım tokenları, erişilebilirlik, hız ve SEO.",
      summaryEn: "Design tokens, accessibility, performance, and SEO.",
    },
  ];

  const verdictTr = scorecard.blocked
    ? "KIRMIZI — Güvenlik veya derleme engeli yayını kilitledi"
    : incomplete
      ? "DOĞRULANMADI — Kontrol kapsamı eksik"
      : scorecard.status === "green"
        ? "YEŞİL — Sistem Sağlıklı ve Yayına Hazır"
        : scorecard.status === "yellow"
          ? "SARI — Çalışıyor, Yayın Öncesi Kalite Borçları Var"
          : "KIRMIZI — Kritik Riskler Mevcut";

  const verdictEn = scorecard.blocked
    ? "RED — Release Locked by Blocker Hard Gate"
    : incomplete
      ? "NOT VERIFIED — Incomplete check coverage"
      : scorecard.status === "green"
        ? "GREEN — Healthy and Ready to Ship"
        : scorecard.status === "yellow"
          ? "YELLOW — Working, Non-Blocking Quality Debt Detected"
          : "RED — Critical Risks Detected";

  const repairCards: StudioRepairCard[] = scorecard.repairQueue.map((f) => ({
    id: f.id,
    pillar: f.pillar,
    severity: f.severity,
    plainSummary: f.plainSummary,
    repairHint: f.repairHint,
    location: f.evidence.file
      ? `${f.evidence.file}${f.evidence.line ? `:${f.evidence.line}` : ""}`
      : (f.evidence.url ?? null),
    autoFixable: f.autoFixable,
  }));
  const historyPoints: StudioHistoryPoint[] = history
    .slice(-STUDIO_HISTORY_LIMIT)
    .map((h) => ({
      timestamp: h.timestamp,
      score: h.overallScore,
      status: h.status,
      executedCollectors: h.coverage
        ? h.coverage.collectors.filter((entry) => entry.status === "passed")
            .length
        : null,
      coverage: h.coverage?.status ?? "unknown",
    }));

  return {
    status: scorecard.status,
    blocked: scorecard.blocked,
    canPublish,
    overallScore: scorecard.overallScore,
    incomplete,
    unavailableChecks:
      coverage?.collectors.filter((entry) => entry.status === "unavailable") ??
      [],
    notApplicablePillars: PILLARS.filter(
      (pillar) =>
        scorecard.pillarScores[pillar].status === "not_applicable" ||
        scorecard.pillarScores[pillar].status === "skipped",
    ),
    verdictTr,
    verdictEn,
    gauges,
    radarSvg: renderStudioRadarSvg(scorecard),
    radarSvgTr: renderStudioRadarSvg(scorecard, "tr"),
    repairCards,
    historyPoints,
    trendSvg: renderPriTrend(historyPoints, "en"),
    trendSvgTr: renderPriTrend(historyPoints, "tr"),
    runDelta: calculateRunDelta(scorecard, history),
  };
}
