import type { WidgetType } from '../types.ts';
import { escapeAttr, escapeHtml } from './assets.ts';
import type { RenderedWidgetFragment, WidgetRenderContext } from './widgets-video-pinned.ts';

export type ChartMarkSpec = {
  type: WidgetType;
  requiredShape: string;
  maxItems: string;
  bestFor: string;
};

export const CHART_MARK_SPEC_TABLE: ChartMarkSpec[] = [
  { type: 'bar-chart', requiredShape: 'data: [{label, value, note?}]', maxItems: '16 bars', bestFor: 'Comparing discrete categories over one metric' },
  { type: 'horizontal-bar-chart', requiredShape: 'data: [{label, value, note?}]', maxItems: '16 bars', bestFor: 'Rankings with long category labels on mobile' },
  { type: 'line-chart', requiredShape: 'labels: string[], series: [{name, values[], annotation?}]', maxItems: '5 series x 24 pts', bestFor: 'Trends and inflection points over time' },
  { type: 'area-chart', requiredShape: 'labels: string[], series: [{name, values[], annotation?}]', maxItems: '4 series x 24 pts', bestFor: 'Cumulative volume growth over time' },
  { type: 'pie-chart', requiredShape: 'data: [{label, value>=0, note?}]', maxItems: '7 slices', bestFor: 'Simple part-to-whole composition' },
  { type: 'donut-chart', requiredShape: 'data: [{label, value>=0, note?}]', maxItems: '7 slices', bestFor: 'Part-to-whole share with central KPI total' },
  { type: 'rose-chart', requiredShape: 'data: [{label, value>=0, note?}]', maxItems: '12 petals', bestFor: 'Cyclical or seasonal magnitudes' },
  { type: 'bar-race', requiredShape: 'periods: [{period, note?, items:[{label, value}]}]', maxItems: '10 periods x 8 bars', bestFor: 'Rankings overtaking one another over time' },
  { type: 'bubble-timeline', requiredShape: 'xLabel, yLabel, periods: [{period, points:[{label,x,y,size}]}]', maxItems: '8 periods x 12 bubbles', bestFor: '3-variable migration across periods' },
  { type: 'heatmap', requiredShape: 'columns: string[], rows: [{label, values[], note?}]', maxItems: '12 rows x 12 cols', bestFor: 'Matrix intensity across two categorical axes' },
  { type: 'stacked-bar-chart', requiredShape: 'categories: string[], series: [{name, values[], annotation?}]', maxItems: '5 segments x 12 cats', bestFor: 'Total magnitude plus internal segment mix' },
];

