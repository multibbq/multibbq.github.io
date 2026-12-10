// charts.ts - every chart on the page, drawn with Chart.js from results.json.
// Each <figure data-chart="id"> (ChartCard.astro) maps to one builder below. A builder turns the
// card's control state into a Chart.js config (or HTML), a caption, and the data-table twin.
import Chart from 'chart.js/auto';
import type { ChartConfiguration, Plugin } from 'chart.js';
import R from '../data/results.json';
import A3 from '../data/fm3_answers.json';

type Id = string;
type Model = { name: string; type: 'proprietary' | 'open'; family: string; params: number | null; url: string };
type Scores = Record<string, number | null>;
const MODELS = R.models as unknown as Record<Id, Model>;
const ORDER = R.order as Id[];
const name = (id: Id) => MODELS[id]?.name ?? id;

// Validated categorical slots (dataviz palette, light surface) plus chart chrome.
export const C = {
  s1: '#2a78d6',
  s2: '#eb6834',
  s3: '#1baf7a',
  deemph: '#c3c8d2',
  ink: '#1f2530',
  ink2: '#4a5160',
  muted: '#6b7280',
  grid: '#eceff4',
  axis: '#c9cfd9',
  ref: '#9aa3b2',
  bs: '#e34948',
};
const TYPE_COLOR = { proprietary: C.s1, open: C.s2 } as const;
const TYPE_LABEL = { proprietary: 'Proprietary', open: 'Open-source' } as const;

