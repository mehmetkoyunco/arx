import {
  PILLARS,
  type Pillar,
  type ScorecardSnapshot,
  type TrafficLightStatus,
} from "@arx-hq/contracts";

export interface ExecutiveGauge {
  readonly id: "progress" | "health" | "security" | "designSpeed";
  readonly labelTr: string;
  readonly labelEn: string;
  readonly score: number;
  readonly status: TrafficLightStatus;
  readonly summaryTr: string;
  readonly summaryEn: string;
}

export interface StudioRepairCard {
  readonly id: string;
  readonly pillar: Pillar;
  readonly severity: string;
  readonly plainSummary: string;
  readonly repairHint: string;
  readonly location: string;
  readonly autoFixable: boolean;
}

export interface StudioViewModel {
  readonly status: TrafficLightStatus;
  readonly blocked: boolean;
  readonly canPublish: boolean;
  readonly overallScore: number;
  readonly verdictTr: string;
  readonly verdictEn: string;
  readonly gauges: readonly ExecutiveGauge[];
  readonly radarSvg: string;
  readonly repairCards: readonly StudioRepairCard[];
  readonly historyPoints: readonly {
    readonly timestamp: string;
    readonly score: number;
    readonly status: TrafficLightStatus;
  }[];
}

function avgActiveScores(
  scorecard: ScorecardSnapshot,
  pillars: readonly Pillar[],
): { score: number; hasBlocker: boolean } {
  const active = pillars
    .map((p) => scorecard.pillarScores[p])
    .filter((s) => s.status !== "skipped");

  if (active.length === 0) {
    return { score: 100, hasBlocker: false };
  }
  const sum = active.reduce((acc, s) => acc + s.score, 0);
  const hasBlocker = active.some((s) => s.counts.blocker > 0);
  return {
    score: Math.round(sum / active.length),
    hasBlocker,
  };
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

export function renderStudioRadarSvg(scorecard: ScorecardSnapshot): string {
  const cx = 170;
  const cy = 170;
  const maxR = 112;
  const count = PILLARS.length;

  const rings = [0.25, 0.5, 0.75, 1].map((ratio) => {
    const pts = PILLARS.map((_, idx) => {
      const a = (Math.PI * 2 * idx) / count - Math.PI / 2;
      return `${(cx + Math.cos(a) * maxR * ratio).toFixed(1)},${(cy + Math.sin(a) * maxR * ratio).toFixed(1)}`;
    }).join(" ");
    return `<polygon points="${pts}" fill="none" stroke="#334155" stroke-width="1" opacity="0.45"/>`;
  });

  const axes = PILLARS.map((pillar, idx) => {
    const a = (Math.PI * 2 * idx) / count - Math.PI / 2;
    const x2 = (cx + Math.cos(a) * maxR).toFixed(1);
    const y2 = (cy + Math.sin(a) * maxR).toFixed(1);
    const lx = (cx + Math.cos(a) * (maxR + 24)).toFixed(1);
    const ly = (cy + Math.sin(a) * (maxR + 18)).toFixed(1);
    return `<line x1="${cx}" y1="${cy}" x2="${x2}" y2="${y2}" stroke="#475569" stroke-width="1" opacity="0.4"/><text x="${lx}" y="${ly}" text-anchor="middle" dominant-baseline="middle" font-size="9" font-weight="600" fill="#cbd5e1">${pillar}</text>`;
  });

  const polygonPts = PILLARS.map((pillar, idx) => {
    const s = scorecard.pillarScores[pillar];
    const ratio = s.status === "skipped" ? 0.14 : Math.max(0.06, s.score / 100);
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

  return `<svg viewBox="0 0 340 340" width="320" height="320" role="img" aria-label="10-Axis Health Radar" xmlns="http://www.w3.org/2000/svg">${rings.join("")}${axes.join("")}<polygon points="${polygonPts}" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/></svg>`;
}

export function buildStudioViewModel(
  scorecard: ScorecardSnapshot,
  history: readonly ScorecardSnapshot[] = [],
): StudioViewModel {
  const healthMetrics = avgActiveScores(scorecard, [
    "CODE",
    "ARCH",
    "TEST",
    "OPS",
  ]);
  const secMetrics = avgActiveScores(scorecard, ["SEC"]);
  const designMetrics = avgActiveScores(scorecard, [
    "DESIGN",
    "UX_A11Y",
    "PERF",
    "SEO",
  ]);
  const progressScore = Math.round(scorecard.overallScore);
  const canPublish = !scorecard.blocked && scorecard.status === "green";

  const gauges: ExecutiveGauge[] = [
    {
      id: "progress",
      labelTr: "İlerleme (PRI)",
      labelEn: "Readiness (PRI)",
      score: progressScore,
      status: scorecard.status,
      summaryTr: canPublish
        ? "Üretim standartlarına ulaşıldı."
        : "Yayın öncesi çözülmesi gereken bulgular var.",
      summaryEn: canPublish
        ? "Production standards met."
        : "Findings remain before release.",
    },
    {
      id: "health",
      labelTr: "Sistem Sağlığı",
      labelEn: "System Health",
      score: healthMetrics.score,
      status: gaugeStatus(healthMetrics.score, healthMetrics.hasBlocker),
      summaryTr: "Kod kalitesi, mimari, testler ve build sağlığı.",
      summaryEn: "Code quality, architecture, tests, and build health.",
    },
    {
      id: "security",
      labelTr: "Güvenlik",
      labelEn: "Security",
      score: secMetrics.score,
      status: gaugeStatus(secMetrics.score, secMetrics.hasBlocker),
      summaryTr: secMetrics.hasBlocker
        ? "Kritik güvenlik engeli (Blocker) tespit edildi!"
        : "Anahtar, yetki ve güvenlik kapıları temiz.",
      summaryEn: secMetrics.hasBlocker
        ? "Critical security Blocker detected!"
        : "Secrets, auth, and security checks are clean.",
    },
    {
      id: "designSpeed",
      labelTr: "Tasarım & Hız",
      labelEn: "Design & Speed",
      score: designMetrics.score,
      status: gaugeStatus(designMetrics.score, designMetrics.hasBlocker),
      summaryTr: "Tasarım tokenları, erişilebilirlik, hız ve SEO.",
      summaryEn: "Design tokens, accessibility, performance, and SEO.",
    },
  ];

  const verdictTr = scorecard.blocked
    ? "KIRMIZI — Yayın Güvenlik/Build Engeliyle Kilitli"
    : scorecard.status === "green"
      ? "YEŞİL — Sistem Sağlıklı ve Yayına Hazır"
      : scorecard.status === "yellow"
        ? "SARI — Çalışıyor, Yayın Öncesi Kalite Borçları Var"
        : "KIRMIZI — Kritik Riskler Mevcut";

  const verdictEn = scorecard.blocked
    ? "RED — Release Locked by Blocker Hard Gate"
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
      : (f.evidence.url ?? "project"),
    autoFixable: f.autoFixable,
  }));

  return {
    status: scorecard.status,
    blocked: scorecard.blocked,
    canPublish,
    overallScore: scorecard.overallScore,
    verdictTr,
    verdictEn,
    gauges,
    radarSvg: renderStudioRadarSvg(scorecard),
    repairCards,
    historyPoints: history.slice(-12).map((h) => ({
      timestamp: h.timestamp,
      score: h.overallScore,
      status: h.status,
    })),
  };
}
