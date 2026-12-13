import type { WidgetType } from '../types.ts';
import { escapeAttr, escapeHtml, resolveMediaSrc } from './assets.ts';
import type { RenderedWidgetFragment, WidgetRenderContext } from './widgets-video-pinned.ts';

type Item = { title?: string; body?: string; imageUrl?: string; caption?: string; href?: string; number?: string; tag?: string };

export function renderGalleryOrNarrativeWidget(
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

  if (type === 'carousel') {
    const heading = String(props.heading ?? '');
    const items = (Array.isArray(props.items) ? props.items : []) as Item[];
    return {
      css: `
${s} .sc-car-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 1rem; }
${s} .sc-car-track { display: flex; gap: 1.25rem; overflow-x: auto; scroll-snap-type: x mandatory; padding-bottom: 0.75rem; }
${s} .sc-car-card { flex: 0 0 min(80vw, 320px); scroll-snap-align: start; background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 14px; overflow: hidden; }
${s} .sc-car-card img { width: 100%; height: 200px; object-fit: cover; display: block; }
${s} .sc-icon-btn { background: var(--sc-w-surface); color: var(--sc-w-text); border: 1px solid var(--sc-w-border); width: 38px; height: 38px; border-radius: 999px; cursor: pointer; font-size: 16px; }
`,
      html: `
<div class="sc-container" data-sc-carousel>
  <div class="sc-car-head">
    <div><span class="sc-kicker">Carousel</span><h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2);margin:0">${escapeHtml(heading)}</h2></div>
    <div style="display:flex;gap:0.5rem">
      <button type="button" class="sc-icon-btn" data-sc-c-prev aria-label="Previous slide">&#8592;</button>
      <button type="button" class="sc-icon-btn" data-sc-c-next aria-label="Next slide">&#8594;</button>
    </div>
  </div>
  <div class="sc-car-track" data-sc-c-track tabindex="0" aria-label="${escapeAttr(heading)}">
    ${items
      .map(
        (it, i) => `
    <article class="sc-car-card" data-sc-part="items[${i}]" data-sc-part-label="Card #${i + 1}">
      <img data-sc-part="items[${i}].imageUrl" data-sc-part-label="Card #${i + 1} Image" src="${escapeAttr(img(it.imageUrl, String(it.title ?? 'Card')))}" alt="${escapeAttr(it.title)}" loading="lazy" />
      <div style="padding:1rem"><h3 data-sc-part="items[${i}].title" data-sc-part-label="Card #${i + 1} Heading" data-sc-editable="text" style="font-size:var(--sc-step-h3)">${escapeHtml(it.title)}</h3><p data-sc-part="items[${i}].body" data-sc-part-label="Card #${i + 1} Text" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted)">${escapeHtml(it.body)}</p></div>
    </article>`,
      )
      .join('')}
  </div>
</div>`,
    };
  }

  if (type === 'slideshow') {
    const heading = String(props.heading ?? '');
    const slides = (Array.isArray(props.slides) ? props.slides : []) as Item[];
    return {
      css: `
${s} .sc-ss-box { position: relative; border-radius: 16px; overflow: hidden; border: 1px solid var(--sc-w-border); background: var(--sc-w-surface); margin-top: 1.25rem; }
${s} .sc-ss-slide img { width: 100%; height: min(62vh, 460px); object-fit: cover; display: block; }
${s} .sc-ss-controls { display: flex; justify-content: space-between; align-items: center; padding: 0.85rem 1.25rem; border-top: 1px solid var(--sc-w-border); }
${s} .sc-ss-dots { display: flex; gap: 0.45rem; }
${s} .sc-ss-dot { width: 10px; height: 10px; border-radius: 999px; border: 0; background: var(--sc-w-border); cursor: pointer; padding: 0; }
${s} .sc-ss-dot[aria-selected="true"] { background: var(--sc-w-accent); transform: scale(1.25); }
`,
      html: `
<div class="sc-container" data-sc-slideshow>
  <span class="sc-kicker">Slideshow</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  <div class="sc-ss-box">
    ${slides
      .map(
        (sl, i) => `
    <figure class="sc-ss-slide" data-sc-slide data-sc-part="slides[${i}]" data-sc-part-label="Slide #${i + 1}" style="margin:0" ${i === 0 ? '' : 'hidden'}>
      <img data-sc-part="slides[${i}].imageUrl" data-sc-part-label="Slide #${i + 1} Image" src="${escapeAttr(img(sl.imageUrl, String(sl.title ?? 'Slide')))}" alt="${escapeAttr(sl.title)}" loading="lazy" />
      <figcaption style="padding:1rem 1.25rem"><h3 data-sc-part="slides[${i}].title" data-sc-part-label="Slide #${i + 1} Heading" data-sc-editable="text" style="font-size:var(--sc-step-h3);margin-bottom:0.25rem">${escapeHtml(sl.title)}</h3><p data-sc-part="slides[${i}].body" data-sc-part-label="Slide #${i + 1} Text" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted)">${escapeHtml(sl.body)}</p></figcaption>
    </figure>`,
      )
      .join('')}
    <div class="sc-ss-controls">
      <button type="button" class="sc-btn" data-sc-prev aria-label="Previous slide">Prev</button>
      <div class="sc-ss-dots" role="tablist" aria-label="Slides">
        ${slides.map((_, i) => `<button type="button" class="sc-ss-dot" data-sc-dot role="tab" aria-selected="${i === 0 ? 'true' : 'false'}" aria-label="Slide ${i + 1}"></button>`).join('')}
      </div>
      <button type="button" class="sc-btn" data-sc-next aria-label="Next slide">Next</button>
    </div>
  </div>
</div>`,
    };
  }

  if (type === 'bento-grid') {
    const heading = String(props.heading ?? '');
    const tiles = (Array.isArray(props.tiles) ? props.tiles : []) as Item[];
    return {
      css: `
${s} .sc-bento { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1rem; margin-top: 1.5rem; }
${s} .sc-bento-tile { position: relative; border-radius: 14px; overflow: hidden; border: 1px solid var(--sc-w-border); background: var(--sc-w-surface); color: inherit; text-decoration: none; min-height: 190px; display: flex; flex-direction: column; justify-content: flex-end; }
${s} .sc-bento-tile:first-child { grid-column: span 2; grid-row: span 2; min-height: 396px; }
${s} .sc-bento-tile img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.48; }
${s} .sc-bento-cap { position: relative; z-index: 2; padding: 1rem; background: linear-gradient(transparent, color-mix(in srgb, var(--sc-w-bg) 88%, transparent)); }
@media (max-width: 760px) {
  ${s} .sc-bento { grid-template-columns: 1fr; }
  ${s} .sc-bento-tile:first-child { grid-column: span 1; grid-row: span 1; min-height: 240px; }
}
`,
      html: `
<div class="sc-container">
  <span class="sc-kicker">Bento Grid</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  <div class="sc-bento">
    ${tiles
      .map(
        (t, i) => `
    <a class="sc-bento-tile" data-sc-part="tiles[${i}]" data-sc-part-label="Tile #${i + 1}" href="${escapeAttr(t.href || '#')}">
      <img data-sc-part="tiles[${i}].imageUrl" data-sc-part-label="Tile #${i + 1} Image" src="${escapeAttr(img(t.imageUrl, String(t.title ?? 'Tile')))}" alt="${escapeAttr(t.title)}" loading="lazy" />
      <div class="sc-bento-cap">
        <h3 data-sc-part="tiles[${i}].title" data-sc-part-label="Tile #${i + 1} Heading" data-sc-editable="text" style="font-size:var(--sc-step-h3);margin-bottom:0.2rem">${escapeHtml(t.title)}</h3>
        <p data-sc-part="tiles[${i}].caption" data-sc-part-label="Tile #${i + 1} Caption" data-sc-editable="text" style="margin:0;font-size:var(--sc-step-small);color:var(--sc-w-muted)">${escapeHtml(t.caption)}</p>
      </div>
    </a>`,
      )
      .join('')}
  </div>
</div>`,
    };
  }

  if (type === 'expanding-strip') {
    const heading = String(props.heading ?? '');
    const panels = (Array.isArray(props.panels) ? props.panels : []) as Item[];
    return {
      css: `
${s} .sc-strip { display: flex; gap: 0.75rem; min-height: 380px; margin-top: 1.5rem; }
${s} .sc-strip-item { flex: 1; position: relative; border-radius: 14px; overflow: hidden; border: 1px solid var(--sc-w-border); cursor: pointer; background: var(--sc-w-surface); color: inherit; text-align: left; padding: 0; transition: flex 240ms ease; display: flex; flex-direction: column; justify-content: flex-end; }
${s} .sc-strip-item[data-expanded="true"] { flex: 3; }
${s} .sc-strip-item img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.52; }
${s} .sc-strip-meta { position: relative; z-index: 2; padding: 1.15rem; background: linear-gradient(transparent, color-mix(in srgb, var(--sc-w-bg) 90%, transparent)); }
${s} .sc-strip-body { display: none; margin: 0.35rem 0 0; color: var(--sc-w-muted); }
${s} .sc-strip-item[data-expanded="true"] .sc-strip-body { display: block; }
@media (max-width: 720px) {
  ${s} .sc-strip { flex-direction: column; min-height: auto; }
  ${s} .sc-strip-item { min-height: 110px; }
  ${s} .sc-strip-item[data-expanded="true"] { min-height: 220px; }
}
`,
      html: `
<div class="sc-container" data-sc-expanding-strip>
  <span class="sc-kicker">Expanding Strip · Tap or Hover</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  <div class="sc-strip">
    ${panels
      .map(
        (p, i) => `
    <button type="button" class="sc-strip-item" data-sc-strip-item data-sc-part="panels[${i}]" data-sc-part-label="Panel #${i + 1}" data-expanded="${i === 0 ? 'true' : 'false'}" aria-expanded="${i === 0 ? 'true' : 'false'}">
      <img data-sc-part="panels[${i}].imageUrl" data-sc-part-label="Panel #${i + 1} Image" src="${escapeAttr(img(p.imageUrl, String(p.title ?? 'Panel')))}" alt="${escapeAttr(p.title)}" loading="lazy" />
      <div class="sc-strip-meta">
        <h3 data-sc-part="panels[${i}].title" data-sc-part-label="Panel #${i + 1} Heading" data-sc-editable="text" style="font-size:var(--sc-step-h3);margin:0">${escapeHtml(p.title)}</h3>
        <p class="sc-strip-body" data-sc-part="panels[${i}].body" data-sc-part-label="Panel #${i + 1} Text" data-sc-editable="text">${escapeHtml(p.body)}</p>
      </div>
    </button>`,
      )
      .join('')}
  </div>
</div>`,
    };
  }

  if (type === 'grid-chapters') {
    const heading = String(props.heading ?? '');
    const chapters = (Array.isArray(props.chapters) ? props.chapters : []) as Item[];
    return {
      css: `
${s} .sc-gc-row { display: grid; grid-template-columns: repeat(12, 1fr); gap: 1rem; padding: 1.35rem 0; border-top: 1px solid var(--sc-w-border); align-items: baseline; }
${s} .sc-gc-row:last-child { border-bottom: 1px solid var(--sc-w-border); }
${s} .sc-gc-num { grid-column: span 2; font-weight: 700; color: var(--sc-w-accent); font-size: 1.25rem; }
${s} .sc-gc-title { grid-column: span 4; }
${s} .sc-gc-sum { grid-column: span 6; color: var(--sc-w-muted); }
@media (max-width: 720px) {
  ${s} .sc-gc-num, ${s} .sc-gc-title, ${s} .sc-gc-sum { grid-column: span 12; }
}
`,
      html: `
<div class="sc-container">
  <span class="sc-kicker">12-Column Grid Chapters</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  <div style="margin-top:1.5rem">
    ${chapters
      .map(
        (ch, i) => `
    <div class="sc-gc-row sc-reveal sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="chapters[${i}]" data-sc-part-label="Chapter #${i + 1}" data-active="${i === 0 ? 'true' : 'false'}">
      <div class="sc-gc-num" data-sc-part="chapters[${i}].number" data-sc-part-label="Chapter #${i + 1} Number" data-sc-editable="text">${escapeHtml(ch.number ?? String(i + 1).padStart(2, '0'))}</div>
      <div class="sc-gc-title">
        ${ch.tag ? `<span class="sc-kicker" data-sc-part="chapters[${i}].tag" data-sc-part-label="Chapter #${i + 1} Tag" data-sc-editable="text">${escapeHtml(ch.tag)}</span>` : ''}
        <h3 data-sc-part="chapters[${i}].title" data-sc-part-label="Chapter #${i + 1} Title" data-sc-editable="text" style="font-size:var(--sc-step-h3);margin:0">${escapeHtml(ch.title)}</h3>
      </div>
      <div class="sc-gc-sum" data-sc-part="chapters[${i}].body" data-sc-part-label="Chapter #${i + 1} Summary" data-sc-editable="text">${escapeHtml(ch.body ?? (ch as Record<string, unknown>).summary ?? '')}</div>
    </div>`,
      )
      .join('')}
  </div>
</div>`,
    };
  }

  if (type === 'book-page') {
    const heading = String(props.heading ?? '');
    const byline = String(props.byline ?? '');
    const paragraphs = (Array.isArray(props.paragraphs) ? props.paragraphs : []) as string[];
    return {
      css: `
${s} .sc-book-sheet { max-width: 720px; margin: 0 auto; background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 12px; padding: clamp(1.75rem, 4vw, 3.25rem); box-shadow: 0 24px 60px rgba(0,0,0,0.28); }
${s} .sc-book-para { opacity: 0.24; transition: opacity 220ms ease; font-size: 1.1rem; line-height: 1.75; }
${s} .sc-book-para[data-revealed="true"] { opacity: 1; }
@media (prefers-reduced-motion: reduce) { ${s} .sc-book-para { opacity: 1; } }
`,
      html: `
<div class="sc-container sc-runway">
  <div class="sc-stage">
    <article class="sc-book-sheet">
      ${byline ? `<span class="sc-kicker" data-sc-part="byline" data-sc-part-label="Byline" data-sc-editable="text">${escapeHtml(byline)}</span>` : ''}
      <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
      ${paragraphs.map((p, i) => `<p class="sc-book-para" data-sc-para data-sc-part="paragraphs[${i}]" data-sc-part-label="Paragraph #${i + 1}" data-sc-editable="text" data-revealed="${i === 0 ? 'true' : 'false'}">${escapeHtml(p)}</p>`).join('')}
    </article>
  </div>
</div>`,
    };
  }

  if (type === 'process') {
    const heading = String(props.heading ?? '');
    const steps = (Array.isArray(props.steps) ? props.steps : []) as Array<{ stepNumber?: string; title: string; body: string }>;
    return {
      css: `
${s} .sc-proc-list { border-left: 2px solid var(--sc-w-border); padding-left: 1.5rem; display: grid; gap: 1.5rem; margin-top: 1.5rem; }
${s} .sc-proc-item { background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 12px; padding: 1.25rem; opacity: 0.5; transition: opacity 220ms ease, border-color 220ms ease; }
${s} .sc-proc-item[data-active="true"] { opacity: 1; border-color: var(--sc-w-accent); }
`,
      html: `
<div class="sc-container">
  <span class="sc-kicker">Process</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  <div class="sc-proc-list">
    ${steps
      .map(
        (st, i) => `
    <div class="sc-proc-item sc-step" data-sc-step="${i}" data-sc-widget="${ctx.widgetId}" data-sc-part="steps[${i}]" data-sc-part-label="Step #${i + 1}" data-active="${i === 0 ? 'true' : 'false'}">
      <span class="sc-kicker" data-sc-part="steps[${i}].stepNumber" data-sc-part-label="Step #${i + 1} Number" data-sc-editable="text">${escapeHtml(st.stepNumber ?? `0${i + 1}`)}</span>
      <h3 data-sc-part="steps[${i}].title" data-sc-part-label="Step #${i + 1} Heading" data-sc-editable="text" style="font-size:var(--sc-step-h3)">${escapeHtml(st.title)}</h3>
      <p data-sc-part="steps[${i}].body" data-sc-part-label="Step #${i + 1} Text" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted)">${escapeHtml(st.body)}</p>
    </div>`,
      )
      .join('')}
  </div>
</div>`,
    };
  }

  if (type === 'process-rail') {
    const heading = String(props.heading ?? '');
    const steps = (Array.isArray(props.steps) ? props.steps : []) as Array<{ label: string; title: string; body: string }>;
    return {
      css: `
${s} .sc-rail-scroll { overflow-x: auto; padding: 1.5rem 0 0.75rem; }
${s} .sc-rail-track { position: relative; height: 4px; background: var(--sc-w-border); border-radius: 99px; margin-bottom: 1.5rem; min-width: 560px; }
${s} .sc-rail-fill { position: absolute; inset: 0; background: var(--sc-w-accent); transform-origin: left center; transform: scaleX(0.25); border-radius: 99px; }
${s} .sc-rail-bead { position: absolute; top: 50%; left: 0; width: 14px; height: 14px; border-radius: 999px; background: var(--sc-w-accent); border: 2px solid #fff; transform: translate3d(0,-50%,0); }
${s} .sc-rail-cols { display: grid; grid-template-columns: repeat(${Math.max(2, steps.length)}, minmax(160px, 1fr)); gap: 1rem; min-width: 560px; }
${s} .sc-rail-step { background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 12px; padding: 1rem; }
`,
      html: `
<div class="sc-container sc-runway">
  <div class="sc-stage">
    <span class="sc-kicker">Process Rail</span>
    <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
    <div class="sc-rail-scroll">
      <div class="sc-rail-track"><div class="sc-rail-fill" data-sc-rail-fill></div><div class="sc-rail-bead" data-sc-rail-bead></div></div>
      <div class="sc-rail-cols">
        ${steps
          .map(
            (st, i) => `
        <div class="sc-rail-step" data-sc-part="steps[${i}]" data-sc-part-label="Step #${i + 1}">
          <span class="sc-kicker" data-sc-part="steps[${i}].label" data-sc-part-label="Step #${i + 1} Label" data-sc-editable="text">${escapeHtml(st.label)}</span>
          <h3 data-sc-part="steps[${i}].title" data-sc-part-label="Step #${i + 1} Heading" data-sc-editable="text" style="font-size:var(--sc-step-h3)">${escapeHtml(st.title)}</h3>
          <p data-sc-part="steps[${i}].body" data-sc-part-label="Step #${i + 1} Text" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted);font-size:var(--sc-step-small)">${escapeHtml(st.body)}</p>
        </div>`,
          )
          .join('')}
      </div>
    </div>
  </div>
</div>`,
    };
  }

  if (type === 'focus-text') {
    const kicker = String(props.kicker ?? '');
    const sentence = String(props.sentence ?? '');
    const words = sentence.split(/\s+/).filter(Boolean);
    return {
      css: `
${s} .sc-ft-line { font-family: var(--sc-w-heading-font); font-size: clamp(1.75rem, 4.5vw, 3.25rem); line-height: 1.25; font-weight: 700; max-width: 24ch; }
${s} .sc-ft-word { opacity: 0.28; transition: opacity 180ms ease, color 180ms ease; display: inline-block; margin-right: 0.28em; }
${s} .sc-ft-word[data-focused="true"] { opacity: 1; color: var(--sc-w-accent); }
@media (prefers-reduced-motion: reduce) { ${s} .sc-ft-word { opacity: 1; } }
`,
      html: `
<div class="sc-container sc-runway">
  <div class="sc-stage">
    ${kicker ? `<span class="sc-kicker" data-sc-part="kicker" data-sc-part-label="Kicker" data-sc-editable="text">${escapeHtml(kicker)}</span>` : ''}
    <p class="sc-ft-line" data-sc-part="sentence" data-sc-part-label="Sentence" data-sc-editable="text">
      ${words.map((w, i) => `<span class="sc-ft-word" data-sc-word data-focused="${i === 0 ? 'true' : 'false'}">${escapeHtml(w)}</span>`).join('')}
    </p>
  </div>
</div>`,
    };
  }

  if (type === 'word-roller') {
    const prefix = String(props.prefix ?? '');
    const words = (Array.isArray(props.words) ? props.words : []) as string[];
    const suffix = String(props.suffix ?? '');
    return {
      css: `
${s} .sc-wr-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; font-family: var(--sc-w-heading-font); font-size: clamp(1.6rem, 3.5vw, 2.75rem); font-weight: 700; }
${s} .sc-wr-window { height: 44px; overflow: hidden; border-bottom: 2px solid var(--sc-w-accent); color: var(--sc-w-accent); }
${s} .sc-wr-col { transition: transform 200ms ease; }
${s} .sc-wr-item { height: 44px; line-height: 44px; white-space: nowrap; }
`,
      html: `
<div class="sc-container sc-runway" data-words-count="${words.length}">
  <div class="sc-stage">
    <div class="sc-wr-wrap">
      <span>${escapeHtml(prefix)}</span>
      <div class="sc-wr-window" aria-live="polite">
        <div class="sc-wr-col" data-sc-roller-col>
          ${words.map((w) => `<div class="sc-wr-item">${escapeHtml(w)}</div>`).join('')}
        </div>
      </div>
      ${suffix ? `<span>${escapeHtml(suffix)}</span>` : ''}
    </div>
  </div>
</div>`,
    };
  }

  if (type === 'faq-cards') {
    const heading = String(props.heading ?? '');
    const intro = String(props.intro ?? '');
    const items = (Array.isArray(props.items) ? props.items : []) as Array<{ question: string; answer: string }>;
    return {
      css: `
${s} .sc-fc-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 1rem; flex-wrap: wrap; }
${s} .sc-fc-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 1rem; margin-top: 1.5rem; }
${s} .sc-fc-card { text-align: left; background: var(--sc-w-surface); color: inherit; border: 1px solid var(--sc-w-border); border-radius: 14px; padding: 1.25rem; cursor: pointer; transition: border-color 180ms ease; }
${s} .sc-fc-card[data-open="true"] { border-color: var(--sc-w-accent); }
${s} .sc-fc-ans { display: none; margin: 0.75rem 0 0; color: var(--sc-w-muted); }
${s} .sc-fc-card[data-open="true"] .sc-fc-ans { display: block; }
`,
      html: `
<div class="sc-container" data-sc-faq-cards>
  <div class="sc-fc-head">
    <div><span class="sc-kicker">FAQ Cards</span><h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>${intro ? `<p class="sc-sub" data-sc-part="intro" data-sc-part-label="Intro" data-sc-editable="text" style="margin-bottom:0">${escapeHtml(intro)}</p>` : ''}</div>
    <div style="display:flex;gap:0.5rem">
      <button type="button" class="sc-btn" data-sc-faq-prev aria-label="Previous question">&#8592;</button>
      <button type="button" class="sc-btn" data-sc-faq-next aria-label="Next question">&#8594;</button>
    </div>
  </div>
  <div class="sc-fc-grid">
    ${items
      .map(
        (it, i) => `
    <button type="button" class="sc-fc-card" data-sc-faq-card data-sc-part="items[${i}]" data-sc-part-label="FAQ #${i + 1}" data-open="${i === 0 ? 'true' : 'false'}" aria-expanded="${i === 0 ? 'true' : 'false'}">
      <strong data-sc-part="items[${i}].question" data-sc-part-label="FAQ #${i + 1} Question" data-sc-editable="text" style="display:block;font-size:1.05rem">${escapeHtml(it.question)}</strong>
      <p class="sc-fc-ans" data-sc-part="items[${i}].answer" data-sc-part-label="FAQ #${i + 1} Answer" data-sc-editable="text">${escapeHtml(it.answer)}</p>
    </button>`,
      )
      .join('')}
  </div>
</div>`,
    };
  }

  if (type === 'faq-accordion') {
    const heading = String(props.heading ?? '');
    const items = (Array.isArray(props.items) ? props.items : []) as Array<{ question: string; answer: string }>;
    return {
      css: `
${s} .sc-acc-list { display: grid; gap: 0.75rem; margin-top: 1.5rem; max-width: 780px; }
${s} .sc-acc-item { background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 18px; overflow: hidden; }
${s} .sc-acc-btn { width: 100%; text-align: left; background: none; color: inherit; border: 0; padding: 1rem 1.25rem; font: inherit; font-weight: 600; cursor: pointer; display: flex; justify-content: space-between; align-items: center; }
${s} .sc-acc-panel { padding: 0 1.25rem 1.15rem; color: var(--sc-w-muted); }
`,
      html: `
<div class="sc-container" data-sc-accordion>
  <span class="sc-kicker">FAQ Accordion</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  <div class="sc-acc-list">
    ${items
      .map((it, i) => {
        const pid = `${ctx.scope}-panel-${i}`;
        return `
    <div class="sc-acc-item" data-sc-part="items[${i}]" data-sc-part-label="FAQ #${i + 1}">
      <button type="button" class="sc-acc-btn" data-sc-acc-btn aria-expanded="${i === 0 ? 'true' : 'false'}" aria-controls="${pid}">
        <span data-sc-part="items[${i}].question" data-sc-part-label="FAQ #${i + 1} Question" data-sc-editable="text">${escapeHtml(it.question)}</span><span aria-hidden="true">+</span>
      </button>
      <div id="${pid}" class="sc-acc-panel" data-sc-part="items[${i}].answer" data-sc-part-label="FAQ #${i + 1} Answer" data-sc-editable="text" ${i === 0 ? '' : 'hidden'}>${escapeHtml(it.answer)}</div>
    </div>`;
      })
      .join('')}
  </div>
</div>`,
    };
  }

  // ── EDITOR-ONLY EXTRAS (5) ──────────────────────────────────────────────────
  if (type === 'form') {
    const heading = String(props.heading ?? 'Contact us');
    const subheading = String(props.subheading ?? '');
    const submitLabel = String(props.submitLabel ?? 'Submit');
    const successMessage = String(props.successMessage ?? 'Submitted!');
    return {
      css: `
${s} .sc-form-box { max-width: 560px; background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 16px; padding: 1.5rem; display: grid; gap: 0.9rem; }
${s} .sc-form-input { width: 100%; padding: 0.7rem 0.85rem; border-radius: 8px; border: 1px solid var(--sc-w-border); background: var(--sc-w-bg); color: var(--sc-w-text); font: inherit; }
`,
      html: `
<div class="sc-container">
  <span class="sc-kicker">Editor-Only · Form</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  ${subheading ? `<p class="sc-sub" data-sc-part="subheading" data-sc-part-label="Subheading" data-sc-editable="text">${escapeHtml(subheading)}</p>` : ''}
  <form class="sc-form-box" data-sc-form data-story-id="${escapeAttr(ctx.storyId || '')}" data-success="${escapeAttr(successMessage)}">
    <label><span>Name</span><input class="sc-form-input" name="name" required /></label>
    <label><span>Email</span><input class="sc-form-input" name="email" type="email" required /></label>
    <label><span>Message</span><textarea class="sc-form-input" name="message" rows="3"></textarea></label>
    <button type="submit" class="sc-btn" data-sc-part="submitLabel" data-sc-part-label="Button" data-sc-editable="text">${escapeHtml(submitLabel)}</button>
    <p data-sc-form-status role="status" style="margin:0;color:var(--sc-w-accent)"></p>
  </form>
</div>`,
    };
  }

  if (type === 'ai-spotlight') {
    const eyebrow = String(props.eyebrow ?? 'AI Spotlight');
    const heading = String(props.heading ?? '');
    const takeaway = String(props.takeaway ?? '');
    const metricLabel = String(props.metricLabel ?? '');
    const metricValue = String(props.metricValue ?? '');
    return {
      css: `
${s} .sc-ais-box { background: var(--sc-w-surface); border: 1px solid var(--sc-w-accent); border-radius: 18px; padding: 2rem; display: grid; grid-template-columns: 1fr auto; gap: 1.5rem; align-items: center; }
${s} .sc-ais-stat { text-align: right; }
${s} .sc-ais-val { font-size: clamp(2rem, 5vw, 3.5rem); font-weight: 800; color: var(--sc-w-accent); line-height: 1; }
@media (max-width: 640px) { ${s} .sc-ais-box { grid-template-columns: 1fr; } ${s} .sc-ais-stat { text-align: left; } }
`,
      html: `
<div class="sc-container">
  <div class="sc-ais-box">
    <div>
      <span class="sc-kicker" data-sc-part="eyebrow" data-sc-part-label="Eyebrow" data-sc-editable="text">${escapeHtml(eyebrow)}</span>
      <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
      <p data-sc-part="takeaway" data-sc-part-label="Takeaway" data-sc-editable="text" style="margin:0;color:var(--sc-w-muted)">${escapeHtml(takeaway)}</p>
    </div>
    ${metricValue ? `<div class="sc-ais-stat"><div class="sc-ais-val" data-sc-part="metricValue" data-sc-part-label="Metric Value" data-sc-editable="text">${escapeHtml(metricValue)}</div><div data-sc-part="metricLabel" data-sc-part-label="Metric Label" data-sc-editable="text" style="color:var(--sc-w-muted)">${escapeHtml(metricLabel)}</div></div>` : ''}
  </div>
</div>`,
    };
  }

  if (type === 'custom') {
    const displayMode = props.displayMode === 'image' ? 'image' : 'editorial';
    if (displayMode === 'image') {
      const rawImg = typeof props.imageUrl === 'string' ? props.imageUrl.trim() : '';
      const alt = String(props.altText || props.heading || 'Story image');
      const linkUrl = typeof props.imageLinkUrl === 'string' ? props.imageLinkUrl.trim() : '';
      const newTab = Boolean(props.imageLinkNewTab);
      const inner = rawImg
        ? `<img data-sc-part="imageUrl" data-sc-part-label="Image" src="${escapeAttr(img(rawImg, alt))}" alt="${escapeAttr(alt)}" style="width:100%;display:block;border-radius:14px;object-fit:cover" loading="lazy" />`
        : `<div data-sc-part="imageUrl" data-sc-part-label="Image" class="sc-img-empty">
             <div style="font-size:1.75rem;line-height:1">&#128444;&#65039;</div>
             <strong style="font-size:0.95rem">No image yet</strong>
             <span style="font-size:0.82rem;opacity:0.75">Click Change image to Generate with AI, Upload a file, or pick from Media library</span>
           </div>`;
      const wrapped = rawImg && linkUrl
        ? `<a href="${escapeAttr(linkUrl)}"${newTab ? ' target="_blank" rel="noopener noreferrer"' : ''} style="display:block;color:inherit;text-decoration:none;cursor:pointer">${inner}</a>`
        : inner;
      return {
        css: `
${s} .sc-img-empty { min-height: 240px; border: 2px dashed rgba(148,163,184,0.45); background: rgba(148,163,184,0.08); border-radius: 14px; display: grid; place-content: center; justify-items: center; text-align: center; gap: 0.45rem; padding: 2rem; color: var(--sc-w-text); cursor: pointer; }
`,
        html: `<div class="sc-container" data-sc-standalone-image="true">${wrapped}</div>`,
      };
    }

    const heading = String(props.heading ?? '');
    const body = String(props.body ?? '');
    const ctaLabel = String(props.ctaLabel ?? '');
    const ctaUrl = String(props.ctaUrl ?? '#');
    const imageUrl = props.imageUrl ? img(props.imageUrl, heading) : '';
    return {
      css: `
${s} .sc-cust-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 2rem; align-items: center; }
${s} .sc-cust-grid img { width: 100%; border-radius: 14px; display: block; }
`,
      html: `
<div class="sc-container sc-cust-grid">
  <div>
    <span class="sc-kicker">Custom Section</span>
    <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
    <p class="sc-sub" data-sc-part="body" data-sc-part-label="Paragraph" data-sc-editable="text">${escapeHtml(body)}</p>
    ${ctaLabel ? `<a class="sc-btn" data-sc-part="ctaLabel" data-sc-part-label="Button" data-sc-editable="text" href="${escapeAttr(ctaUrl)}">${escapeHtml(ctaLabel)}</a>` : ''}
  </div>
  ${imageUrl ? `<img data-sc-part="imageUrl" data-sc-part-label="Image" src="${escapeAttr(imageUrl)}" alt="${escapeAttr(heading)}" loading="lazy" />` : ''}
</div>`,
    };
  }

  if (type === 'shopify-buybox') {
    const title = String(props.productTitle ?? '');
    const price = String(props.price ?? '');
    const variants = (Array.isArray(props.variants) ? props.variants : []) as string[];
    const ctaLabel = String(props.ctaLabel ?? 'Add to cart');
    const imageUrl = img(props.imageUrl, title);
    return {
      css: `
${s} .sc-sb-box { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 2rem; background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 16px; padding: 1.5rem; align-items: center; }
${s} .sc-sb-box img { width: 100%; height: 280px; object-fit: cover; border-radius: 12px; display: block; }
`,
      html: `
<div class="sc-container">
  <div class="sc-sb-box">
    <img data-sc-part="imageUrl" data-sc-part-label="Product Image" src="${escapeAttr(imageUrl)}" alt="${escapeAttr(title)}" loading="lazy" />
    <div>
      <span class="sc-kicker">Shopify Buy Box</span>
      <h2 data-sc-part="productTitle" data-sc-part-label="Product Title" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(title)}</h2>
      <p data-sc-part="price" data-sc-part-label="Price" data-sc-editable="text" style="font-size:1.5rem;font-weight:700;color:var(--sc-w-accent);margin:0 0 1rem">${escapeHtml(price)}</p>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-bottom:1.25rem">
        ${variants.map((v, i) => `<span data-sc-part="variants[${i}]" data-sc-part-label="Variant #${i + 1}" data-sc-editable="text" style="padding:0.35rem 0.75rem;border:1px solid var(--sc-w-border);border-radius:8px;font-size:0.85rem">${escapeHtml(v)}</span>`).join('')}
      </div>
      <button type="button" class="sc-btn" data-sc-part="ctaLabel" data-sc-part-label="Button" data-sc-editable="text">${escapeHtml(ctaLabel)}</button>
    </div>
  </div>
</div>`,
    };
  }

  if (type === 'shopify-product-grid') {
    const heading = String(props.heading ?? '');
    const products = (Array.isArray(props.products) ? props.products : []) as Array<{
      title: string;
      price: string;
      handle: string;
      imageUrl?: string;
    }>;
    return {
      css: `
${s} .sc-sp-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 1.25rem; margin-top: 1.5rem; }
${s} .sc-sp-card { background: var(--sc-w-surface); border: 1px solid var(--sc-w-border); border-radius: 14px; overflow: hidden; }
${s} .sc-sp-card img { width: 100%; height: 200px; object-fit: cover; display: block; }
`,
      html: `
<div class="sc-container">
  <span class="sc-kicker">Shopify Collection</span>
  <h2 data-sc-part="heading" data-sc-part-label="Heading" data-sc-editable="text" style="font-size:var(--sc-step-h2)">${escapeHtml(heading)}</h2>
  <div class="sc-sp-grid">
    ${products
      .map(
        (p, i) => `
    <article class="sc-sp-card" data-sc-part="products[${i}]" data-sc-part-label="Product #${i + 1}">
      <img data-sc-part="products[${i}].imageUrl" data-sc-part-label="Product #${i + 1} Image" src="${escapeAttr(img(p.imageUrl, p.title))}" alt="${escapeAttr(p.title)}" loading="lazy" />
      <div style="padding:1rem"><h3 data-sc-part="products[${i}].title" data-sc-part-label="Product #${i + 1} Title" data-sc-editable="text" style="font-size:var(--sc-step-h3)">${escapeHtml(p.title)}</h3><p data-sc-part="products[${i}].price" data-sc-part-label="Product #${i + 1} Price" data-sc-editable="text" style="margin:0 0 0.75rem;color:var(--sc-w-accent);font-weight:700">${escapeHtml(p.price)}</p><button type="button" class="sc-btn">Add to cart</button></div>
    </article>`,
      )
      .join('')}
  </div>
</div>`,
    };
  }

  return null;
}