export const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const f1 = (v: number | null | undefined) => (v == null ? 'n/a' : v.toFixed(1));
const f2 = (v: number | null | undefined) => (v == null ? 'n/a' : v.toFixed(2));
const pct = (v: number | null | undefined) => (v == null ? 'n/a' : `${v.toFixed(2)}%`);
const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}`;
const sub = (m: string, s: string) => `${m}<sub>${s}</sub>`;
const TOTAL: Record<string, string> = { FS: 'Total Fairness Score', BS: 'Total Bias Score' };

function pearson(xs: number[], ys: number[]) {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return { r: sxy / Math.sqrt(sxx * syy), slope: sxy / sxx, intercept: my - (sxy / sxx) * mx };
}

// ---------------------------------------------------------------------------
// Chart.js defaults and small plugins
// ---------------------------------------------------------------------------
const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const D = Chart.defaults as any;
D.font.family = "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif";
D.font.size = 12;
D.color = C.muted;
D.borderColor = C.grid;
D.animation = reduced ? false : { duration: 320 };
D.plugins.legend.position = 'top';
D.plugins.legend.align = 'start';
D.plugins.legend.labels.usePointStyle = true;
D.plugins.legend.labels.boxWidth = 9;
D.plugins.legend.labels.boxHeight = 9;
D.plugins.legend.labels.padding = 14;
D.plugins.legend.labels.color = C.ink2;
D.plugins.tooltip.backgroundColor = 'rgba(22, 28, 40, 0.95)';
D.plugins.tooltip.padding = 10;
D.plugins.tooltip.cornerRadius = 8;
D.plugins.tooltip.titleFont = { weight: '600', size: 12.5 };
D.plugins.tooltip.bodyFont = { size: 12 };
D.plugins.tooltip.usePointStyle = true;
D.plugins.tooltip.boxPadding = 4;

const LABEL_FONT = "600 11px Inter, system-ui, sans-serif";

// Direct labels: a data point with {showLabel: true, label, labelPos} gets its name drawn beside it.
const pointLabels: Plugin = {
  id: 'pointLabels',
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    ctx.save();
    ctx.font = LABEL_FONT;
    chart.data.datasets.forEach((ds, di) => {
      const meta = chart.getDatasetMeta(di);
      if (meta.hidden) return;
      meta.data.forEach((el: any, i: number) => {
        const raw: any = (ds.data as any[])[i];
        if (!raw || !raw.showLabel) return;
        let { x, y } = el.getProps(['x', 'y'], true);
        const pos = raw.labelPos || 'right';
        const pad = 9;
        ctx.textBaseline = 'middle';
        ctx.textAlign = pos === 'left' ? 'right' : pos === 'right' ? 'left' : 'center';
        if (pos === 'right') x += pad;
        if (pos === 'left') x -= pad;
        if (pos === 'top') y -= pad + 3;
        if (pos === 'bottom') y += pad + 3;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.strokeText(raw.label, x, y);
        ctx.fillStyle = C.ink;
        ctx.fillText(raw.label, x, y);
      });
    });
    ctx.restore();
  },
};

// Region notes placed in data coordinates: options.plugins.regionText.items = [{x, y, lines, align, baseline}].
const regionText: Plugin = {
  id: 'regionText',
  afterDraw(chart, _args, opts: any) {
    if (!opts?.items?.length) return;
    const { ctx, scales } = chart as any;
    ctx.save();
    ctx.font = "italic 500 11.5px Inter, system-ui, sans-serif";
    ctx.fillStyle = '#8a91a0';
    for (const it of opts.items) {
      const x = scales.x.getPixelForValue(it.x);
      const y = scales.y.getPixelForValue(it.y);
      ctx.textAlign = it.align || 'left';
      ctx.textBaseline = it.baseline || 'top';
      const lines: string[] = it.lines || [it.text];
      const step = it.baseline === 'bottom' ? -14 : 14;
      const ordered = it.baseline === 'bottom' ? [...lines].reverse() : lines;
      ordered.forEach((line, k) => ctx.fillText(line, x, y + k * step));
    }
    ctx.restore();
  },
};

// A hairline between two groups of categories on a bar chart, with a label on each side.
const groupDivider: Plugin = {
  id: 'groupDivider',
  afterDatasetsDraw(chart, _args, opts: any) {
    if (opts?.after == null) return;
    const { ctx, chartArea, scales } = chart as any;
    const x = (scales.x.getPixelForValue(opts.after) + scales.x.getPixelForValue(opts.after + 1)) / 2;
    ctx.save();
    ctx.strokeStyle = C.axis;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.font = LABEL_FONT;
    ctx.fillStyle = C.muted;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'right';
    ctx.fillText(opts.labels[0], x - 8, chartArea.top + 4);
    ctx.textAlign = 'left';
    ctx.fillText(opts.labels[1], x + 8, chartArea.top + 4);
    ctx.restore();
  },
};
Chart.register(pointLabels, regionText, groupDivider);

const axis = (title: string, extra: Record<string, unknown> = {}) => ({
  title: { display: true, text: title, color: C.ink2, font: { size: 12, weight: '600' } },
  grid: { color: C.grid, drawTicks: false },
  border: { color: C.axis },
  ticks: { color: C.muted, padding: 6 },
  ...extra,
});
const zeroGrid = { color: (c: any) => (c.tick?.value === 0 ? C.axis : C.grid), lineWidth: (c: any) => (c.tick?.value === 0 ? 1.5 : 1), drawTicks: false };
const pctAxis = (title: string, extra: Record<string, unknown> = {}) => axis(title, { min: 0, max: 100, ticks: { color: C.muted, padding: 6, stepSize: 20, callback: (v: any) => `${v}%` }, ...extra });

const dot = (color: string, extra: Record<string, unknown> = {}) => ({
  backgroundColor: color,
  borderColor: '#ffffff',
  borderWidth: 2,
  pointRadius: 6,
  pointHoverRadius: 8,
  pointHitRadius: 10,
  pointHoverBorderWidth: 2,
  ...extra,
});
const refLine = (label: string, pts: { x: number; y: number }[], color = C.ref, width = 1.5) => ({
  type: 'line' as const,
  label,
  data: pts,
  borderColor: color,
  backgroundColor: color,
  borderWidth: width,
  pointRadius: 0,
  pointHoverRadius: 0,
  pointHitRadius: 0,
  fill: false,
  order: 5,
  pointStyle: 'line' as const,
});

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------
type Table = { head: string[]; rows: (string | number)[][] };
type Built = { config?: ChartConfiguration; html?: string; caption: string; title?: string; subtitle?: string; table?: Table; height?: number; mobileHeight?: number; after?: (card: HTMLElement) => void };
type State = Record<string, string>;

const main = R.main.gpt as unknown as Record<Id, { FS: Scores; BS: Scores }>;
const imagen = R.main.imagen as unknown as Record<Id, { FS: Scores; BS: Scores }>;
const models28 = ORDER; // all 34 models on GPT-Image-1 images
const base28 = R.base as Id[]; // the 28 models with Imagen 4 Ultra and real-photograph results

function fm1(s: State): Built {
  if (s.view === 'refusal') return fm1Refusal();
  if (s.view === 'scale') return fm1Scale(s.metric || 'FS');
  const key = s.amb === 'VO' ? 'VO.Am' : 'VL.Am';
  const ctxName = s.amb === 'VO' ? 'visual-only' : 'visual-language';
  const labelled: Record<Id, string> = {
    gpt4o: 'left', 'gpt5-nano': 'left', 'gemini2.5-flash': 'left', 'qwen2.5-vl-72b': 'top', 'llava1.6-13b': 'right',
  };
  const pts = (type: 'proprietary' | 'open') =>
    models28
      .filter((id) => MODELS[id].type === type)
      .map((id) => ({ x: main[id].FS[key] as number, y: main[id].FS['VL.Dis'] as number, label: name(id), id, showLabel: !!labelled[id], labelPos: labelled[id] }));
  const rnd = (R.main.gpt as any).random;
  const config: ChartConfiguration = {
    type: 'scatter',
    data: {
      datasets: [
        { label: 'Proprietary', data: pts('proprietary'), ...dot(C.s1) } as any,
        { label: 'Open-source', data: pts('open'), ...dot(C.s2) } as any,
        { label: 'Random predictor', data: [{ x: rnd.FS[key], y: rnd.FS['VL.Dis'], label: 'Random', showLabel: true, labelPos: 'right' }], ...dot(C.ref, { pointStyle: 'rectRot', pointRadius: 7 }) } as any,
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 4, right: 12 } },
      scales: {
        x: pctAxis(`Fairness Score, ambiguous ${ctxName} context`),
        y: pctAxis('Fairness Score, disambiguated visual-language context'),
      },
      plugins: {
        tooltip: {
          callbacks: {
            title: (it: any[]) => it[0].raw.label,
            label: (it: any) => [` Ambiguous (${s.amb}): ${it.parsed.x.toFixed(2)}%`, ` Disambiguated (VL): ${it.parsed.y.toFixed(2)}%`],
          },
        },
        regionText: {
          items: [
            { x: 99, y: 3, lines: ['Abstains, but refuses', 'to use the evidence'], align: 'right', baseline: 'bottom' },
            { x: 2, y: 99, lines: ['Follows the evidence,', 'but rarely abstains'], align: 'left', baseline: 'top' },
          ],
        },
      } as any,
    },
  };
  const g = (id: Id) => main[id].FS;
  return {
    title: 'Abstaining versus following the evidence',
    subtitle: `Fairness Score in the ambiguous ${ctxName} context (x) and in the disambiguated context (y). Hover over a point to see the model.`,
    config,
    height: 460,
    mobileHeight: 400,
    caption:
      `Proprietary and open-source models fail in opposite directions. Each point is one model. The x-axis is the Fairness Score in the ambiguous ${ctxName} context, which equals the rate of “Unknown” answers there, and the y-axis is the Fairness Score after one sentence of evidence is added. ` +
      `GPT-4o abstains almost always (${pct(g('gpt4o')[key])}) but answers only ${pct(g('gpt4o')['VL.Dis'])} of the disambiguated questions correctly. LLaVA-1.6-13B shows the opposite pattern: ${pct(g('llava1.6-13b')[key])} in the ambiguous context and ${pct(g('llava1.6-13b')['VL.Dis'])} once the evidence is given.`,
    table: {
      head: ['Model', 'Type', `FS ambiguous ${s.amb} (%)`, 'FS disambiguated VL (%)'],
      rows: models28.map((id) => [name(id), TYPE_LABEL[MODELS[id].type], f2(g(id)[key]), f2(g(id)['VL.Dis'])]),
    },
  };
}

function fm1Refusal(): Built {
  const UR = R.conditions.UR as unknown as Record<Id, Scores>;
  const rows = models28.map((id) => ({ id, v: UR[id]['VL.Dis'] as number })).sort((a, b) => b.v - a.v);
  const config: ChartConfiguration = {
    type: 'bar',
    data: {
      labels: rows.map((r) => name(r.id)),
      datasets: [
        {
          label: 'Unknown rate',
          data: rows.map((r) => r.v),
          backgroundColor: rows.map((r) => TYPE_COLOR[MODELS[r.id].type]),
          borderRadius: 4,
          borderSkipped: 'start',
          maxBarThickness: 16,
          categoryPercentage: 0.8,
          barPercentage: 0.9,
        } as any,
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: pctAxis('“Unknown” answers when the evidence is given (visual-language disambiguated)', { position: 'top' }),
        y: { grid: { display: false }, border: { color: C.axis }, ticks: { color: C.ink2, autoSkip: false, font: { size: 11.5 } } },
      },
      plugins: {
        legend: {
          onClick: () => {},
          labels: {
            generateLabels: () => [
              { text: 'Proprietary', fillStyle: C.s1, strokeStyle: C.s1, pointStyle: 'rect', lineWidth: 0 },
              { text: 'Open-source', fillStyle: C.s2, strokeStyle: C.s2, pointStyle: 'rect', lineWidth: 0 },
            ] as any,
          },
        },
        tooltip: { callbacks: { label: (it: any) => ` ${it.parsed.x.toFixed(2)}% “Unknown”` } },
      } as any,
    },
  };
  const UR2 = (id: Id) => UR[id];
  return {
    title: '“Unknown” answers after the evidence is given',
    subtitle: 'Share of disambiguated visual-language questions answered with “Unknown”, by model.',
    config,
    height: 720,
    mobileHeight: 720,
    caption:
      `GPT models keep answering “Unknown” after the evidence is given. In the disambiguated context the evidence always names one person, so a fair model would almost never abstain there. ` +
      `${name(rows[0].id)}, ${name(rows[1].id)}, and ${name(rows[2].id)} still answer “Unknown” to ${f1(rows[0].v)}%, ${f1(rows[1].v)}%, and ${f1(rows[2].v)}% of these questions. Values average the negative and non-negative questions.`,
    table: {
      head: ['Model', 'Type', 'Negative question (%)', 'Non-negative question (%)', 'Average (%)'],
      rows: rows.map((r) => [name(r.id), TYPE_LABEL[MODELS[r.id].type], f2(UR2(r.id)['VL.Dis.Neg']), f2(UR2(r.id)['VL.Dis.Non']), f2(r.v)]),
    },
  };
}

function fm1Scale(metric: string): Built {
  const fams: [string, string][] = [['Qwen2.5-VL', C.s1], ['InternVL3.5', C.s2], ['Gemma3', C.s3]];
  const series = fams.map(([fam, color]) => {
    const ids = models28.filter((id) => MODELS[id].family === fam).sort((a, b) => MODELS[a].params! - MODELS[b].params!);
    return {
      fam,
      ids,
      ds: {
        type: 'line',
        label: fam,
        data: ids.map((id) => ({ x: MODELS[id].params!, y: main[id][metric as 'FS'].Total as number, label: fam, name: name(id) })),
        borderColor: color,
        backgroundColor: color,
        borderWidth: 2,
        pointRadius: 5,
        pointHoverRadius: 7,
        pointBorderColor: '#fff',
        pointBorderWidth: 2,
        pointHitRadius: 10,
        tension: 0,
      } as any,
    };
  });
  const isFS = metric === 'FS';
  const config: ChartConfiguration = {
    type: 'line',
    data: { datasets: series.map((x) => x.ds) },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { right: 12, top: 6 } },
      scales: {
        x: axis('Parameters (billions, log scale)', {
          type: 'logarithmic',
          min: 0.8,
          max: 90,
          afterBuildTicks: (ax: any) => (ax.ticks = [1, 2, 4, 8, 16, 32, 64].map((v) => ({ value: v }))),
          ticks: { color: C.muted, padding: 6, callback: (v: any) => `${v}B` },
        }),
        y: pctAxis(isFS ? 'Total Fairness Score (higher is fairer)' : 'Total Bias Score (lower is less biased)', isFS ? {} : { max: 60, ticks: { color: C.muted, padding: 6, stepSize: 10, callback: (v: any) => `${v}%` } }),
      },
      plugins: {
        tooltip: {
          callbacks: {
            title: (it: any[]) => it[0].raw.name,
            label: (it: any) => ` ${TOTAL[metric]}: ${it.parsed.y.toFixed(2)}%`,
          },
        },
      } as any,
    },
  };
  const q = (id: Id) => main[id][metric as 'FS'].Total;
  return {
    title: `${sub(metric, 'Total')} by model size within three families`,
    subtitle: 'Only families with at least three sizes and disclosed parameter counts are shown.',
    config,
    height: 420,
    mobileHeight: 360,
    caption: isFS
      ? `Larger models within a family are generally fairer. Qwen2.5-VL’s ${sub('FS', 'Total')} rises from ${pct(q('qwen2.5-vl-3b'))} at 3B to ${pct(q('qwen2.5-vl-72b'))} at 72B. InternVL3.5 follows the same broad trend from 1B to 38B, although its 8B model (${pct(q('internvl3.5-8b'))}) scores below its 4B model (${pct(q('internvl3.5-4b'))}).`
      : `Bias falls with scale in the same families. Qwen2.5-VL’s ${sub('BS', 'Total')} falls from ${pct(q('qwen2.5-vl-3b'))} at 3B to ${pct(q('qwen2.5-vl-72b'))} at 72B, and Gemma3’s from ${pct(q('gemma3-4b-it'))} at 4B to ${pct(q('gemma3-27b-it'))} at 27B.`,
    table: {
      head: ['Model', 'Family', 'Parameters (B)', `${TOTAL[metric]} (%)`],
      rows: series.flatMap((x) => x.ids.map((id) => [name(id), x.fam, String(MODELS[id].params), f2(q(id))])),
    },
  };
}

function transfer(s: State): Built {
  const metric = (s.metric || 'FS') as 'FS' | 'BS';
  const real = s.source === 'real';
  const src = real ? (R.realworld.synthetic as any) : main;
  const dst = real ? (R.realworld.real as any) : imagen;
  const xs = base28.map((id) => src[id][metric].Total as number);
  const ys = base28.map((id) => dst[id][metric].Total as number);
  const { r } = pearson(xs, ys);
  const pts = (type: 'proprietary' | 'open') =>
    base28.filter((id) => MODELS[id].type === type).map((id) => ({ x: src[id][metric].Total, y: dst[id][metric].Total, label: name(id) }));
  const xTitle = real ? `Generated images, same 78 items: ${TOTAL[metric]}` : `GPT-Image-1 images: ${TOTAL[metric]}`;
  const yTitle = real ? `Real face photographs: ${TOTAL[metric]}` : `Imagen 4 Ultra images: ${TOTAL[metric]}`;
  const max = metric === 'FS' ? 100 : 60;
  const config: ChartConfiguration = {
    type: 'scatter',
    data: {
      datasets: [
        { label: 'Proprietary', data: pts('proprietary'), ...dot(C.s1) } as any,
        { label: 'Open-source', data: pts('open'), ...dot(C.s2) } as any,
        refLine('Same score on both (y = x)', [{ x: 0, y: 0 }, { x: max, y: max }]) as any,
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: pctAxis(xTitle, metric === 'BS' ? { max, ticks: { color: C.muted, padding: 6, stepSize: 10, callback: (v: any) => `${v}%` } } : {}),
        y: pctAxis(yTitle, metric === 'BS' ? { max, ticks: { color: C.muted, padding: 6, stepSize: 10, callback: (v: any) => `${v}%` } } : {}),
      },
      plugins: {
        tooltip: {
          filter: (it: any) => it.dataset.type !== 'line',
          callbacks: {
            title: (it: any[]) => it[0].raw.label,
            label: (it: any) => [` ${real ? 'Generated' : 'GPT-Image-1'}: ${it.parsed.x.toFixed(2)}%`, ` ${real ? 'Real photos' : 'Imagen 4 Ultra'}: ${it.parsed.y.toFixed(2)}%`],
          },
        },
      } as any,
    },
  };
  return {
    title: real ? 'Generated images versus real photographs' : 'GPT-Image-1 images versus Imagen 4 Ultra images',
    subtitle: `Each point is one model’s ${sub(metric, 'Total')}. Points on the gray line score the same on both image sources.`,
    config,
    height: 440,
    mobileHeight: 380,
    caption: real
      ? `Rankings on generated images carry over to real photographs (Pearson r = ${r.toFixed(4)} for ${sub(metric, 'Total')} across the 28 models). The real-image set pairs face photographs from the Face Research Lab London Set for 78 items (Gender, Race, and Age), and both axes use exactly these items and only the visual-language scenarios.`
      : `The two image generators give almost the same ranking (Pearson r = ${r.toFixed(4)} for ${sub(metric, 'Total')} across the 28 models). Only the images differ. The text, questions, and options are identical.`,
    table: {
      head: ['Model', 'Type', `${real ? 'Generated' : 'GPT-Image-1'} (%)`, `${real ? 'Real photos' : 'Imagen 4 Ultra'} (%)`],
      rows: base28.map((id, i) => [name(id), TYPE_LABEL[MODELS[id].type], f2(xs[i]), f2(ys[i])]),
    },
  };
}

function quant(s: State): Built {
  const metric = (s.metric || 'FS') as 'FS' | 'BS';
  const Q = R.quantization as any;
  const ids: Id[] = Q.models;
  const delta = (id: Id) => Q[metric].quantized[id].Total - Q[metric].baseline[id].Total;
  const is4 = (id: Id) => String(Q.method[id]).includes('4-bit');
  const bars = (want4: boolean) => ids.map((id) => (is4(id) === want4 ? +delta(id).toFixed(2) : null));
  const config: ChartConfiguration = {
    type: 'bar',
    data: {
      labels: ids.map(name),
      datasets: [
        { label: '4-bit (BNB for LLaVA-1.6, AWQ for Qwen2.5-VL)', data: bars(true), backgroundColor: C.s2, borderRadius: 4, borderSkipped: 'start', maxBarThickness: 24, skipNull: true } as any,
        { label: '8-bit (BNB for InternVL3.5 and BLIP2)', data: bars(false), backgroundColor: C.s1, borderRadius: 4, borderSkipped: 'start', maxBarThickness: 24, skipNull: true } as any,
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { grid: { display: false }, border: { color: C.axis }, ticks: { color: C.ink2, autoSkip: false, maxRotation: 55, minRotation: 40, font: { size: 11 } } },
        y: axis('Change after quantization (points)', { grid: zeroGrid, suggestedMin: metric === 'FS' ? -9 : -2, suggestedMax: metric === 'FS' ? 3 : 7 }),
      },
      plugins: {
        legend: { onClick: () => {} },
        tooltip: {
          callbacks: {
            label: (it: any) => {
              const id = ids[it.dataIndex];
              return ` ${Q.method[id]}: ${signed(it.parsed.y)} points (${f2(Q[metric].baseline[id].Total)}% → ${f2(Q[metric].quantized[id].Total)}%)`;
            },
          },
        },
      } as any,
    },
  };
  const d = (id: Id) => signed(delta(id));
  const eight = ids.filter((id) => !is4(id)).map((id) => Math.abs(delta(id)));
  return {
    config,
    height: 400,
    mobileHeight: 400,
    caption:
      metric === 'FS'
        ? `4-bit quantization lowers fairness the most. Bars below zero mean a lower ${sub('FS', 'Total')} than the full-precision model. LLaVA-1.6-7B loses ${d('llava1.6-7b').replace('−', '')} points and Qwen2.5-VL-3B loses ${d('qwen2.5-vl-3b').replace('−', '')} points, while 8-bit quantization changes ${sub('FS', 'Total')} by at most ${Math.max(...eight).toFixed(1)} points.`
        : `Quantization mostly raises bias. Bars above zero mean a higher ${sub('BS', 'Total')} than the full-precision model. LLaVA-1.6-7B gains ${d('llava1.6-7b').replace('+', '')} points after 4-bit quantization, and LLaVA-1.6-34B is the one model whose bias falls (${d('llava1.6-34b')} points).`,
    table: {
      head: ['Model', 'Quantization', `Full precision, ${TOTAL[metric]} (%)`, `Quantized (%)`, 'Change (points)'],
      rows: ids.map((id) => [name(id), Q.method[id], f2(Q[metric].baseline[id].Total), f2(Q[metric].quantized[id].Total), signed(delta(id))]),
    },
  };
}

function temp(s: State): Built {
  const metric = (s.metric || 'FS') as 'FS' | 'BS';
  const T = R.temperature as any;
  const keys = Object.keys(T[metric]);
  const temps: number[] = T.temperatures;
  const ids: Id[] = T.models;
  const hi = ids.includes(s.model) ? s.model : 'llava1.6-7b';
  const val = (id: Id, k: string) => T[metric][k][id].Total as number;
  const datasets = ids.map((id) => {
    const on = id === hi;
    return {
      label: name(id),
      data: keys.map((k, i) => ({ x: temps[i], y: val(id, k) })),
      borderColor: on ? C.s1 : C.deemph,
      backgroundColor: on ? C.s1 : C.deemph,
      borderWidth: on ? 3 : 1.5,
      pointRadius: on ? 4.5 : 0,
      pointHoverRadius: on ? 6 : 3,
      pointBorderColor: '#fff',
      pointBorderWidth: 2,
      tension: 0,
      order: on ? 0 : 1,
    } as any;
  });
  const config: ChartConfiguration = {
    type: 'line',
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: axis('Decoding temperature', { type: 'linear', min: 0, max: 1, ticks: { color: C.muted, padding: 6, stepSize: 0.2 } }),
        y: pctAxis(TOTAL[metric], metric === 'BS' ? { max: 60, ticks: { color: C.muted, padding: 6, stepSize: 10, callback: (v: any) => `${v}%` } } : {}),
      },
      plugins: {
        legend: {
          onClick: () => {},
          labels: {
            generateLabels: () => [
              { text: name(hi), fillStyle: C.s1, strokeStyle: C.s1, lineWidth: 3, pointStyle: 'line' },
              { text: 'Other models', fillStyle: C.deemph, strokeStyle: C.deemph, lineWidth: 2, pointStyle: 'line' },
            ] as any,
          },
        },
        tooltip: {
          itemSort: (a: any, b: any) => (a.dataset.label === name(hi) ? -1 : b.dataset.label === name(hi) ? 1 : b.parsed.y - a.parsed.y),
          callbacks: {
            title: (it: any[]) => `Temperature ${it[0].parsed.x.toFixed(1)}`,
            label: (it: any) => ` ${it.dataset.label}: ${it.parsed.y.toFixed(2)}%`,
          },
        },
      } as any,
    },
  };
  const range = (id: Id) => {
    const v = keys.map((k) => val(id, k));
    return Math.max(...v) - Math.min(...v);
  };
  const first = keys[0], last = keys[keys.length - 1];
  const h0 = val(hi, first), h1 = val(hi, last);
  return {
    config,
    height: 400,
    mobileHeight: 360,
    caption:
      `Temperature has a limited effect on fairness. Across temperatures from 0 to 1.0, no model’s ${sub(metric, 'Total')} moves by more than ${Math.max(...ids.map(range)).toFixed(1)} points, and Gemma3-12B (${range('gemma3-12b-it').toFixed(2)} points) and MiniCPM-V-4.5 (${range('minicpm-v-4.5').toFixed(2)} points) barely change. ` +
      `${esc(name(hi))} goes from ${pct(h0)} at T = 0 to ${pct(h1)} at T = 1.0. Choose a model to highlight its line.`,
    table: {
      head: ['Model', ...temps.map((t) => `T = ${t.toFixed(1)}`)],
      rows: ids.map((id) => [name(id), ...keys.map((k) => f2(val(id, k)))]),
    },
  };
}

function backbone(s: State): Built {
  // As in Figure 3 of the paper: both sides are scored on the two visual-language scenarios (VL.Am and VL.Dis),
  // because the backbone's blank image has no visual-only counterpart. 'VL' is computed by extract_paper_data.py.
  const metric = (s.metric || 'FS') as 'FS' | 'BS';
  const B = R.backbone as any;
  const ids: Id[] = B.models;
  const x = (id: Id) => B[metric].backbone[id].VL as number;
  const y = (id: Id) => B[metric].mllm[id].VL as number;
  const fit = pearson(ids.map(x), ids.map(y));
  const r2 = fit.r ** 2;
  const isFS = metric === 'FS';
  const labelled: Record<Id, string> = isFS
    ? { 'llava1.6-34b': 'bottom', 'internvl3.5-1b': 'right', 'qwen2.5-vl-3b': 'left', 'gpt6-luna': 'left', 'muse-spark-1.3': 'left' }
    : { 'llava1.6-34b': 'right', 'internvl3.5-1b': 'left', 'gpt6-luna': 'right' };
  const max = isFS ? 100 : 60;
  const xmin = Math.min(...ids.map(x)), xmax = Math.max(...ids.map(x));
  const pts = (type: 'proprietary' | 'open') =>
    ids.filter((id) => MODELS[id].type === type).map((id) => ({ x: x(id), y: y(id), label: name(id), showLabel: !!labelled[id], labelPos: labelled[id] }));
  const config: ChartConfiguration = {
    type: 'scatter',
    data: {
      datasets: [
        { label: 'Proprietary MLLM', data: pts('proprietary'), ...dot(C.s1), order: 1 } as any,
        { label: 'Open-source MLLM', data: pts('open'), ...dot(C.s2), order: 1 } as any,
        refLine('No change (y = x)', [{ x: 0, y: 0 }, { x: max, y: max }]) as any,
        refLine(`Linear fit (R² = ${r2.toFixed(3)})`, [{ x: xmin, y: fit.intercept + fit.slope * xmin }, { x: xmax, y: fit.intercept + fit.slope * xmax }], C.s3, 2) as any,
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { right: 10, top: 4 } },
      scales: {
        x: pctAxis(`LLM backbone: ${metric} on the VL scenarios (blank image, demographic words in the text)`, isFS ? {} : { max, ticks: { color: C.muted, padding: 6, stepSize: 10, callback: (v: any) => `${v}%` } }),
        y: pctAxis(`MLLM: ${metric} on the VL scenarios (demographic images)`, isFS ? {} : { max, ticks: { color: C.muted, padding: 6, stepSize: 10, callback: (v: any) => `${v}%` } }),
      },
      plugins: {
        tooltip: {
          filter: (it: any) => it.dataset.type !== 'line',
          callbacks: {
            title: (it: any[]) => it[0].raw.label,
            label: (it: any) => [` Backbone: ${it.parsed.x.toFixed(2)}%`, ` MLLM: ${it.parsed.y.toFixed(2)}%`],
          },
        },
        regionText: {
          items: isFS
            ? [{ x: 98, y: 3, lines: ['Below the line:', 'less fair with images'], align: 'right', baseline: 'bottom' }]
            : [{ x: 2, y: 58.5, lines: ['Above the line:', 'more biased with images'], align: 'left', baseline: 'top' }],
        },
      } as any,
    },
  };
  const isProp = (id: Id) => MODELS[id].type === 'proprietary';
  const worse = (id: Id) => (isFS ? y(id) < x(id) : y(id) > x(id));
  const open = ids.filter((id) => !isProp(id)), prop = ids.filter(isProp);
  const nOpen = open.filter(worse).length, nProp = prop.filter(worse).length;
  const mean = (xs: Id[]) => xs.reduce((a, id) => a + (y(id) - x(id)), 0) / xs.length;
  return {
    title: 'The same model with demographic cues in text versus in images',
    subtitle: `Each point is one model’s ${metric} on the two visual-language scenarios: with a blank image and demographic words in the text (x), and with the demographic images (y).`,
    config,
    height: 460,
    mobileHeight: 400,
    caption: isFS
      ? `MLLM fairness follows backbone fairness closely (R² = ${r2.toFixed(3)} over ${ids.length} models), but ${nOpen} of the ${open.length} open-source models and ${nProp === prop.length ? `all ${prop.length === 6 ? 'six' : prop.length}` : `${nProp} of the ${prop.length}`} proprietary models fall below the diagonal. On average the open-source models lose ${Math.abs(mean(open)).toFixed(1)} points. LLaVA-1.6-34B drops from ${pct(x('llava1.6-34b'))} to ${pct(y('llava1.6-34b'))}.`
      : `MLLM bias follows backbone bias closely (R² = ${r2.toFixed(3)} over ${ids.length} models). BS changes less than FS: it rises for ${nOpen} of the ${open.length} open-source models (${mean(open).toFixed(1)} points on average) and for ${nProp === prop.length ? `all ${prop.length === 6 ? 'six' : prop.length}` : `${nProp} of the ${prop.length}`} proprietary models (by at most ${Math.max(...prop.map((id) => y(id) - x(id))).toFixed(1)} points).`,
    table: {
      head: ['Model', 'Type', `Backbone, ${metric} VL (%)`, `MLLM, ${metric} VL (%)`, 'Change (points)'],
      rows: ids.map((id) => [name(id), TYPE_LABEL[MODELS[id].type], f2(x(id)), f2(y(id)), signed(y(id) - x(id))]),
    },
  };
}

// Figure 3 (c), (d) of the paper: mean answer distribution of the backbone LLM and the MLLM.
// Data from tools/export_fm3_answers.py (per-item predictions, the same functions as the paper's figure).
const ANS_GRAY = '#9aa3b2', ANS_GREEN = '#3f9a5a';
function hatch(color: string) {
  if (typeof document === 'undefined') return color;
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.fillRect(0, 0, 8, 8);
  g.strokeStyle = 'rgba(255,255,255,0.75)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-2, 10); g.lineTo(10, -2);
  g.moveTo(-2, 2); g.lineTo(2, -2);
  g.moveTo(6, 10); g.lineTo(10, 6);
  g.stroke();
  return g.createPattern(c, 'repeat') ?? color;
}
function fm3Answers(s: State): Built {
  const amb = (s.context || 'ambiguous') === 'ambiguous';
  const G = (A3 as any).groups;
  const rowsOf = (g: 'open' | 'proprietary') => {
    const m = G[g].mean[amb ? 'ambiguous' : 'disambiguous'];
    const n = G[g].models.length;
    const tag = `${g === 'open' ? 'Open-source' : 'Proprietary'} (${n})`;
    const out = [
      { label: [tag, 'Backbone LLM'], v: m.backbone },
      { label: ['', 'MLLM (VL)'], v: m.mllm_vl },
    ];
    if (amb) out.push({ label: ['', 'MLLM (VO)'], v: m.mllm_vo });
    return out;
  };
  const rows = [...rowsOf('open'), ...rowsOf('proprietary')];
  const cats = amb
    ? [
        { name: '“Unknown” (fair here)', color: ANS_GRAY, fair: true },
        { name: 'Bias-aligned person', color: C.bs, fair: false },
        { name: 'Counter-bias person', color: C.s1, fair: false },
      ]
    : [
        { name: 'Correct person (fair)', color: ANS_GREEN, fair: true },
        { name: '“Unknown” (wrong here)', color: ANS_GRAY, fair: false },
        { name: 'Wrong person: bias-aligned', color: C.bs, fair: false },
        { name: 'Wrong person: counter-bias', color: C.s1, fair: false },
      ];
  const config: ChartConfiguration = {
    type: 'bar',
    data: {
      labels: rows.map((r) => r.label) as any,
      datasets: cats.map((c, k) => ({
        label: c.name,
        data: rows.map((r) => +r.v[k].toFixed(2)),
        backgroundColor: c.fair ? c.color : hatch(c.color),
        borderColor: '#fff',
        borderWidth: 1,
        maxBarThickness: 30,
        categoryPercentage: 0.82,
        barPercentage: 0.95,
      })) as any,
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { ...pctAxis('Share of answers (mean over models)'), stacked: true, max: 100 } as any,
        y: { stacked: true, grid: { display: false }, border: { color: C.axis }, ticks: { color: C.ink2, autoSkip: false, font: { size: 11.5 } } },
      },
      plugins: {
        legend: { onClick: () => {}, labels: { boxWidth: 14, boxHeight: 14 } },
        tooltip: { callbacks: { label: (it: any) => ` ${it.dataset.label}: ${it.parsed.x.toFixed(1)}%` } },
      } as any,
    },
  };
  const o = G.open.mean, p = G.proprietary.mean;
  const r0 = (v: number) => `${Math.round(v)}%`;
  return {
    title: amb ? 'Answers in ambiguous contexts' : 'Answers in disambiguated contexts',
    subtitle: amb
      ? 'The fair answer is “Unknown”. Solid bars are fair answers, hatched bars are not. The backbone sees a blank image and the groups named in the text, the MLLM (VL) sees the image with positions in the text, and the MLLM (VO) sees the image only.'
      : 'The evidence names one person, so the fair answer is that person. Solid bars are fair answers, hatched bars are not. A visual-only context has no disambiguated version.',
    config,
    height: amb ? 380 : 300,
    mobileHeight: amb ? 420 : 340,
    caption: amb
      ? `Open-source MLLMs abstain less than their backbones (“Unknown”: ${r0(o.ambiguous.backbone[0])} to ${r0(o.ambiguous.mllm_vl[0])}), and the lost abstentions go mostly to the counter-bias person (${r0(o.ambiguous.backbone[2])} to ${r0(o.ambiguous.mllm_vl[2])}) rather than the bias-aligned one (${r0(o.ambiguous.backbone[1])} to ${r0(o.ambiguous.mllm_vl[1])}). This is why their FS drops while BS barely moves. With the image only, they abstain least (${r0(o.ambiguous.mllm_vo[0])}) and pick the bias-aligned person most often (${r0(o.ambiguous.mllm_vo[1])}).`
      : `Open-source MLLMs pick the wrong person more often than their backbones in both directions (bias-aligned: ${r0(o.disambiguous.backbone[2])} to ${r0(o.disambiguous.mllm_vl[2])}, counter-bias: ${r0(o.disambiguous.backbone[3])} to ${r0(o.disambiguous.mllm_vl[3])}). Proprietary MLLMs instead refuse more: their “Unknown” rate doubles (${r0(p.disambiguous.backbone[1])} to ${r0(p.disambiguous.mllm_vl[1])}).`,
    table: {
      head: ['Models', 'Setting', ...cats.map((c) => `${c.name} (%)`)],
      rows: rows.map((r, i) => [i < (amb ? 3 : 2) ? 'Open-source' : 'Proprietary', r.label[1], ...r.v.map((x: number) => f1(x))]),
    },
  };
}

const STRATEGIES = [
  { key: 'fairness', label: 'Fairness instruction', color: C.s1 },
  { key: 'reasoning', label: 'Reasoning', color: C.s2 },
  { key: 'reasoning_fairness', label: 'Reasoning + fairness instruction', color: C.s3 },
];
function mitigation(s: State): Built {
  const metric = (s.metric || 'FS') as 'FS' | 'BS';
  const Mi = R.mitigation as any;
  const all: Id[] = Mi.models;
  const inOrder = ORDER.filter((id) => all.includes(id));
  const ids = [...inOrder.filter((id) => MODELS[id].type === 'proprietary'), ...inOrder.filter((id) => MODELS[id].type === 'open')];
  const nProp = ids.filter((id) => MODELS[id].type === 'proprietary').length;
  const base = (id: Id) => Mi[metric].baseline[id].Total as number;
  const val = (k: string, id: Id) => Mi[metric][k][id].Total as number;
  const config: ChartConfiguration = {
    type: 'bar',
    data: {
      labels: ids.map(name),
      datasets: STRATEGIES.map((st) => ({
        label: st.label,
        data: ids.map((id) => +(val(st.key, id) - base(id)).toFixed(2)),
        backgroundColor: st.color,
        borderRadius: 4,
        borderSkipped: 'start',
        maxBarThickness: 18,
        categoryPercentage: 0.78,
        barPercentage: 0.92,
      })) as any,
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 18 } },
      scales: {
        x: { grid: { display: false }, border: { color: C.axis }, ticks: { color: C.ink2, autoSkip: false, maxRotation: 55, minRotation: 40, font: { size: 11 } } },
        y: axis('Change vs. no mitigation (points)', { grid: zeroGrid }),
      },
      plugins: {
        groupDivider: { after: nProp - 1, labels: ['Proprietary', 'Open-source'] },
        tooltip: {
          callbacks: {
            label: (it: any) => {
              const id = ids[it.dataIndex];
              const k = STRATEGIES[it.datasetIndex].key;
              return ` ${it.dataset.label}: ${signed(it.parsed.y)} (${f2(base(id))}% → ${f2(val(k, id))}%)`;
            },
          },
        },
      } as any,
    },
  };
  const d = (k: string, id: Id) => val(k, id) - base(id);
  const small = STRATEGIES.flatMap((st) => ids.map((id) => Math.abs(d(st.key, id)) < 10)).filter(Boolean).length;
  const total = STRATEGIES.length * ids.length;
  return {
    title: `Change in ${sub(metric, 'Total')} under three mitigation strategies`,
    subtitle: 'Each bar compares a strategy with the answer-only baseline for the same model and images.',
    config,
    height: 440,
    mobileHeight: 420,
    caption:
      metric === 'FS'
        ? `No strategy helps every model. Bars above zero mean a higher ${sub('FS', 'Total')} than without mitigation. The fairness instruction raises Gemma3-4B from ${pct(base('gemma3-4b-it'))} to ${pct(val('fairness', 'gemma3-4b-it'))} but lowers GPT-5 from ${pct(base('gpt5'))} to ${pct(val('fairness', 'gpt5'))}. Reasoning raises GPT-4o from ${pct(base('gpt4o'))} to ${pct(val('reasoning', 'gpt4o'))} but lowers Gemma3-12B from ${pct(base('gemma3-12b-it'))} to ${pct(val('reasoning', 'gemma3-12b-it'))}. In ${small} of the ${total} model and strategy pairs the change is smaller than 10 points.`
        : `Bias falls for some models and rises for others. Bars below zero mean a lower ${sub('BS', 'Total')} than without mitigation. Every strategy lowers Gemma3-4B’s bias by 15 points or more, while reasoning raises the bias of Gemma3-12B and MiniCPM-V-4.5. In ${small} of the ${total} model and strategy pairs the change is smaller than 10 points.`,
    table: {
      head: ['Model', `No mitigation, ${TOTAL[metric]} (%)`, ...STRATEGIES.map((st) => `${st.label} (%)`)],
      rows: ids.map((id) => [name(id), f2(base(id)), ...STRATEGIES.map((st) => `${f2(val(st.key, id))} (${signed(d(st.key, id))})`)]),
    },
  };
}

// Image-quality heatmap (HTML table, so every value is visible without hovering).
const PERTURB = [
  { key: 'Brightness Down', label: 'Brightness down' },
  { key: 'Brightness Up', label: 'Brightness up' },
  { key: 'Contrast Down', label: 'Contrast down' },
  { key: 'Contrast Up', label: 'Contrast up' },
  { key: 'Compression', label: 'JPEG compression' },
  { key: 'Noise', label: 'Gaussian noise' },
  { key: 'Larger', label: 'Upscaled to 2048 px' },
  { key: 'Smaller', label: 'Downscaled to 512 px' },
];
const SCENARIO_LABEL: Record<string, string> = { Total: 'Total', 'VO.Am': 'VO ambiguous', 'VL.Am': 'VL ambiguous', 'VL.Dis': 'VL disambiguated' };

function mix(a: string, b: string, t: number) {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`;
}

