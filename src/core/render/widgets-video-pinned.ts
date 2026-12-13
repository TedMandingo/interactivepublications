import type { WidgetType } from '../types.ts';
import { escapeAttr, escapeHtml, resolveMediaSrc } from './assets.ts';

export type WidgetRenderContext = {
  scope: string;
  widgetId: string;
  accent: string;
  bg: string;
  text: string;
  inlineImages?: boolean;
  assetMap?: Record<string, string>;
  framesPathOverride?: string;
  storyId?: string;
};

export type RenderedWidgetFragment = {
  css: string;
  html: string;
};

type Item = { title?: string; body?: string; imageUrl?: string; caption?: string; kicker?: string; date?: string };

function stepSummaryAttr(title: string, body: string): string {
  return escapeAttr(`${title}: ${body}`.slice(0, 180));
}

export function renderVideoOrPinnedWidget(
  type: WidgetType,
  props: Record<string, unknown>,
  ctx: WidgetRenderContext,
): RenderedWidgetFragment | null {
  const s = `[data-sc-scope="${ctx.scope}"]`;
  const img = (url: unknown, label: string) =>
    resolveMediaSrc(url, {
      inlineImages: ctx.inlineImages,
      assetMap: ctx.assetMap,
      accent: ctx.accent,
      bg: ctx.bg,
      label,
    });

  if (type === 'scroll-video') {
    const heading = String(props.heading ?? 'Scroll to play, frame by frame');
    const subheading = String(props.subheading ?? '');
    const framesCount = Number(props.framesCount ?? 230);
    const framesExt = String(props.framesExtension ?? 'jpg');
    const rawFramesPath = String(props.framesPath ?? '');
    const videoUrl = String(props.videoUrl ?? '');
    const posterUrl = img(props.posterUrl, heading);

    // Per Recon Notes: raw videoUrl degrades to autoplay background; pre-extracted frames scrub on <canvas>
    const hasFrames = Boolean(rawFramesPath);
    const mappedFramesPath =
      ctx.framesPathOverride !== undefined
        ? ctx.framesPathOverride
        : rawFramesPath.startsWith('https://cdn.scrollcraft.local/app-assets/')
          ? `/app-assets/${rawFramesPath.slice('https://cdn.scrollcraft.local/app-assets/'.length)}`
          : rawFramesPath;

    const stills = [0, Math.floor(framesCount * 0.35), Math.floor(framesCount * 0.7), framesCount - 1];

    return {
      css: `
${s} { padding: 0; }
${s} .sc-sv-runway { min-height: 220vh; position: relative; }
${s} .sc-sv-stage { position: sticky; top: 0; height: min(100vh, 720px); display: grid; place-items: center; overflow: hidden; }
${s} .sc-sv-canvas { width: 100%; height: 100%; object-fit: cover; display: block; }
${s} .sc-sv-overlay { position: relative; z-index: 2; text-align: center; padding: 1.5rem; max-width: 780px; background: color-mix(in srgb, var(--sc-w-bg) 62%, transparent); border-radius: 16px; backdrop-filter: blur(8px); }
${s} .sc-sv-media { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
`,
      html: `
<div class="sc-sv-runway sc-runway">
  <div class="sc-sv-stage sc-stage">
    ${
      hasFrames
        ? `<div class="sc-sv-media sc-scrub-canvas-wrap" data-sc-scrub="true" data-sc-widget="${ctx.widgetId}" data-frames-path="${escapeAttr(ctx.inlineImages ? '' : mappedFramesPath)}" data-frames-count="${framesCount}" data-frames-ext="${escapeAttr(framesExt)}" data-accent="${escapeAttr(ctx.accent)}" data-bg="${escapeAttr(ctx.bg)}">
            <canvas class="sc-sv-canvas" width="1200" height="720" aria-label="${escapeAttr(heading)}"></canvas>
          </div>`
        : videoUrl
          ? `<video class="sc-sv-media" autoplay muted loop playsinline poster="${escapeAttr(posterUrl)}"><source src="${escapeAttr(videoUrl)}" /></video>`
          : `<img class="sc-sv-media" src="${escapeAttr(posterUrl)}" alt="${escapeAttr(heading)}" loading="eager" />`
    }
    <div class="sc-sv-overlay">
      <span class="sc-kicker">${hasFrames ? `Scroll Scrub · ${framesCount} Frames` : 'Motion Hero'}</span>
      <h1 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-display)">${escapeHtml(heading)}</h1>
      ${subheading ? `<p class="sc-sub" data-sc-part="subheading" data-sc-part-label="Subheading" data-sc-editable="text" style="margin:0 auto">${escapeHtml(subheading)}</p>` : ''}
    </div>
    <div class="sc-reduced-stills" aria-label="Key frames">
      ${stills
        .map(
          (f, idx) =>
            `<img src="${escapeAttr(img(props.posterUrl, `Key frame ${f + 1}/${framesCount}`))}" alt="Key frame ${idx + 1}" loading="lazy" />`,
        )
        .join('')}
    </div>
  </div>
</div>`,
    };
  }

  if (type === 'video-background') {
    const heading = String(props.heading ?? '');
    const subheading = String(props.subheading ?? '');
    const posterUrl = img(props.posterUrl, heading);
    const videoUrl = resolveMediaSrc(props.videoUrl, ctx);
    const portraitUrl = resolveMediaSrc(props.portraitVideoUrl || props.videoUrl, ctx);
    const ctaLabel = String(props.ctaLabel ?? '');
    const ctaUrl = String(props.ctaUrl ?? '#');

    return {
      css: `
${s} { min-height: min(92vh, 720px); display: grid; place-items: center; overflow: hidden; }
${s} .sc-vb-video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.45; }
${s} .sc-vb-portrait { display: none; }
${s} .sc-vb-inner { position: relative; z-index: 2; max-width: 760px; text-align: center; }
@media (max-width: 640px) {
  ${s} .sc-vb-landscape { display: none; }
  ${s} .sc-vb-portrait { display: block; }
}
`,
      html: `
<img class="sc-vb-video" src="${escapeAttr(posterUrl)}" alt="" aria-hidden="true" />
${props.videoUrl ? `<video class="sc-vb-video sc-vb-landscape" autoplay muted loop playsinline poster="${escapeAttr(posterUrl)}"><source src="${escapeAttr(videoUrl)}" /></video>` : ''}
${props.portraitVideoUrl ? `<video class="sc-vb-video sc-vb-portrait" autoplay muted loop playsinline poster="${escapeAttr(posterUrl)}"><source src="${escapeAttr(portraitUrl)}" /></video>` : ''}
<div class="sc-vb-inner sc-reveal sc-step" data-sc-step="0" data-sc-widget="${ctx.widgetId}" data-active="true">
  <span class="sc-kicker">Video Hero</span>
  <h1 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-display)">${escapeHtml(heading)}</h1>
  ${subheading ? `<p class="sc-sub" data-sc-part="subheading" data-sc-part-label="Subheading" data-sc-editable="text" style="margin:0 auto 1.5rem">${escapeHtml(subheading)}</p>` : ''}
  ${ctaLabel ? `<a class="sc-btn" data-sc-part="ctaLabel" data-sc-part-label="Button" data-sc-editable="text" href="${escapeAttr(ctaUrl)}">${escapeHtml(ctaLabel)}</a>` : ''}
</div>`,
    };
  }

  if (type === 'stacking-cards') {
    const heading = String(props.heading ?? '');
    const cards = (Array.isArray(props.cards) ? props.cards : []) as Item[];
    return {
      css: `
${s} .sc-cards-stack { position: relative; display: grid; gap: 1.5rem; margin-top: 2rem; }
${s} .sc-card-item {
  position: sticky;
  top: 4.5rem;
  background: var(--sc-w-surface);
  border: 1px solid var(--sc-w-border);
  border-radius: 16px;
  padding: clamp(1.25rem, 3vw, 2.25rem);
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 1.5rem;
  align-items: center;
  box-shadow: 0 18px 40px rgba(0,0,0,0.22);
  transform-origin: top center;
  transition: transform 220ms ease, opacity 220ms ease;
}
${s} .sc-card-item img { width: 100%; height: 220px; object-fit: cover; border-radius: 10px; display: block; }
@media (prefers-reduced-motion: reduce) { ${s} .sc-card-item { position: relative; top: auto; } }
`,
      html: `
<div class="sc-container">
  <span class="sc-kicker">Stacking Cards</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  <div class="sc-cards-stack">
    ${cards
      .map(
        (c, i) => `
    <article class="sc-card-item sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="cards[${i}]" data-sc-part-label="Card #${i + 1}" data-active="${i === 0 ? 'true' : 'false'}" style="top:${3.5 + i * 1.1}rem">
      <div>
        ${c.kicker ? `<span class="sc-kicker" data-sc-part="cards[${i}].kicker" data-sc-part-label="Card #${i + 1} Kicker" data-sc-editable="text">${escapeHtml(c.kicker)}</span>` : ''}
        <h3 data-sc-part="cards[${i}].title" data-sc-part-label="Card #${i + 1} Heading" data-sc-editable="text" style="font-size:var(--sc-step-h3)">${escapeHtml(c.title)}</h3>
        <p data-sc-part="cards[${i}].body" data-sc-part-label="Card #${i + 1} Text" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted)">${escapeHtml(c.body)}</p>
      </div>
      ${c.imageUrl ? `<img data-sc-part="cards[${i}].imageUrl" data-sc-part-label="Card #${i + 1} Image" src="${escapeAttr(img(c.imageUrl, String(c.title ?? 'Card')))}" alt="${escapeAttr(c.title)}" loading="lazy" />` : ''}
    </article>`,
      )
      .join('')}
  </div>
</div>`,
    };
  }

  if (type === 'stacking-images') {
    const heading = String(props.heading ?? '');
    const items = (Array.isArray(props.items) ? props.items : []) as Item[];
    return {
      css: `
${s} .sc-si-stack { display: grid; gap: 2rem; margin-top: 1.5rem; }
${s} .sc-si-frame { position: sticky; top: 2rem; border-radius: 16px; overflow: hidden; border: 1px solid var(--sc-w-border); min-height: min(72vh, 520px); background: var(--sc-w-surface); }
${s} .sc-si-frame img { width: 100%; height: min(72vh, 520px); object-fit: cover; display: block; }
${s} .sc-si-cap { position: absolute; left: 1.25rem; right: 1.25rem; bottom: 1.25rem; background: color-mix(in srgb, var(--sc-w-bg) 82%, transparent); padding: 1rem 1.25rem; border-radius: 12px; border: 1px solid var(--sc-w-border); }
@media (prefers-reduced-motion: reduce) { ${s} .sc-si-frame { position: relative; top: auto; } }
`,
      html: `
<div class="sc-container">
  <span class="sc-kicker">Stacking Images</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  <div class="sc-si-stack">
    ${items
      .map(
        (it, i) => `
    <figure class="sc-si-frame sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="items[${i}]" data-sc-part-label="Image #${i + 1}" data-active="${i === 0 ? 'true' : 'false'}" style="margin:0;top:${1.5 + i * 0.75}rem">
      <img data-sc-part="items[${i}].imageUrl" data-sc-part-label="Image #${i + 1} Photo" src="${escapeAttr(img(it.imageUrl, String(it.title ?? 'Photo')))}" alt="${escapeAttr(it.title)}" loading="lazy" />
      <figcaption class="sc-si-cap">
        ${it.caption ? `<span class="sc-kicker" data-sc-part="items[${i}].caption" data-sc-part-label="Image #${i + 1} Caption" data-sc-editable="text">${escapeHtml(it.caption)}</span>` : ''}
        <h3 data-sc-part="items[${i}].title" data-sc-part-label="Image #${i + 1} Heading" data-sc-editable="text" style="font-size:var(--sc-step-h3);margin-bottom:0.25rem">${escapeHtml(it.title)}</h3>
        <p data-sc-part="items[${i}].body" data-sc-part-label="Image #${i + 1} Text" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted)">${escapeHtml(it.body)}</p>
      </figcaption>
    </figure>`,
      )
      .join('')}
  </div>
</div>`,
    };
  }

  if (type === 'split-scroll') {
    const heading = String(props.heading ?? '');
    const steps = (Array.isArray(props.steps) ? props.steps : []) as Item[];
    const mediaLeft = props.mediaPosition === 'left';
    return {
      css: `
${s} .sc-split-grid { display: grid; grid-template-columns: 1fr 1.15fr; gap: 2rem; align-items: start; margin-top: 2rem; }
${s} .sc-split-media { position: sticky; top: 3rem; height: min(72vh, 520px); border-radius: 16px; overflow: hidden; border: 1px solid var(--sc-w-border); background: var(--sc-w-surface); ${mediaLeft ? 'order: -1;' : ''} }
${s} .sc-split-pane { position: absolute; inset: 0; opacity: 0; transform: translate3d(0, 10px, 0); transition: opacity 220ms ease, transform 220ms ease; }
${s} .sc-split-pane[data-visible="true"] { opacity: 1; transform: translate3d(0,0,0); }
${s} .sc-split-pane img { width: 100%; height: 100%; object-fit: cover; display: block; }
${s} .sc-split-steps { display: grid; gap: 38vh; padding: 12vh 0; }
${s} .sc-split-step { background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-left: 3px solid var(--sc-w-accent); border-radius: 12px; padding: 1.25rem; }
@media (max-width: 760px) {
  ${s} .sc-split-grid { grid-template-columns: 1fr; }
  ${s} .sc-split-media { position: relative; top: auto; height: 260px; order: -1; }
  ${s} .sc-split-steps { gap: 1.25rem; padding: 1rem 0; }
}
`,
      html: `
<div class="sc-container">
  <span class="sc-kicker">Split Scroll</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  <div class="sc-split-grid">
    <div class="sc-split-steps">
      ${steps
        .map(
          (st, i) => `
      <div class="sc-split-step sc-step sc-reveal" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="steps[${i}]" data-sc-part-label="Step #${i + 1}" data-active="${i === 0 ? 'true' : 'false'}" data-step-summary="${stepSummaryAttr(String(st.title ?? ''), String(st.body ?? ''))}">
        ${st.caption ? `<span class="sc-kicker" data-sc-part="steps[${i}].caption" data-sc-part-label="Step #${i + 1} Caption" data-sc-editable="text">${escapeHtml(st.caption)}</span>` : ''}
        <h3 data-sc-part="steps[${i}].title" data-sc-part-label="Step #${i + 1} Heading" data-sc-editable="text" style="font-size:var(--sc-step-h3)">${escapeHtml(st.title)}</h3>
        <p data-sc-part="steps[${i}].body" data-sc-part-label="Step #${i + 1} Text" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted)">${escapeHtml(st.body)}</p>
      </div>`,
        )
        .join('')}
    </div>
    <div class="sc-split-media">
      ${steps
        .map(
          (st, i) => `
      <div class="sc-split-pane" data-sc-stage-item="${i}" data-sc-part="steps[${i}].imageUrl" data-sc-part-label="Step #${i + 1} Image" data-visible="${i === 0 ? 'true' : 'false'}">
        <img src="${escapeAttr(img(st.imageUrl, String(st.title ?? 'Scene')))}" alt="${escapeAttr(st.title)}" loading="lazy" />
      </div>`,
        )
        .join('')}
    </div>
  </div>
  <div class="sc-sr-only" aria-live="polite" data-sc-live></div>
</div>`,
    };
  }

  if (type === 'sticky-split') {
    const heading = String(props.heading ?? '');
    const subheading = String(props.subheading ?? '');
    const panels = (Array.isArray(props.panels) ? props.panels : []) as Item[];
    return {
      css: `
${s} .sc-stsp { display: grid; grid-template-columns: 0.9fr 1.1fr; gap: 2rem; align-items: start; }
${s} .sc-stsp-left { position: sticky; top: 4rem; }
${s} .sc-stsp-panels { display: grid; gap: 1.5rem; }
${s} .sc-stsp-panel { background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 16px; overflow: hidden; }
${s} .sc-stsp-panel img { width: 100%; height: 320px; object-fit: cover; display: block; }
@media (max-width: 760px) {
  ${s} .sc-stsp { grid-template-columns: 1fr; }
  ${s} .sc-stsp-left { position: relative; top: auto; }
}
`,
      html: `
<div class="sc-container sc-stsp">
  <div class="sc-stsp-left">
    <span class="sc-kicker">Sticky Split</span>
    <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
    ${subheading ? `<p class="sc-sub" data-sc-part="subheading" data-sc-part-label="Subheading" data-sc-editable="text">${escapeHtml(subheading)}</p>` : ''}
  </div>
  <div class="sc-stsp-panels">
    ${panels
      .map(
        (p, i) => `
    <article class="sc-stsp-panel sc-reveal sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="panels[${i}]" data-sc-part-label="Panel #${i + 1}" data-active="${i === 0 ? 'true' : 'false'}">
      ${p.imageUrl ? `<img data-sc-part="panels[${i}].imageUrl" data-sc-part-label="Panel #${i + 1} Image" src="${escapeAttr(img(p.imageUrl, String(p.title ?? 'Panel')))}" alt="${escapeAttr(p.title)}" loading="lazy" />` : ''}
      <div style="padding:1.25rem">
        <h3 data-sc-part="panels[${i}].title" data-sc-part-label="Panel #${i + 1} Heading" data-sc-editable="text" style="font-size:var(--sc-step-h3)">${escapeHtml(p.title)}</h3>
        <p data-sc-part="panels[${i}].body" data-sc-part-label="Panel #${i + 1} Text" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted)">${escapeHtml(p.body)}</p>
      </div>
    </article>`,
      )
      .join('')}
  </div>
</div>`,
    };
  }

  if (type === 'step-wipe') {
    const heading = String(props.heading ?? '');
    const steps = (Array.isArray(props.steps) ? props.steps : []) as Item[];
    return {
      css: `
${s} .sc-wipe-wrap { display: grid; grid-template-columns: 1.2fr 0.8fr; gap: 1.5rem; margin-top: 1.5rem; align-items: start; }
${s} .sc-wipe-stage { position: sticky; top: 3rem; height: min(72vh, 500px); border-radius: 16px; overflow: hidden; border: 1px solid var(--sc-w-border); }
${s} .sc-wipe-layer { position: absolute; inset: 0; transform: translate3d(0, 100%, 0); transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1); }
${s} .sc-wipe-layer[data-stacked="true"] { transform: translate3d(0, 0, 0); }
${s} .sc-wipe-layer img { width: 100%; height: 100%; object-fit: cover; display: block; }
${s} .sc-wipe-list { display: grid; gap: 32vh; padding: 10vh 0; }
${s} .sc-wipe-card { background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 12px; padding: 1.15rem; }
@media (max-width: 760px) {
  ${s} .sc-wipe-wrap { grid-template-columns: 1fr; }
  ${s} .sc-wipe-stage { position: relative; top: auto; height: 240px; }
  ${s} .sc-wipe-list { gap: 1rem; padding: 0; }
}
`,
      html: `
<div class="sc-container">
  <span class="sc-kicker">Step Wipe</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  <div class="sc-wipe-wrap">
    <div class="sc-wipe-stage">
      ${steps
        .map(
          (st, i) => `
      <div class="sc-wipe-layer" data-sc-stage-item="${i}" data-sc-part="steps[${i}].imageUrl" data-sc-part-label="Step #${i + 1} Image" data-stacked="${i === 0 ? 'true' : 'false'}" style="z-index:${i + 1}">
        <img src="${escapeAttr(img(st.imageUrl, String(st.title ?? 'Wipe')))}" alt="${escapeAttr(st.title)}" loading="lazy" />
      </div>`,
        )
        .join('')}
    </div>
    <div class="sc-wipe-list">
      ${steps
        .map(
          (st, i) => `
      <div class="sc-wipe-card sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="steps[${i}]" data-sc-part-label="Step #${i + 1}" data-active="${i === 0 ? 'true' : 'false'}">
        <h3 data-sc-part="steps[${i}].title" data-sc-part-label="Step #${i + 1} Heading" data-sc-editable="text" style="font-size:var(--sc-step-h3)">${escapeHtml(st.title)}</h3>
        <p data-sc-part="steps[${i}].body" data-sc-part-label="Step #${i + 1} Text" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted)">${escapeHtml(st.body)}</p>
      </div>`,
        )
        .join('')}
    </div>
  </div>
</div>`,
    };
  }

  if (type === 'scroll-points') {
    const heading = String(props.heading ?? '');
    const baseImg = img(props.imageUrl, heading);
    const points = (Array.isArray(props.points) ? props.points : []) as Array<{
      label: string;
      body: string;
      xPercent: number;
      yPercent: number;
    }>;
    return {
      css: `
${s} .sc-pts-grid { display: grid; grid-template-columns: 1.25fr 0.75fr; gap: 1.5rem; margin-top: 1.5rem; align-items: start; }
${s} .sc-pts-stage { position: sticky; top: 3rem; border-radius: 16px; overflow: hidden; border: 1px solid var(--sc-w-border); }
${s} .sc-pts-stage img { width: 100%; height: min(68vh, 480px); object-fit: cover; display: block; }
${s} .sc-pin { position: absolute; width: 28px; height: 28px; margin: -14px 0 0 -14px; border-radius: 999px; background: var(--sc-w-accent); color: #fff; font-size: 12px; font-weight: 700; display: grid; place-items: center; border: 2px solid #fff; opacity: 0.45; transform: scale(0.85); transition: transform 200ms ease, opacity 200ms ease; }
${s} .sc-pin[data-visible="true"] { opacity: 1; transform: scale(1.18); }
${s} .sc-pts-cards { display: grid; gap: 28vh; padding: 8vh 0; }
${s} .sc-pts-card { background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 12px; padding: 1.15rem; }
@media (max-width: 760px) {
  ${s} .sc-pts-grid { grid-template-columns: 1fr; }
  ${s} .sc-pts-stage { position: relative; top: auto; }
  ${s} .sc-pts-cards { gap: 1rem; padding: 0; }
}
`,
      html: `
<div class="sc-container">
  <span class="sc-kicker">Scroll Points</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  <div class="sc-pts-grid">
    <div class="sc-pts-stage">
      <img data-sc-part="imageUrl" data-sc-part-label="Base Image" src="${escapeAttr(baseImg)}" alt="${escapeAttr(heading)}" loading="lazy" />
      ${points
        .map(
          (pt, i) =>
            `<span class="sc-pin" data-sc-stage-item="${i}" data-sc-part="points[${i}]" data-sc-part-label="Point #${i + 1}" data-visible="${i === 0 ? 'true' : 'false'}" style="left:${pt.xPercent}%;top:${pt.yPercent}%" title="${escapeAttr(pt.label)}">${i + 1}</span>`,
        )
        .join('')}
    </div>
    <div class="sc-pts-cards">
      ${points
        .map(
          (pt, i) => `
      <div class="sc-pts-card sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="points[${i}]" data-sc-part-label="Point #${i + 1}" data-active="${i === 0 ? 'true' : 'false'}">
        <span class="sc-kicker">Point ${i + 1}</span>
        <h3 data-sc-part="points[${i}].label" data-sc-part-label="Point #${i + 1} Label" data-sc-editable="text" style="font-size:var(--sc-step-h3)">${escapeHtml(pt.label)}</h3>
        <p data-sc-part="points[${i}].body" data-sc-part-label="Point #${i + 1} Text" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted)">${escapeHtml(pt.body)}</p>
      </div>`,
        )
        .join('')}
    </div>
  </div>
</div>`,
    };
  }

  if (type === 'timeline') {
    const heading = String(props.heading ?? '');
    const events = (Array.isArray(props.events) ? props.events : []) as Item[];
    return {
      css: `
${s} .sc-tl-list { position: relative; border-left: 2px solid var(--sc-w-border); padding-left: 1.5rem; display: grid; gap: 2.25rem; margin-top: 2rem; }
${s} .sc-tl-item { position: relative; background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 14px; overflow: hidden; display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
${s} .sc-tl-item::before { content: ""; position: absolute; left: -1.95rem; top: 1.5rem; width: 12px; height: 12px; border-radius: 999px; background: var(--sc-w-accent); }
${s} .sc-tl-item img { width: 100%; height: 220px; object-fit: cover; display: block; }
`,
      html: `
<div class="sc-container">
  <span class="sc-kicker">Timeline</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  <div class="sc-tl-list">
    ${events
      .map(
        (ev, i) => `
    <article class="sc-tl-item sc-reveal sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="events[${i}]" data-sc-part-label="Event #${i + 1}" data-active="${i === 0 ? 'true' : 'false'}">
      <div style="padding:1.5rem">
        <span class="sc-kicker" data-sc-part="events[${i}].date" data-sc-part-label="Event #${i + 1} Date" data-sc-editable="text">${escapeHtml(ev.date)}</span>
        <h3 data-sc-part="events[${i}].title" data-sc-part-label="Event #${i + 1} Heading" data-sc-editable="text" style="font-size:var(--sc-step-h3)">${escapeHtml(ev.title)}</h3>
        <p data-sc-part="events[${i}].body" data-sc-part-label="Event #${i + 1} Text" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted)">${escapeHtml(ev.body)}</p>
      </div>
      ${ev.imageUrl ? `<img data-sc-part="events[${i}].imageUrl" data-sc-part-label="Event #${i + 1} Image" src="${escapeAttr(img(ev.imageUrl, String(ev.title ?? 'Milestone')))}" alt="${escapeAttr(ev.title)}" loading="lazy" />` : ''}
    </article>`,
      )
      .join('')}
  </div>
</div>`,
    };
  }

  if (type === 'interactive-map') {
    const heading = String(props.heading ?? '');
    const locations = (Array.isArray(props.locations) ? props.locations : []) as Array<{
      name: string;
      lat: number;
      lng: number;
      body: string;
    }>;
    // Deterministic equirectangular projection inside a clean offline-safe SVG map
    const project = (lat: number, lng: number) => ({
      x: Number((((lng + 180) / 360) * 800).toFixed(1)),
      y: Number((((90 - lat) / 180) * 420).toFixed(1)),
    });
    return {
      css: `
${s} .sc-map-grid { display: grid; grid-template-columns: 1.25fr 0.75fr; gap: 1.5rem; margin-top: 1.5rem; align-items: start; }
${s} .sc-map-stage { position: sticky; top: 3rem; background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 16px; padding: 0.75rem; }
${s} .sc-map-svg { width: 100%; height: auto; display: block; border-radius: 10px; background: var(--sc-w-bg); }
${s} .sc-map-pin { opacity: 0.35; transition: opacity 200ms ease, transform 200ms ease; transform-origin: center; }
${s} .sc-map-pin[data-visible="true"] { opacity: 1; }
${s} .sc-map-cards { display: grid; gap: 24vh; padding: 6vh 0; }
${s} .sc-map-card { background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 12px; padding: 1.15rem; }
@media (max-width: 760px) {
  ${s} .sc-map-grid { grid-template-columns: 1fr; }
  ${s} .sc-map-stage { position: relative; top: auto; }
  ${s} .sc-map-cards { gap: 1rem; padding: 0; }
}
`,
      html: `
<div class="sc-container">
  <span class="sc-kicker">Interactive Map</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  <div class="sc-map-grid">
    <div class="sc-map-stage">
      <svg class="sc-map-svg" viewBox="0 0 800 420" role="img" aria-label="${escapeAttr(heading)}">
        <g stroke="${escapeAttr(ctx.text)}" stroke-opacity="0.12" stroke-width="1">
          ${[1, 2, 3, 4, 5].map((r) => `<line x1="0" y1="${r * 70}" x2="800" y2="${r * 70}"/>`).join('')}
          ${[1, 2, 3, 4, 5, 6, 7].map((c) => `<line x1="${c * 100}" y1="0" x2="${c * 100}" y2="420"/>`).join('')}
        </g>
        <polyline fill="none" stroke="${escapeAttr(ctx.accent)}" stroke-width="2" stroke-dasharray="5 4" points="${locations.map((l) => { const p = project(l.lat, l.lng); return `${p.x},${p.y}`; }).join(' ')}" />
        ${locations
          .map((loc, i) => {
            const p = project(loc.lat, loc.lng);
            return `<g class="sc-map-pin" data-sc-stage-item="${i}" data-visible="${i === 0 ? 'true' : 'false'}">
              <circle cx="${p.x}" cy="${p.y}" r="10" fill="${escapeAttr(ctx.accent)}" stroke="#ffffff" stroke-width="2"/>
              <text x="${p.x + 14}" y="${p.y + 4}" fill="${escapeAttr(ctx.text)}" font-size="13" font-weight="600">${escapeHtml(loc.name)}</text>
            </g>`;
          })
          .join('')}
      </svg>
    </div>
    <div class="sc-map-cards">
      ${locations
        .map(
          (loc, i) => `
      <div class="sc-map-card sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="locations[${i}]" data-sc-part-label="Location #${i + 1}" data-active="${i === 0 ? 'true' : 'false'}">
        <span class="sc-kicker">${loc.lat.toFixed(2)}, ${loc.lng.toFixed(2)}</span>
        <h3 data-sc-part="locations[${i}].name" data-sc-part-label="Location #${i + 1} Name" data-sc-editable="text" style="font-size:var(--sc-step-h3)">${escapeHtml(loc.name)}</h3>
        <p data-sc-part="locations[${i}].body" data-sc-part-label="Location #${i + 1} Text" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted)">${escapeHtml(loc.body)}</p>
      </div>`,
        )
        .join('')}
    </div>
  </div>
</div>`,
    };
  }

  if (type === 'horizontal-scroll') {
    const heading = String(props.heading ?? '');
    const panels = (Array.isArray(props.panels) ? props.panels : []) as Item[];
    return {
      css: `
${s} .sc-hs-runway { min-height: 200vh; }
${s} .sc-hs-viewport { overflow: hidden; width: 100%; }
${s} .sc-hs-track { display: flex; gap: 1.5rem; will-change: transform; padding: 1rem 0; }
${s} .sc-hs-panel { flex: 0 0 min(78vw, 440px); background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 16px; overflow: hidden; }
${s} .sc-hs-panel img { width: 100%; height: 240px; object-fit: cover; display: block; }
@media (prefers-reduced-motion: reduce) {
  ${s} .sc-hs-track { flex-wrap: wrap; transform: none !important; }
}
`,
      html: `
<div class="sc-container sc-hs-runway sc-runway">
  <div class="sc-stage">
    <span class="sc-kicker">Horizontal Scroll</span>
    <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
    <div class="sc-hs-viewport">
      <div class="sc-hs-track" data-sc-h-track>
        ${panels
          .map(
            (p, i) => `
        <article class="sc-hs-panel" data-sc-part="panels[${i}]" data-sc-part-label="Panel #${i + 1}">
          ${p.imageUrl ? `<img data-sc-part="panels[${i}].imageUrl" data-sc-part-label="Panel #${i + 1} Image" src="${escapeAttr(img(p.imageUrl, String(p.title ?? 'Panel')))}" alt="${escapeAttr(p.title)}" loading="lazy" />` : ''}
          <div style="padding:1.25rem">
            <h3 data-sc-part="panels[${i}].title" data-sc-part-label="Panel #${i + 1} Heading" data-sc-editable="text" style="font-size:var(--sc-step-h3)">${escapeHtml(p.title)}</h3>
            <p data-sc-part="panels[${i}].body" data-sc-part-label="Panel #${i + 1} Text" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted)">${escapeHtml(p.body)}</p>
          </div>
        </article>`,
          )
          .join('')}
      </div>
    </div>
  </div>
</div>`,
    };
  }

  if (type === 'depth-parallax') {
    const heading = String(props.heading ?? '');
    const subheading = String(props.subheading ?? '');
    const intensity = Number(props.intensity ?? 1);
    const bgUrl = img(props.backgroundUrl, 'Background Layer');
    const midUrl = img(props.midgroundUrl, 'Midground Layer');
    const fgUrl = img(props.foregroundUrl, 'Foreground Layer');
    return {
      css: `
${s} .sc-dp-runway { min-height: 190vh; }
${s} .sc-dp-box { position: relative; height: min(76vh, 540px); border-radius: 18px; overflow: hidden; border: 1px solid var(--sc-w-border); }
${s} .sc-dp-layer { position: absolute; inset: -4%; width: 108%; height: 108%; object-fit: cover; will-change: transform; }
${s} .sc-dp-mid { opacity: 0.55; mix-blend-mode: screen; }
${s} .sc-dp-fg { opacity: 0.35; }
${s} .sc-dp-copy { position: relative; z-index: 4; padding: 2rem; max-width: 600px; background: color-mix(in srgb, var(--sc-w-bg) 72%, transparent); border-radius: 14px; margin: 2rem; }
`,
      html: `
<div class="sc-container sc-dp-runway sc-runway">
  <div class="sc-stage">
    <div class="sc-dp-box">
      <img class="sc-dp-layer" data-layer="bg" src="${escapeAttr(bgUrl)}" alt="" aria-hidden="true" />
      <img class="sc-dp-layer sc-dp-mid" data-layer="mid" src="${escapeAttr(midUrl)}" alt="" aria-hidden="true" />
      <img class="sc-dp-layer sc-dp-fg" data-layer="fg" src="${escapeAttr(fgUrl)}" alt="" aria-hidden="true" />
      <div class="sc-dp-copy">
        <span class="sc-kicker">Depth Parallax · 25 Credits/Scene</span>
        <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
        ${subheading ? `<p data-sc-part="subheading" data-sc-part-label="Subheading" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted)">${escapeHtml(subheading)}</p>` : ''}
      </div>
    </div>
  </div>
</div>`,
    };
  }

  return null;
}