export function formatMetric(
  value: number,
  locale = 'en-US',
  currencySymbol = '',
  unitSuffix = '',
): string {
  const safe = Number.isFinite(value) ? Number(value.toFixed(2)) : 0;
  let formatted: string;
  try {
    formatted = new Intl.NumberFormat(locale || 'en-US', {
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    formatted = String(safe);
  }
  return `${currencySymbol}${formatted}${unitSuffix}`;
}

function roundNice(val: number): number {
  if (!Number.isFinite(val) || val === 0) return 0;
  return Number(val.toFixed(2));
}

function computeNiceScale(values: number[]): { min: number; max: number; ticks: number[] } {
  if (!values.length) return { min: 0, max: 100, ticks: [0, 25, 50, 75, 100] };
  const rawMin = Math.min(0, ...values);
  const rawMax = Math.max(0, ...values);
  const span = rawMax - rawMin || 1;
  const max = roundNice(rawMax === 0 ? 10 : rawMax + span * 0.08);
  const min = roundNice(rawMin < 0 ? rawMin - span * 0.08 : 0);
  const step = (max - min) / 4;
  const ticks = [0, 1, 2, 3, 4].map((i) => roundNice(min + step * i));
  return { min, max, ticks };
}

function seriesColor(accent: string, idx: number): string {
  const palette = [accent, '#14b8a6', '#f59e0b', '#ec4899', '#38bdf8', '#a855f7'];
  return palette[idx % palette.length];
}

function wrapChartLayout(
  scope: string,
  ctx: WidgetRenderContext,
  kicker: string,
  heading: string,
  subheading: string,
  svgHtml: string,
  stepsHtml: string,
  tableHtml: string,
): RenderedWidgetFragment {
  const s = `[data-sc-scope="${scope}"]`;
  return {
    css: `
${s} .sc-ch-grid { display: grid; grid-template-columns: 1.3fr 0.7fr; gap: 1.5rem; margin-top: 1.5rem; align-items: start; }
${s} .sc-ch-stage { position: sticky; top: 3rem; background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 16px; padding: 1.15rem; }
${s} .sc-ch-svg { width: 100%; height: auto; display: block; overflow: visible; }
${s} [data-sc-chart-step] { opacity: 0.22; transition: opacity 220ms ease, transform 220ms ease; }
${s} [data-sc-chart-step][data-revealed="true"] { opacity: 1; }
${s} .sc-ch-steps { display: grid; gap: 22vh; padding: 6vh 0; }
${s} .sc-ch-card { background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-left: 3px solid var(--sc-w-accent); border-radius: 12px; padding: 1rem 1.15rem; }
${s} .sc-ch-table-wrap { margin-top: 0.85rem; font-size: 0.85rem; color: var(--sc-w-muted); }
${s} .sc-ch-table { width: 100%; border-collapse: collapse; margin-top: 0.5rem; font-size: 0.82rem; }
${s} .sc-ch-table th, ${s} .sc-ch-table td { border-bottom: 1px solid var(--sc-w-border); padding: 0.35rem 0.5rem; text-align: left; }
@media (max-width: 760px) {
  ${s} .sc-ch-grid { grid-template-columns: 1fr; }
  ${s} .sc-ch-stage { position: relative; top: auto; padding: 0.85rem; }
  ${s} .sc-ch-steps { gap: 0.9rem; padding: 0; }
}
@media (max-width: 480px) {
  ${s} .sc-race-extra { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  ${s} [data-sc-chart-step] { opacity: 1 !important; }
  ${s} .sc-ch-stage { position: relative; top: auto; }
  ${s} .sc-ch-steps { gap: 0.9rem; padding: 0; }
}
`,
    html: `
<div class="sc-container">
  <span class="sc-kicker">${escapeHtml(kicker)}</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  ${subheading ? `<p class="sc-sub" data-sc-part="subheading" data-sc-part-label="Subheading" data-sc-editable="text">${escapeHtml(subheading)}</p>` : ''}
  <div class="sc-ch-grid">
    <div class="sc-ch-stage">
      ${svgHtml}
      <details class="sc-ch-table-wrap">
        <summary style="cursor:pointer">Accessible data table</summary>
        ${tableHtml}
      </details>
    </div>
    <div class="sc-ch-steps">
      ${stepsHtml}
    </div>
  </div>
  <div class="sc-sr-only" aria-live="polite" data-sc-live></div>
</div>`,
  };
}

function renderDataTable(headers: string[], rows: Array<Array<string | number>>): string {
  return `<table class="sc-ch-table">
    <thead><tr>${headers.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>`;
}

export function renderChartWidget(
  type: WidgetType,
  props: Record<string, unknown>,
  ctx: WidgetRenderContext,
): RenderedWidgetFragment | null {
  const chartTypes = new Set<string>(CHART_MARK_SPEC_TABLE.map((c) => c.type));
  if (!chartTypes.has(type)) return null;

  const heading = String(props.heading ?? 'Chart');
  const subheading = String(props.subheading ?? '');
  const locale = String(props.locale ?? 'en-US');
  const currency = String(props.currencySymbol ?? '');
  const suffix = String(props.unitSuffix ?? '');
  const fmt = (v: number) => formatMetric(v, locale, currency, suffix);

  if (type === 'bar-chart' || type === 'horizontal-bar-chart') {
    const data = (Array.isArray(props.data) ? props.data : []) as Array<{ label: string; value: number; note?: string }>;
    const { min, max, ticks } = computeNiceScale(data.map((d) => d.value));
    const span = max - min || 1;
    const isHorizontal = type === 'horizontal-bar-chart';

    const svg = isHorizontal
      ? `<svg class="sc-ch-svg" viewBox="0 0 640 340" role="img" aria-label="${escapeAttr(heading)}">
          ${data
            .map((d, i) => {
              const rowH = Math.min(48, Math.floor(270 / Math.max(1, data.length)));
              const y = 24 + i * (rowH + 10);
              const barW = Math.max(4, Math.round(((Math.abs(d.value)) / span) * 340));
              return `<g data-sc-chart-step="${i}" data-revealed="${i === 0 ? 'true' : 'false'}">
                <text x="8" y="${y + rowH * 0.62}" fill="${escapeAttr(ctx.text)}" font-size="13">${escapeHtml(d.label)}</text>
                <rect x="170" y="${y}" width="${barW}" height="${rowH - 4}" rx="6" fill="${escapeAttr(seriesColor(ctx.accent, i))}" />
                <text x="${178 + barW}" y="${y + rowH * 0.62}" fill="${escapeAttr(ctx.text)}" font-size="13" font-weight="600">${escapeHtml(fmt(d.value))}</text>
              </g>`;
            })
            .join('')}
        </svg>`
      : `<svg class="sc-ch-svg" viewBox="0 0 640 340" role="img" aria-label="${escapeAttr(heading)}">
          ${ticks
            .map((t) => {
              const y = Number((280 - ((t - min) / span) * 230).toFixed(1));
              return `<g><line x1="56" y1="${y}" x2="610" y2="${y}" stroke="${escapeAttr(ctx.text)}" stroke-opacity="0.14"/><text x="48" y="${y + 4}" text-anchor="end" fill="${escapeAttr(ctx.text)}" fill-opacity="0.7" font-size="11">${escapeHtml(fmt(t))}</text></g>`;
            })
            .join('')}
          ${data
            .map((d, i) => {
              const slotW = 540 / Math.max(1, data.length);
              const bw = Math.min(64, Math.max(18, slotW * 0.62));
              const x = Number((64 + i * slotW + (slotW - bw) / 2).toFixed(1));
              const zeroY = Number((280 - ((0 - min) / span) * 230).toFixed(1));
              const valY = Number((280 - ((d.value - min) / span) * 230).toFixed(1));
              const y = Math.min(zeroY, valY);
              const h = Math.max(3, Math.abs(zeroY - valY));
              return `<g data-sc-chart-step="${i}" data-revealed="${i === 0 ? 'true' : 'false'}">
                <rect x="${x}" y="${y}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="${escapeAttr(seriesColor(ctx.accent, i))}" />
                <text x="${(x + bw / 2).toFixed(1)}" y="${Math.max(16, y - 6)}" text-anchor="middle" fill="${escapeAttr(ctx.text)}" font-size="12" font-weight="600">${escapeHtml(fmt(d.value))}</text>
                <text x="${(x + bw / 2).toFixed(1)}" y="308" text-anchor="middle" fill="${escapeAttr(ctx.text)}" font-size="12">${escapeHtml(d.label)}</text>
              </g>`;
            })
            .join('')}
        </svg>`;

    const steps = data
      .map(
        (d, i) => `<div class="sc-ch-card sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="data[${i}]" data-sc-part-label="${escapeAttr(d.label)}" data-active="${i === 0 ? 'true' : 'false'}">
          <strong data-sc-part="data[${i}].label" data-sc-part-label="Bar #${i + 1} Label" data-sc-editable="text">${escapeHtml(d.label)}</strong> — <span>${escapeHtml(fmt(d.value))}</span>
          ${d.note ? `<p data-sc-part="data[${i}].note" data-sc-part-label="Bar #${i + 1} Note" data-sc-editable="text" style="margin:0.35rem 0 0;color:var(--sc-w-muted)">${escapeHtml(d.note)}</p>` : ''}
        </div>`,
      )
      .join('');
    const table = renderDataTable(['Category', 'Value', 'Note'], data.map((d) => [d.label, fmt(d.value), d.note ?? '']));
    return wrapChartLayout(ctx.scope, ctx, isHorizontal ? 'Horizontal Bar' : 'Bar Chart', heading, subheading, svg, steps, table);
  }

  if (type === 'line-chart' || type === 'area-chart') {
    const labels = (Array.isArray(props.labels) ? props.labels : []) as string[];
    const series = (Array.isArray(props.series) ? props.series : []) as Array<{ name: string; values: number[]; annotation?: string }>;
    const allVals = series.flatMap((s) => s.values);
    const { min, max, ticks } = computeNiceScale(allVals);
    const span = max - min || 1;
    const isArea = type === 'area-chart';

    const svg = `<svg class="sc-ch-svg" viewBox="0 0 640 340" role="img" aria-label="${escapeAttr(heading)}">
      ${ticks
        .map((t) => {
          const y = Number((280 - ((t - min) / span) * 230).toFixed(1));
          return `<g><line x1="56" y1="${y}" x2="610" y2="${y}" stroke="${escapeAttr(ctx.text)}" stroke-opacity="0.14"/><text x="48" y="${y + 4}" text-anchor="end" fill="${escapeAttr(ctx.text)}" fill-opacity="0.7" font-size="11">${escapeHtml(fmt(t))}</text></g>`;
        })
        .join('')}
      ${labels
        .map((lbl, i) => {
          const x = Number((64 + (i / Math.max(1, labels.length - 1)) * 536).toFixed(1));
          return `<text x="${x}" y="308" text-anchor="middle" fill="${escapeAttr(ctx.text)}" font-size="12">${escapeHtml(lbl)}</text>`;
        })
        .join('')}
      ${series
        .map((sr, si) => {
          const color = seriesColor(ctx.accent, si);
          const pts = sr.values.map((v, i) => {
            const x = Number((64 + (i / Math.max(1, labels.length - 1)) * 536).toFixed(1));
            const y = Number((280 - ((v - min) / span) * 230).toFixed(1));
            return { x, y, v };
          });
          const polyPts = pts.map((p) => `${p.x},${p.y}`).join(' ');
          const areaPath = pts.length ? `M ${pts[0].x},280 L ${pts.map((p) => `${p.x},${p.y}`).join(' L ')} L ${pts[pts.length - 1].x},280 Z` : '';
          const last = pts[pts.length - 1];
          return `<g data-sc-chart-step="${si}" data-revealed="${si === 0 ? 'true' : 'false'}">
            ${isArea && areaPath ? `<path d="${areaPath}" fill="${escapeAttr(color)}" fill-opacity="0.22" />` : ''}
            <polyline fill="none" stroke="${escapeAttr(color)}" stroke-width="3" points="${polyPts}" />
            ${pts.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="4.5" fill="${escapeAttr(color)}" />`).join('')}
            ${last ? `<text x="${last.x - 4}" y="${Math.max(18, last.y - 10)}" text-anchor="end" fill="${escapeAttr(color)}" font-size="12" font-weight="700">${escapeHtml(sr.name)}</text>` : ''}
          </g>`;
        })
        .join('')}
    </svg>`;

    const steps = series
      .map(
        (sr, i) => `<div class="sc-ch-card sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="series[${i}]" data-sc-part-label="${escapeAttr(sr.name)}" data-active="${i === 0 ? 'true' : 'false'}">
          <strong data-sc-part="series[${i}].name" data-sc-part-label="Series #${i + 1} Name" data-sc-editable="text">${escapeHtml(sr.name)}</strong>
          <p data-sc-part="series[${i}].annotation" data-sc-part-label="Series #${i + 1} Note" data-sc-editable="text" style="margin:0.35rem 0 0;color:var(--sc-w-muted)">${escapeHtml(sr.annotation || `Latest: ${fmt(sr.values[sr.values.length - 1] ?? 0)}`)}</p>
        </div>`,
      )
      .join('');
    const table = renderDataTable(['Series', ...labels], series.map((sr) => [sr.name, ...sr.values.map(fmt)]));
    return wrapChartLayout(ctx.scope, ctx, isArea ? 'Area Chart' : 'Line Chart', heading, subheading, svg, steps, table);
  }

  if (type === 'pie-chart' || type === 'donut-chart' || type === 'rose-chart') {
    const data = (Array.isArray(props.data) ? props.data : []) as Array<{ label: string; value: number; note?: string }>;
    const total = data.reduce((acc, d) => acc + Math.max(0, d.value), 0) || 1;
    const isDonut = type === 'donut-chart';
    const isRose = type === 'rose-chart';
    const maxVal = Math.max(1, ...data.map((d) => Math.max(0, d.value)));
    const cx = 200;
    const cy = 165;
    let angle = -Math.PI / 2;

    const slices = data.map((d, i) => {
      const share = isRose ? 1 / Math.max(1, data.length) : Math.max(0, d.value) / total;
      const sweep = share * Math.PI * 2;
      const a0 = angle;
      const a1 = angle + sweep;
      angle = a1;
      const outerR = isRose ? 40 + (Math.max(0, d.value) / maxVal) * 95 : 130;
      const innerR = isDonut ? 68 : 0;
      const x0 = Number((cx + outerR * Math.cos(a0)).toFixed(2));
      const y0 = Number((cy + outerR * Math.sin(a0)).toFixed(2));
      const x1 = Number((cx + outerR * Math.cos(a1)).toFixed(2));
      const y1 = Number((cy + outerR * Math.sin(a1)).toFixed(2));
      const large = sweep > Math.PI ? 1 : 0;
      let path: string;
      if (innerR > 0) {
        const ix0 = Number((cx + innerR * Math.cos(a1)).toFixed(2));
        const iy0 = Number((cy + innerR * Math.sin(a1)).toFixed(2));
        const ix1 = Number((cx + innerR * Math.cos(a0)).toFixed(2));
        const iy1 = Number((cy + innerR * Math.sin(a0)).toFixed(2));
        path = `M ${x0} ${y0} A ${outerR} ${outerR} 0 ${large} 1 ${x1} ${y1} L ${ix0} ${iy0} A ${innerR} ${innerR} 0 ${large} 0 ${ix1} ${iy1} Z`;
      } else {
        path = `M ${cx} ${cy} L ${x0} ${y0} A ${outerR} ${outerR} 0 ${large} 1 ${x1} ${y1} Z`;
      }
      return { d, i, path, color: seriesColor(ctx.accent, i), pct: ((d.value / total) * 100).toFixed(1) };
    });

    const svg = `<svg class="sc-ch-svg" viewBox="0 0 600 330" role="img" aria-label="${escapeAttr(heading)}">
      ${slices
        .map(
          (sl) => `<g data-sc-chart-step="${sl.i}" data-revealed="${sl.i === 0 ? 'true' : 'false'}">
            <path d="${sl.path}" fill="${escapeAttr(sl.color)}" stroke="${escapeAttr(ctx.bg)}" stroke-width="2" />
            <rect x="380" y="${40 + sl.i * 34}" width="14" height="14" rx="3" fill="${escapeAttr(sl.color)}" />
            <text x="404" y="${52 + sl.i * 34}" fill="${escapeAttr(ctx.text)}" font-size="13">${escapeHtml(sl.d.label)} (${escapeHtml(fmt(sl.d.value))})</text>
          </g>`,
        )
        .join('')}
      ${isDonut ? `<text x="${cx}" y="${cy + 6}" text-anchor="middle" fill="${escapeAttr(ctx.text)}" font-size="18" font-weight="700">${escapeHtml(fmt(total))}</text>` : ''}
    </svg>`;

    const steps = slices
      .map(
        (sl) => `<div class="sc-ch-card sc-step" data-sc-step="${sl.i}" data-sc-widget="${ctx.widgetId}" data-sc-part="data[${sl.i}]" data-sc-part-label="${escapeAttr(sl.d.label)}" data-active="${sl.i === 0 ? 'true' : 'false'}">
          <strong data-sc-part="data[${sl.i}].label" data-sc-part-label="Slice #${sl.i + 1} Label" data-sc-editable="text">${escapeHtml(sl.d.label)}</strong> — <span>${escapeHtml(fmt(sl.d.value))} (${sl.pct}%)</span>
          ${sl.d.note ? `<p data-sc-part="data[${sl.i}].note" data-sc-part-label="Slice #${sl.i + 1} Note" data-sc-editable="text" style="margin:0.35rem 0 0;color:var(--sc-w-muted)">${escapeHtml(sl.d.note)}</p>` : ''}
        </div>`,
      )
      .join('');
    const table = renderDataTable(['Label', 'Value', 'Share %'], slices.map((sl) => [sl.d.label, fmt(sl.d.value), `${sl.pct}%`]));
    return wrapChartLayout(ctx.scope, ctx, isRose ? 'Rose Chart' : isDonut ? 'Donut Chart' : 'Pie Chart', heading, subheading, svg, steps, table);
  }

  if (type === 'bar-race') {
    const periods = (Array.isArray(props.periods) ? props.periods : []) as Array<{
      period: string;
      note?: string;
      items: Array<{ label: string; value: number }>;
    }>;
    const maxVal = Math.max(1, ...periods.flatMap((p) => p.items.map((it) => it.value)));
    const svg = `<div style="display:grid;gap:0.75rem">
      ${periods
        .map((p, pi) => {
          const sorted = [...p.items].sort((a, b) => b.value - a.value);
          return `<div data-sc-chart-step="${pi}" data-revealed="${pi === 0 ? 'true' : 'false'}" style="border:1px solid var(--sc-w-border);border-radius:10px;padding:0.75rem">
            <div style="font-weight:700;margin-bottom:0.5rem;color:var(--sc-w-accent)">${escapeHtml(p.period)}</div>
            ${sorted
              .map((it, ri) => {
                const wPct = Math.max(6, Math.round((it.value / maxVal) * 100));
                return `<div class="${ri >= 4 ? 'sc-race-extra' : ''}" style="display:grid;grid-template-columns:110px 1fr 70px;gap:0.5rem;align-items:center;margin-bottom:0.35rem;font-size:13px">
                  <span>${escapeHtml(it.label)}</span>
                  <div style="background:var(--sc-w-bg);border-radius:6px;overflow:hidden;height:16px"><div style="width:${wPct}%;height:100%;background:${seriesColor(ctx.accent, ri)}"></div></div>
                  <strong style="text-align:right">${escapeHtml(fmt(it.value))}</strong>
                </div>`;
              })
              .join('')}
          </div>`;
        })
        .join('')}
    </div>`;
    const steps = periods
      .map(
        (p, i) => `<div class="sc-ch-card sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="periods[${i}]" data-sc-part-label="${escapeAttr(p.period)}" data-active="${i === 0 ? 'true' : 'false'}">
          <strong data-sc-part="periods[${i}].period" data-sc-part-label="Period #${i + 1}" data-sc-editable="text">${escapeHtml(p.period)}</strong>
          <p data-sc-part="periods[${i}].note" data-sc-part-label="Period #${i + 1} Note" data-sc-editable="text" style="margin:0.35rem 0 0;color:var(--sc-w-muted)">${escapeHtml(p.note || `Leader: ${p.items[0]?.label ?? ''}`)}</p>
        </div>`,
      )
      .join('');
    const table = renderDataTable(
      ['Period', 'Entity', 'Value'],
      periods.flatMap((p) => p.items.map((it) => [p.period, it.label, fmt(it.value)])),
    );
    return wrapChartLayout(ctx.scope, ctx, 'Bar Race', heading, subheading, svg, steps, table);
  }

  if (type === 'bubble-timeline') {
    const xLabel = String(props.xLabel ?? 'X');
    const yLabel = String(props.yLabel ?? 'Y');
    const periods = (Array.isArray(props.periods) ? props.periods : []) as Array<{
      period: string;
      note?: string;
      points: Array<{ label: string; x: number; y: number; size: number }>;
    }>;
    const allPts = periods.flatMap((p) => p.points);
    const maxX = Math.max(1, ...allPts.map((p) => p.x));
    const maxY = Math.max(1, ...allPts.map((p) => p.y));
    const maxS = Math.max(1, ...allPts.map((p) => p.size));

    const svg = `<svg class="sc-ch-svg" viewBox="0 0 640 340" role="img" aria-label="${escapeAttr(heading)}">
      <line x1="60" y1="280" x2="600" y2="280" stroke="${escapeAttr(ctx.text)}" stroke-opacity="0.35" />
      <line x1="60" y1="30" x2="60" y2="280" stroke="${escapeAttr(ctx.text)}" stroke-opacity="0.35" />
      <text x="330" y="318" text-anchor="middle" fill="${escapeAttr(ctx.text)}" font-size="12">${escapeHtml(xLabel)}</text>
      <text x="18" y="160" text-anchor="middle" transform="rotate(-90 18 160)" fill="${escapeAttr(ctx.text)}" font-size="12">${escapeHtml(yLabel)}</text>
      ${periods
        .map(
          (p, pi) => `<g data-sc-chart-step="${pi}" data-revealed="${pi === 0 ? 'true' : 'false'}">
            ${p.points
              .map((pt, bi) => {
                const cx = Number((72 + (pt.x / maxX) * 500).toFixed(1));
                const cy = Number((268 - (pt.y / maxY) * 220).toFixed(1));
                const r = Number((8 + (pt.size / maxS) * 24).toFixed(1));
                return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${escapeAttr(seriesColor(ctx.accent, bi))}" fill-opacity="0.65" stroke="#fff" stroke-width="1.5" />
                  <text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#fff" font-size="11" font-weight="600">${escapeHtml(pt.label)} (${escapeHtml(p.period)})</text>`;
              })
              .join('')}
          </g>`,
        )
        .join('')}
    </svg>`;
    const steps = periods
      .map(
        (p, i) => `<div class="sc-ch-card sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="periods[${i}]" data-sc-part-label="${escapeAttr(p.period)}" data-active="${i === 0 ? 'true' : 'false'}">
          <strong data-sc-part="periods[${i}].period" data-sc-part-label="Period #${i + 1}" data-sc-editable="text">${escapeHtml(p.period)}</strong>
          <p data-sc-part="periods[${i}].note" data-sc-part-label="Period #${i + 1} Note" data-sc-editable="text" style="margin:0.35rem 0 0;color:var(--sc-w-muted)">${escapeHtml(p.note || '')}</p>
        </div>`,
      )
      .join('');
    const table = renderDataTable(
      ['Period', 'Label', xLabel, yLabel, 'Size'],
      periods.flatMap((p) => p.points.map((pt) => [p.period, pt.label, pt.x, pt.y, pt.size])),
    );
    return wrapChartLayout(ctx.scope, ctx, 'Bubble Timeline', heading, subheading, svg, steps, table);
  }

  if (type === 'heatmap') {
    const columns = (Array.isArray(props.columns) ? props.columns : []) as string[];
    const rows = (Array.isArray(props.rows) ? props.rows : []) as Array<{ label: string; values: number[]; note?: string }>;
    const maxV = Math.max(1, ...rows.flatMap((r) => r.values));
    const svg = `<div style="overflow-x:auto">
      <div style="display:grid;grid-template-columns:100px repeat(${Math.max(1, columns.length)}, 1fr);gap:6px;font-size:12px;align-items:center">
        <div></div>
        ${columns.map((c) => `<div style="text-align:center;font-weight:600">${escapeHtml(c)}</div>`).join('')}
        ${rows
          .map(
            (r, ri) => `<div data-sc-chart-step="${ri}" data-revealed="${ri === 0 ? 'true' : 'false'}" style="display:contents">
              <div style="font-weight:600">${escapeHtml(r.label)}</div>
              ${columns
                .map((_, ci) => {
                  const v = r.values[ci] ?? 0;
                  const alpha = Math.max(0.14, Math.min(0.95, v / maxV)).toFixed(2);
                  return `<div style="padding:0.65rem 0.35rem;text-align:center;border-radius:8px;background:color-mix(in srgb, ${ctx.accent} ${Math.round(Number(alpha) * 100)}%, var(--sc-w-bg));font-weight:600">${escapeHtml(fmt(v))}</div>`;
                })
                .join('')}
            </div>`,
          )
          .join('')}
      </div>
    </div>`;
    const steps = rows
      .map(
        (r, i) => `<div class="sc-ch-card sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="rows[${i}]" data-sc-part-label="${escapeAttr(r.label)}" data-active="${i === 0 ? 'true' : 'false'}">
          <strong data-sc-part="rows[${i}].label" data-sc-part-label="Row #${i + 1} Label" data-sc-editable="text">${escapeHtml(r.label)}</strong>
          <p data-sc-part="rows[${i}].note" data-sc-part-label="Row #${i + 1} Note" data-sc-editable="text" style="margin:0.35rem 0 0;color:var(--sc-w-muted)">${escapeHtml(r.note || '')}</p>
        </div>`,
      )
      .join('');
    const table = renderDataTable(['Row', ...columns], rows.map((r) => [r.label, ...r.values.map(fmt)]));
    return wrapChartLayout(ctx.scope, ctx, 'Heatmap', heading, subheading, svg, steps, table);
  }

  if (type === 'stacked-bar-chart') {
    const categories = (Array.isArray(props.categories) ? props.categories : []) as string[];
    const series = (Array.isArray(props.series) ? props.series : []) as Array<{ name: string; values: number[]; annotation?: string }>;
    const totals = categories.map((_, ci) => series.reduce((acc, sr) => acc + Math.max(0, sr.values[ci] ?? 0), 0));
    const { max, ticks } = computeNiceScale(totals);
    const span = max || 1;
    const svg = `<svg class="sc-ch-svg" viewBox="0 0 640 340" role="img" aria-label="${escapeAttr(heading)}">
      ${ticks
        .map((t) => {
          const y = Number((280 - (t / span) * 230).toFixed(1));
          return `<g><line x1="56" y1="${y}" x2="610" y2="${y}" stroke="${escapeAttr(ctx.text)}" stroke-opacity="0.14"/><text x="48" y="${y + 4}" text-anchor="end" fill="${escapeAttr(ctx.text)}" fill-opacity="0.7" font-size="11">${escapeHtml(fmt(t))}</text></g>`;
        })
        .join('')}
      ${categories
        .map((cat, ci) => {
          const slotW = 540 / Math.max(1, categories.length);
          const bw = Math.min(64, Math.max(20, slotW * 0.58));
          const x = Number((64 + ci * slotW + (slotW - bw) / 2).toFixed(1));
          let yCursor = 280;
          const segs = series
            .map((sr, si) => {
              const v = Math.max(0, sr.values[ci] ?? 0);
              const h = Number(((v / span) * 230).toFixed(1));
              yCursor -= h;
              return `<rect data-sc-chart-step="${si}" data-revealed="${si === 0 ? 'true' : 'false'}" x="${x}" y="${yCursor.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, h)}" fill="${escapeAttr(seriesColor(ctx.accent, si))}" />`;
            })
            .join('');
          return `${segs}<text x="${(x + bw / 2).toFixed(1)}" y="308" text-anchor="middle" fill="${escapeAttr(ctx.text)}" font-size="12">${escapeHtml(cat)}</text>`;
        })
        .join('')}
    </svg>`;
    const steps = series
      .map(
        (sr, i) => `<div class="sc-ch-card sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="series[${i}]" data-sc-part-label="${escapeAttr(sr.name)}" data-active="${i === 0 ? 'true' : 'false'}">
          <strong data-sc-part="series[${i}].name" data-sc-part-label="Segment #${i + 1}" data-sc-editable="text">${escapeHtml(sr.name)}</strong>
          <p data-sc-part="series[${i}].annotation" data-sc-part-label="Segment #${i + 1} Note" data-sc-editable="text" style="margin:0.35rem 0 0;color:var(--sc-w-muted)">${escapeHtml(sr.annotation || '')}</p>
        </div>`,
      )
      .join('');
    const table = renderDataTable(['Segment', ...categories], series.map((sr) => [sr.name, ...sr.values.map(fmt)]));
    return wrapChartLayout(ctx.scope, ctx, 'Stacked Bar Chart', heading, subheading, svg, steps, table);
  }

  return null;
}