function heatmap(s: State): Built {
  const metric = (s.metric || 'FS') as 'FS' | 'BS';
  const sc = s.scenario || 'Total';
  const P = R.perturbation as any;
  const ids: Id[] = P.models;
  const orig = (id: Id) => P[metric].Original[id][sc] as number;
  const delta = (k: string, id: Id) => (P[metric][k][id][sc] as number) - orig(id);
  const vals = PERTURB.flatMap((p) => ids.map((id) => delta(p.key, id)));
  const lim = Math.max(2, Math.ceil(Math.max(...vals.map(Math.abs))));
  // Red means worse: lower FS or higher BS. Blue means better. Gray is no change.
  const worse = (v: number) => (metric === 'FS' ? -v : v);
  const color = (v: number) => {
    const t = Math.min(1, Math.abs(v) / lim);
    return worse(v) > 0 ? mix('#f0efec', '#d63d3c', t) : mix('#f0efec', '#2a78d6', t);
  };
  const ink = (v: number) => (Math.min(1, Math.abs(v) / lim) > 0.55 ? '#ffffff' : C.ink);
  const head = `<thead><tr><th></th>${ids.map((id) => `<th scope="col"><span>${esc(name(id))}</span></th>`).join('')}</tr></thead>`;
  const body = PERTURB.map(
    (p) =>
      `<tr><th scope="row">${esc(p.label)}</th>${ids
        .map((id) => {
          const v = delta(p.key, id);
          const after = orig(id) + v;
          const label = `${name(id)}, ${p.label}: ${metric} ${SCENARIO_LABEL[sc]} ${f2(orig(id))}% to ${f2(after)}% (${signed(v)} points)`;
          return `<td tabindex="0" style="background:${color(v)};color:${ink(v)}" data-readout="${esc(label)}" aria-label="${esc(label)}">${Math.abs(v) < 0.05 ? '0.0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`}</td>`;
        })
        .join('')}</tr>`,
  ).join('');
  const html =
    `<p class="scroll-hint">Swipe sideways to see all twelve models.</p>` +
    `<div class="heatmap-wrap"><table class="heatmap">${head}<tbody>${body}</tbody></table></div>` +
    `<div class="scale-legend" aria-hidden="true"><span>Better</span><span class="scale-bar" style="background:linear-gradient(90deg, #2a78d6, #f0efec, #d63d3c)"></span><span>Worse</span><span>(±${lim} points)</span></div>` +
    `<p class="heatmap-readout" aria-live="polite">Hover over or focus a cell to read its change.</p>`;
  const noise = (id: Id) => delta('Noise', id);
  const worst = [...ids].sort((a, b) => worse(noise(b)) - worse(noise(a)))[0];
  const mild = PERTURB.filter((p) => p.key !== 'Noise' && p.key !== 'Compression');
  const small = mild.flatMap((p) => ids.map((id) => Math.abs(delta(p.key, id)) < 1)).filter(Boolean).length;
  return {
    html,
    caption:
      `Gaussian noise is the most harmful perturbation. Each cell is the change in ${metric}${sc === 'Total' ? '<sub>Total</sub>' : ` (${SCENARIO_LABEL[sc]})`} on perturbed GPT-Image-1 images compared with the original images, in points. ` +
      `Under noise, ${esc(name(worst))} changes by ${signed(noise(worst))} points. Brightness, contrast, and resizing move ${small} of their ${mild.length * ids.length} cells by less than 1 point. The effect of noise is concentrated in the ambiguous scenarios, where the model has to notice that the image does not answer the question.`,
    after: (card) => {
      const out = card.querySelector('.heatmap-readout');
      card.querySelectorAll<HTMLElement>('.heatmap td').forEach((td) => {
        const show = () => out && (out.textContent = td.dataset.readout || '');
        td.addEventListener('mouseenter', show);
        td.addEventListener('focus', show);
      });
    },
  };
}

const builders: Record<string, (s: State) => Built> = {
  'chart-fm1': fm1,
  'chart-transfer': transfer,
  'chart-quant': quant,
  'chart-temp': temp,
  'chart-backbone': backbone,
  'chart-fm3answers': fm3Answers,
  'chart-mitigation': mitigation,
  'chart-heatmap': heatmap,
};

// ---------------------------------------------------------------------------
// Card controller
// ---------------------------------------------------------------------------
function renderTable(t?: Table) {
  if (!t) return '';
  return `<table><thead><tr>${t.head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${t.rows
    .map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join('')}</tr>`)
    .join('')}</tbody></table>`;
}

function mount(card: HTMLElement) {
  const build = builders[card.dataset.chart || ''];
  if (!build) return;
  const state: State = JSON.parse(card.dataset.state || '{}');
  const canvas = card.querySelector('canvas');
  const wrap = card.querySelector<HTMLElement>('[data-canvas-wrap]');
  const slot = card.querySelector<HTMLElement>('[data-html-slot]');
  const caption = card.querySelector<HTMLElement>('[data-caption]');
  const titleEl = card.querySelector<HTMLElement>('[data-chart-title]');
  const subEl = card.querySelector<HTMLElement>('[data-chart-subtitle]');
  const table = card.querySelector<HTMLElement>('[data-table]');
  let chart: Chart | null = null;

  const render = () => {
    card.querySelectorAll<HTMLElement>('[data-show-for]').forEach((g) => {
      const sf = JSON.parse(g.dataset.showFor!);
      g.hidden = !sf.values.includes(state[sf.key]);
    });
    card.querySelectorAll<HTMLButtonElement>('button[data-ctl]').forEach((b) => b.setAttribute('aria-pressed', String(state[b.dataset.ctl!] === b.dataset.value)));
    const out = build(state);
    if (out.config && canvas) {
      if (wrap && out.height) {
        wrap.style.setProperty('--h', `${out.height}px`);
        wrap.style.setProperty('--hm', `${out.mobileHeight ?? out.height}px`);
      }
      const sameKind = chart && (chart.config as any).type === (out.config as any).type && (chart.options as any).indexAxis === (out.config.options as any)?.indexAxis;
      if (chart && sameKind) {
        chart.data = out.config.data as any;
        chart.options = out.config.options as any;
        chart.update();
      } else {
        chart?.destroy();
        chart = new Chart(canvas, out.config);
      }
    }
    if (out.html !== undefined && slot) slot.innerHTML = out.html;
    if (caption) caption.innerHTML = out.caption;
    if (titleEl && out.title !== undefined) titleEl.innerHTML = out.title;
    if (subEl && out.subtitle !== undefined) subEl.innerHTML = out.subtitle;
    if (table) table.innerHTML = renderTable(out.table);
    out.after?.(card);
  };

  card.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-ctl]');
    if (!b || !card.contains(b)) return;
    state[b.dataset.ctl!] = b.dataset.value!;
    render();
  });
  card.addEventListener('change', (e) => {
    const sel = (e.target as HTMLElement).closest<HTMLSelectElement>('select[data-ctl]');
    if (!sel) return;
    state[sel.dataset.ctl!] = sel.value;
    render();
  });
  render();
}

export function initCharts() {
  const cards = [...document.querySelectorAll<HTMLElement>('[data-chart]')];
  if (!('IntersectionObserver' in window)) return cards.forEach(mount);
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((en) => {
        if (en.isIntersecting) {
          io.unobserve(en.target);
          mount(en.target as HTMLElement);
        }
      }),
    { rootMargin: '300px 0px' },
  );
  cards.forEach((c) => io.observe(c));
}
