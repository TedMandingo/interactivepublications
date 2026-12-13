import { gzipSync } from 'node:zlib';
import type { DesignTokens, Page, WidgetInstance } from '../types.ts';
import { DEFAULT_DESIGN_TOKENS, FONT_STACKS, resolveThemeCascade } from '../theme.ts';
import { validatePage, validateWidgetInstance } from '../validation.ts';
import { buildTypeRampCss, deterministicHash, escapeAttr, escapeHtml } from './assets.ts';
import { SHARED_RUNTIME_CSS, SHARED_RUNTIME_JS } from './runtime.ts';
import { renderVideoOrPinnedWidget, type RenderedWidgetFragment } from './widgets-video-pinned.ts';
import { renderGalleryOrNarrativeWidget } from './widgets-gallery-narrative.ts';
import { renderChartWidget } from './charts.ts';

export type RenderOptions = {
  format?: 'html' | 'iframe';
  iframeHeight?: number;
  inlineImages?: boolean;
  assetMap?: Record<string, string>;
  framesPathOverride?: string;
  storyId?: string;
  watermark?: boolean;
  canonicalUrl?: string;
  oEmbedUrl?: string;
  editorSelectedSectionId?: string;
  editorSelectedPart?: string;
};

function renderWidgetBody(
  instance: WidgetInstance,
  tokens: DesignTokens,
  sectionId: string,
  opts: RenderOptions,
  layout?: import('../types.ts').SectionLayout,
): { scope: string; css: string; html: string } {
  const resolved = resolveThemeCascade(tokens, instance);
  const scopeInput = instance.partStyles && Object.keys(instance.partStyles).length
    ? { type: instance.type, props: instance.props, theme: resolved, partStyles: instance.partStyles }
    : { type: instance.type, props: instance.props, theme: resolved };
  const scope = `sc-w-${deterministicHash(scopeInput, 8)}`;
  const ctx = {
    scope,
    widgetId: sectionId,
    accent: resolved.accentColor,
    bg: resolved.backgroundColor,
    text: resolved.textColor,
    inlineImages: opts.inlineImages,
    assetMap: opts.assetMap,
    framesPathOverride: opts.framesPathOverride,
    storyId: opts.storyId,
  };

  const frag: RenderedWidgetFragment | null =
    renderVideoOrPinnedWidget(instance.type, instance.props, ctx) ??
    renderGalleryOrNarrativeWidget(instance.type, instance.props, ctx) ??
    renderChartWidget(instance.type, instance.props, ctx);

  if (!frag) {
    throw new Error(`No renderer registered for widget type "${instance.type}"`);
  }

  const hStack = FONT_STACKS[resolved.headingFont] ?? FONT_STACKS['Space Grotesk'];
  const bStack = FONT_STACKS[resolved.bodyFont] ?? FONT_STACKS.Inter;
  const scopeVars = `
[data-sc-scope="${scope}"] {
  --sc-w-accent: ${resolved.accentColor};
  --sc-w-bg: ${resolved.backgroundColor};
  --sc-w-text: ${resolved.textColor};
  --sc-w-surface: ${resolved.surfaceColor};
  --sc-w-muted: ${resolved.mutedTextColor};
  --sc-w-border: ${resolved.borderColor};
  --sc-w-heading-font: ${hStack};
  --sc-w-body-font: ${bStack};
}`;

  const layoutStyles: string[] = [];
  if (layout?.heightPercent && layout.heightPercent > 0) {
    layoutStyles.push(`min-height:${layout.heightPercent}vh`);
  }
  if (layout?.paddingV !== undefined || layout?.paddingH !== undefined) {
    layoutStyles.push(`padding:${layout.paddingV ?? 48}px ${layout.paddingH ?? 24}px`);
  }
  if (layout?.backgroundMode === 'color' && layout.backgroundColor) {
    layoutStyles.push(`background:${escapeAttr(layout.backgroundColor)}`);
  } else if (layout?.backgroundMode === 'gradient' && layout.gradientFrom && layout.gradientTo) {
    layoutStyles.push(`background:linear-gradient(${layout.gradientAngle ?? 180}deg, ${escapeAttr(layout.gradientFrom)}, ${escapeAttr(layout.gradientTo)})`);
  } else if (layout?.backgroundMode === 'image' && layout.backgroundImageUrl) {
    layoutStyles.push(`background:url('${escapeAttr(layout.backgroundImageUrl)}') center/cover no-repeat`);
  }

  const toCssLength = (val: number | string): string => {
    if (typeof val === 'number') return `${val}px`;
    const trimmed = val.trim();
    return /^-?\d+(?:\.\d+)?$/.test(trimmed) ? `${trimmed}px` : trimmed;
  };

  const partCss = Object.entries(instance.partStyles ?? {})
    .map(([partKey, st]) => {
      const decls: string[] = [];
      if (st.color) decls.push(`color:${st.color} !important`);
      if (st.backgroundColor) decls.push(`background-color:${st.backgroundColor} !important`);
      if (st.fontFamily && st.fontFamily !== 'inherit') {
        decls.push(`font-family:${FONT_STACKS[st.fontFamily] ?? st.fontFamily} !important`);
      }
      if (st.fontSize !== undefined && st.fontSize !== '') decls.push(`font-size:${toCssLength(st.fontSize)} !important`);
      if (st.fontWeight) decls.push(`font-weight:${st.fontWeight} !important`);
      if (st.lineHeight) decls.push(`line-height:${st.lineHeight.trim()} !important`);
      if (st.letterSpacing) decls.push(`letter-spacing:${st.letterSpacing.trim()} !important`);
      if (st.fontStyle) decls.push(`font-style:${st.fontStyle} !important`);
      if (st.textAlign) decls.push(`text-align:${st.textAlign} !important`);
      if (st.textTransform) decls.push(`text-transform:${st.textTransform} !important`);
      if (st.textDecoration) decls.push(`text-decoration:${st.textDecoration} !important`);
      if (st.padding !== undefined) decls.push(`padding:${st.padding}px !important`);
      if (st.paddingTop) decls.push(`padding-top:${toCssLength(st.paddingTop)} !important`);
      if (st.paddingRight) decls.push(`padding-right:${toCssLength(st.paddingRight)} !important`);
      if (st.paddingBottom) decls.push(`padding-bottom:${toCssLength(st.paddingBottom)} !important`);
      if (st.paddingLeft) decls.push(`padding-left:${toCssLength(st.paddingLeft)} !important`);
      if (st.marginTop) decls.push(`margin-top:${toCssLength(st.marginTop)} !important`);
      if (st.marginRight) decls.push(`margin-right:${toCssLength(st.marginRight)} !important`);
      if (st.marginBottom) decls.push(`margin-bottom:${toCssLength(st.marginBottom)} !important`);
      if (st.marginLeft) decls.push(`margin-left:${toCssLength(st.marginLeft)} !important`);
      if (st.width) decls.push(`width:${toCssLength(st.width)} !important`);
      if (st.maxWidth) decls.push(`max-width:${toCssLength(st.maxWidth)} !important`);
      if (st.height) decls.push(`height:${toCssLength(st.height)} !important`);
      if (st.borderRadius !== undefined && st.borderRadius !== '') {
        decls.push(`border-radius:${toCssLength(st.borderRadius)} !important`);
      }
      if ((st.borderWidth !== undefined && st.borderWidth !== '') || st.borderColor) {
        const bw = st.borderWidth !== undefined && st.borderWidth !== '' ? toCssLength(st.borderWidth) : '1px';
        decls.push(`border:${bw} solid ${st.borderColor || resolved.borderColor} !important`);
      }
      if (!decls.length) return '';
      const safePart = partKey.replace(/["\\]/g, '');
      const selector = partKey === '__root__'
        ? `[data-sc-scope="${scope}"]`
        : `[data-sc-scope="${scope}"] [data-sc-part="${safePart}"]`;
      return `${selector} { ${decls.join('; ')}; }`;
    })
    .filter(Boolean)
    .join('\n');

  const wrappedHtml = `<section id="${escapeAttr(sectionId)}" class="sc-widget" data-sc-scope="${scope}" data-sc-widget="${escapeAttr(sectionId)}" data-sc-widget-type="${escapeAttr(instance.type)}"${layout?.scrollTransition ? ` data-sc-transition="${escapeAttr(layout.scrollTransition)}"` : ''}${layoutStyles.length ? ` style="${layoutStyles.join(';')}"` : ''}>
${frag.html}
</section>`;

  return {
    scope,
    css: `${scopeVars}\n${frag.css}${partCss ? `\n${partCss}` : ''}`,
    html: wrappedHtml,
  };
}

export function wrapIframeSrcdoc(htmlDoc: string, height = 720, title = 'Interactive Widget'): string {
  const safeHeight = Math.max(200, Math.min(4000, Math.round(height)));
  return `<iframe srcdoc="${escapeAttr(htmlDoc)}" title="${escapeAttr(title)}" style="width:100%;height:${safeHeight}px;border:0;border-radius:12px;display:block;" loading="lazy" allow="fullscreen"></iframe>`;
}

/**
 * Renders a single widget into a deterministic, self-contained HTML5 document
 * (or an `<iframe srcdoc="...">` wrapper when `opts.format === 'iframe'`).
 */
export function renderWidget(
  rawInstance: WidgetInstance,
  tokens: DesignTokens = DEFAULT_DESIGN_TOKENS,
  opts: RenderOptions = {},
): string {
  const check = validateWidgetInstance(rawInstance, { mergeDefaults: true });
  if (!check.ok) {
    throw new Error(`Invalid widget props: ${check.issues.map((i) => `${i.field}: ${i.message}`).join('; ')}`);
  }
  const instance = check.value;
  const resolved = resolveThemeCascade(tokens, instance);
  const { css, html } = renderWidgetBody(instance, tokens, 'widget-0', opts);
  const title = String(instance.props.heading ?? instance.props.productTitle ?? instance.type);

  const doc = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
${buildTypeRampCss(tokens)}
:root { --sc-accent: ${resolved.accentColor}; --sc-bg: ${resolved.backgroundColor}; --sc-text: ${resolved.textColor}; }
${SHARED_RUNTIME_CSS}
${css}
</style>
</head>
<body>
<a class="sc-skip-link" href="#widget-0">Skip to content</a>
<main id="main-content">
${html}
</main>
<script>${SHARED_RUNTIME_JS}</script>
</body>
</html>`;

  if (opts.format === 'iframe') {
    return wrapIframeSrcdoc(doc, opts.iframeHeight ?? 560, title);
  }
  return doc;
}

/**
 * Renders an entire multi-section story into a deterministic, self-contained HTML5 document.
 * Shares ONE CSS reset + type ramp + scroll-bus across all sections.
 */
export function renderStory(rawPage: Page, opts: RenderOptions = {}): string {
  const check = validatePage(rawPage, { mergeDefaults: true });
  if (!check.ok) {
    throw new Error(`Invalid page: ${check.issues.map((i) => `${i.field}: ${i.message}`).join('; ')}`);
  }
  const page = check.value;
  const visibleSections = page.sections.filter((s) => !s.hidden);
  const rendered = visibleSections.map((sec) =>
    renderWidgetBody(sec.widget, page.design, sec.id, opts, sec.layout),
  );

  const uniqueCss = Array.from(new Set(rendered.map((r) => r.css))).join('\n');
  const title = page.title;
  const desc = page.description || `${page.title} — interactive scroll story`;
  const resolved = resolveThemeCascade(page.design);
  const hdr = page.header;
  const ftr = page.footer;
  const showHeader = hdr?.show ?? Boolean(page.headerLogoUrl || page.ctaLabel);
  const showFooter = ftr?.show ?? Boolean(page.footerText || opts.watermark);

  const headerHtml = showHeader
    ? `<header style="padding:0.9rem 1.5rem;display:flex;justify-content:space-between;align-items:center;gap:1rem;${hdr?.sticky ? 'position:sticky;top:0;z-index:850;' : ''}${hdr?.style === 'glass' ? 'backdrop-filter:blur(14px);background:rgba(12,12,18,0.68);' : `background:${hdr?.transparent ? 'transparent' : (hdr?.backgroundColor || resolved.backgroundColor)};`}color:${hdr?.textColor || resolved.textColor};border-bottom:1px solid ${resolved.borderColor}">
        <div style="display:flex;align-items:center;gap:0.75rem;font-weight:700">
          ${page.headerLogoUrl && hdr?.logoType !== 'none' ? `<img src="${escapeAttr(page.headerLogoUrl)}" alt="${escapeAttr(title)}" style="height:28px;width:auto" />` : hdr?.logoType !== 'none' ? `<span>${escapeHtml(hdr?.logoText || title)}</span>` : ''}
        </div>
        <nav style="display:flex;align-items:center;gap:1rem;font-size:0.86rem">
          ${(hdr?.links || []).map((l) => `<a href="${escapeAttr(l.href)}" style="color:inherit;text-decoration:none">${escapeHtml(l.label)}</a>`).join('')}
          ${page.ctaLabel ? `<a class="sc-btn" href="${escapeAttr(page.ctaUrl || '#')}">${escapeHtml(page.ctaLabel)}</a>` : ''}
        </nav>
      </header>`
    : `<div style="position:fixed;top:10px;right:12px;z-index:900">
        <button type="button" onclick="document.body.classList.toggle('sc-static-mode')" style="background:${resolved.surfaceColor};border:1px solid ${resolved.borderColor};color:inherit;padding:0.35rem 0.75rem;border-radius:999px;cursor:pointer;font-size:0.78rem">Static view</button>
      </div>`;

  const footerText = ftr?.text ?? page.footerText ?? '';
  const showWatermark = opts.watermark && !page.settings?.removeWatermark;
  const footerHtml = showFooter || showWatermark
    ? `<footer style="padding:2rem 1.5rem;background:${ftr?.backgroundColor || 'transparent'};color:${ftr?.textColor || resolved.mutedTextColor};border-top:1px solid ${resolved.borderColor};display:flex;justify-content:space-between;flex-wrap:wrap;gap:1rem;font-size:0.88rem">
        <span>${escapeHtml(footerText)}</span>
        <div style="display:flex;gap:1rem;flex-wrap:wrap">
          ${(ftr?.links || []).map((l) => `<a href="${escapeAttr(l.href)}" style="color:inherit">${escapeHtml(l.label)}</a>`).join('')}
          ${showWatermark ? `<span>Made with ScrollCraft (Free Plan)</span>` : ''}
        </div>
      </footer>`
    : '';

  const gdpr = page.settings?.gdprConsent;
  const gdprHtml = gdpr?.enabled
    ? `<div id="sc-gdpr-bar" style="position:fixed;bottom:16px;${gdpr.position === 'bottom_left' ? 'left:16px;max-width:360px;' : gdpr.position === 'bottom_right' ? 'right:16px;max-width:360px;' : 'left:16px;right:16px;'}z-index:950;background:rgba(17,17,17,0.96);color:#fff;border:1px solid rgba(255,255,255,0.2);border-radius:12px;padding:0.9rem 1.1rem;display:flex;justify-content:space-between;align-items:center;gap:1rem;font-size:0.84rem">
        <span>${escapeHtml(gdpr.message)}</span>
        <div style="display:flex;gap:0.45rem;flex-shrink:0">
          ${gdpr.declineLabel ? `<button type="button" onclick="document.getElementById('sc-gdpr-bar').remove()" style="background:transparent;color:#ccc;border:1px solid rgba(255,255,255,0.25);padding:0.35rem 0.7rem;border-radius:8px;cursor:pointer">${escapeHtml(gdpr.declineLabel)}</button>` : ''}
          <button type="button" onclick="document.getElementById('sc-gdpr-bar').remove()" class="sc-btn">${escapeHtml(gdpr.acceptLabel || 'Accept')}</button>
        </div>
      </div>`
    : '';

  const canonical = page.settings?.canonicalUrl || opts.canonicalUrl;

  const hasSelection = Boolean(opts.editorSelectedSectionId);
  const selectedPart = opts.editorSelectedPart || '';
  const selectedIdJson = JSON.stringify(opts.editorSelectedSectionId || '').replace(/</g, '\\u003c');
  const selectedPartJson = JSON.stringify(selectedPart).replace(/</g, '\\u003c');
  const editorOverlayHtml = opts.editorSelectedSectionId !== undefined
    ? `<style>
        [data-sc-widget] { position: relative; cursor: pointer; transition: outline-color 120ms ease; user-select: none; }
        [data-sc-widget] img, [data-sc-widget] a { -webkit-user-drag: none; }
        [data-sc-widget]:hover { outline: 2px dashed rgba(59, 130, 246, 0.72); outline-offset: -2px; }
        ${hasSelection ? `[data-sc-widget="${escapeAttr(opts.editorSelectedSectionId!)}"] [data-sc-part]:hover,` : ''}
        [data-sc-standalone-image="true"] [data-sc-part]:hover,
        [data-sc-widget-type="stacking-cards"] [data-sc-part]:hover,
        [data-sc-widget-type="stacking-images"] [data-sc-part]:hover,
        [data-sc-widget-type="carousel"] [data-sc-part]:hover,
        [data-sc-widget-type="slideshow"] [data-sc-part]:hover,
        [data-sc-widget-type="bento-grid"] [data-sc-part]:hover,
        [data-sc-widget-type="expanding-strip"] [data-sc-part]:hover,
        [data-sc-widget-type="split-scroll"] [data-sc-part]:hover { outline: 1.5px dashed rgba(96, 165, 250, 0.85); outline-offset: 2px; border-radius: 4px; }
        ${
          hasSelection && !selectedPart
            ? `[data-sc-widget="${escapeAttr(opts.editorSelectedSectionId!)}"] { outline: 2px solid #3b82f6 !important; outline-offset: -2px; }`
            : ''
        }
        ${
          hasSelection && selectedPart
            ? `[data-sc-widget="${escapeAttr(opts.editorSelectedSectionId!)}"] { outline: 1.5px dashed rgba(59, 130, 246, 0.55) !important; outline-offset: -2px; }
               [data-sc-widget="${escapeAttr(opts.editorSelectedSectionId!)}"] [data-sc-part="${escapeAttr(selectedPart)}"] { outline: 2px solid #3b82f6 !important; outline-offset: 2px; border-radius: 4px; }`
            : ''
        }
        .sc-subpart-active { outline: 2px solid #3b82f6 !important; outline-offset: 2px; border-radius: 4px; }
        [contenteditable="true"] { user-select: text !important; -webkit-user-select: text !important; outline: 2px solid #60a5fa !important; cursor: text !important; }
        #sc-drop-line {
          position: fixed;
          left: 12px;
          right: 12px;
          height: 3px;
          background: #3b82f6;
          border-radius: 99px;
          pointer-events: none;
          z-index: 99998;
          display: none;
          box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.28);
        }
        #sc-drop-line.is-subpart {
          border-top: 2px dashed #60a5fa;
          background: transparent;
          height: 0;
          box-shadow: none;
        }
        #sc-drop-line::before, #sc-drop-line::after {
          content: "";
          position: absolute;
          top: -3px;
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: #3b82f6;
        }
        #sc-drop-line::before { left: -2px; }
        #sc-drop-line::after { right: -2px; }
        #sc-parent-widget-tag {
          position: fixed;
          z-index: 99999;
          display: none;
          align-items: center;
          gap: 4px;
          padding: 3px 8px;
          border-radius: 8px;
          background: #3b82f6;
          border: 1px solid #93c5fd;
          color: #ffffff;
          font: 600 11px/1.2 Inter, system-ui, -apple-system, sans-serif;
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
          cursor: pointer;
          pointer-events: auto;
        }
        #sc-parent-widget-tag:hover { background: #2563eb; }
        #sc-el-toolbar {
          position: fixed;
          z-index: 99999;
          display: none;
          align-items: center;
          gap: 4px;
          padding: 4px 7px;
          border-radius: 9px;
          background: rgba(9, 13, 24, 0.94);
          border: 1px solid #3b82f6;
          color: #f8fafc;
          font: 600 11px/1.2 Inter, system-ui, -apple-system, sans-serif;
          box-shadow: 0 10px 26px rgba(0, 0, 0, 0.5);
          backdrop-filter: blur(8px);
          pointer-events: auto;
        }
        #sc-el-toolbar button {
          background: rgba(255, 255, 255, 0.08);
          color: #f8fafc;
          border: 1px solid rgba(255, 255, 255, 0.14);
          border-radius: 6px;
          padding: 3px 6px;
          font: inherit;
          cursor: pointer;
        }
        #sc-el-toolbar button:hover { background: rgba(59, 130, 246, 0.28); border-color: #60a5fa; }
        #sc-el-toolbar button[data-act="delete"]:hover { background: rgba(239, 68, 68, 0.28); border-color: #ef4444; }
      </style>
      <div id="sc-drop-line" aria-hidden="true"></div>
      <button type="button" id="sc-parent-widget-tag" title="Select whole widget (Esc)">Select widget</button>
      <div id="sc-el-toolbar" role="toolbar" aria-label="Selected element toolbar">
        <span id="sc-el-label" style="padding:0 4px;color:#93c5fd;max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Section</span>
        <span style="opacity:0.45;cursor:grab" title="Drag element up or down">&#8942;&#8942;</span>
        <button type="button" data-act="up" title="Move up">&#8593;</button>
        <button type="button" data-act="down" title="Move down">&#8595;</button>
        <button type="button" data-act="delete" title="Delete">Delete</button>
        <button type="button" data-act="clear" title="Clear selection (Esc)">Clear</button>
      </div>
      <script>
        (function() {
          var selId = ${selectedIdJson};
          var selPart = ${selectedPartJson};
          var COLLECTION_WIDGETS = {
            'stacking-cards': 1,
            'stacking-images': 1,
            'carousel': 1,
            'slideshow': 1,
            'bento-grid': 1,
            'expanding-strip': 1,
            'split-scroll': 1
          };
          var ITEM_PART_RE = /^([a-zA-Z0-9_]+)\\[(\\d+)\\]$/;
          var toolbar = document.getElementById('sc-el-toolbar');
          var parentTag = document.getElementById('sc-parent-widget-tag');
          var labelEl = document.getElementById('sc-el-label');
          var dropLine = document.getElementById('sc-drop-line');
          var dragSrcId = '';
          var dragSrcPart = '';
          var dropTarget = null;
          var dropPartTarget = null;

          function rgbToHex(val) {
            if (!val || val === 'transparent' || val === 'rgba(0, 0, 0, 0)') return 'transparent';
            var m = val.match(/^rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)/i);
            if (!m) return val;
            var toHex = function(n) { return ('0' + Math.max(0, Math.min(255, Number(n))).toString(16)).slice(-2); };
            return '#' + toHex(m[1]) + toHex(m[2]) + toHex(m[3]);
          }

          function readComputed(el) {
            if (!el || !window.getComputedStyle) return null;
            var cs = window.getComputedStyle(el);
            var decLine = cs.textDecorationLine || 'none';
            if (decLine !== 'none') decLine = decLine.split(' ')[0];
            return {
              color: rgbToHex(cs.color),
              backgroundColor: rgbToHex(cs.backgroundColor),
              fontFamily: cs.fontFamily || '',
              fontSize: cs.fontSize || '',
              fontWeight: String(cs.fontWeight || '400'),
              lineHeight: cs.lineHeight || 'normal',
              letterSpacing: cs.letterSpacing || 'normal',
              fontStyle: cs.fontStyle || 'normal',
              textAlign: cs.textAlign || 'left',
              textTransform: cs.textTransform || 'none',
              textDecoration: decLine || 'none',
              paddingTop: cs.paddingTop || '0px',
              paddingRight: cs.paddingRight || '0px',
              paddingBottom: cs.paddingBottom || '0px',
              paddingLeft: cs.paddingLeft || '0px',
              marginTop: cs.marginTop || '0px',
              marginRight: cs.marginRight || '0px',
              marginBottom: cs.marginBottom || '0px',
              marginLeft: cs.marginLeft || '0px',
              width: cs.width || 'auto',
              maxWidth: cs.maxWidth || 'none',
              height: cs.height || 'auto',
              borderWidth: cs.borderTopWidth || '0px',
              borderRadius: cs.borderTopLeftRadius || '0px',
              borderColor: rgbToHex(cs.borderTopColor)
            };
          }

          function emitComputed() {
            if (!selId) return;
            var sec = findSectionById(selId);
            if (!sec) return;
            var target = (selPart && findPartEl(sec, selPart)) || sec;
            var computed = readComputed(target);
            if (computed) {
              window.parent.postMessage({
                type: 'sc:computed-styles',
                sectionId: selId,
                partPath: selPart || '',
                styles: computed
              }, '*');
            }
          }

          function findSectionById(id) {
            if (!id) return null;
            var list = document.querySelectorAll('[data-sc-widget]');
            for (var i = 0; i < list.length; i++) {
              if (list[i].getAttribute('data-sc-widget') === id) return list[i];
            }
            return null;
          }

          function findPartEl(sec, partPath) {
            if (!sec || !partPath) return null;
            var list = sec.querySelectorAll('[data-sc-part]');
            for (var i = 0; i < list.length; i++) {
              if (list[i].getAttribute('data-sc-part') === partPath) return list[i];
            }
            return null;
          }

          function isItemArrayPart(partPath) {
            return Boolean(partPath && ITEM_PART_RE.test(partPath));
          }

          function clearSubPartHighlight() {
            selPart = '';
            var prev = document.querySelectorAll('.sc-subpart-active');
            for (var i = 0; i < prev.length; i++) prev[i].classList.remove('sc-subpart-active');
          }

          function positionToolbar() {
            if (!toolbar) return;
            if (!selId) {
              toolbar.style.display = 'none';
              if (parentTag) parentTag.style.display = 'none';
              return;
            }
            var sec = findSectionById(selId);
            if (!sec) {
              toolbar.style.display = 'none';
              if (parentTag) parentTag.style.display = 'none';
              return;
            }
            var secRect = sec.getBoundingClientRect();
            var targetEl = selPart ? findPartEl(sec, selPart) : null;
            var anchorRect = targetEl ? targetEl.getBoundingClientRect() : secRect;
            if (anchorRect.bottom < 0 || anchorRect.top > window.innerHeight) {
              toolbar.style.display = 'none';
            } else {
              var typeLabel = (sec.getAttribute('data-sc-widget-type') || 'Section').replace(/-/g, ' ');
              var partDisplay = selPart ? (targetEl && targetEl.getAttribute('data-sc-part-label')) || selPart : '';
              if (labelEl) labelEl.textContent = partDisplay ? partDisplay : typeLabel;
              toolbar.style.display = 'flex';
              var top = Math.max(8, Math.min(window.innerHeight - 38, anchorRect.top + 8));
              toolbar.style.top = top + 'px';
              toolbar.style.right = '12px';
            }
            if (parentTag) {
              if (selPart && secRect.bottom >= 0 && secRect.top <= window.innerHeight) {
                parentTag.textContent = 'Select ' + (sec.getAttribute('data-sc-widget-type') || 'widget').replace(/-/g, ' ');
                parentTag.style.display = 'inline-flex';
                parentTag.style.top = Math.max(8, secRect.top + 8) + 'px';
                parentTag.style.left = Math.max(8, secRect.left + 8) + 'px';
              } else {
                parentTag.style.display = 'none';
              }
            }
          }

          var allSecs = document.querySelectorAll('[data-sc-widget]');
          for (var i = 0; i < allSecs.length; i++) {
            allSecs[i].setAttribute('draggable', 'true');
            var childLinksAndImgs = allSecs[i].querySelectorAll('img, a');
            for (var j = 0; j < childLinksAndImgs.length; j++) {
              childLinksAndImgs[j].setAttribute('draggable', 'false');
            }
            var itemParts = allSecs[i].querySelectorAll('[data-sc-part]');
            for (var k = 0; k < itemParts.length; k++) {
              if (isItemArrayPart(itemParts[k].getAttribute('data-sc-part') || '')) {
                itemParts[k].setAttribute('draggable', 'true');
              }
            }
          }

          document.addEventListener('dragstart', function(ev) {
            var partEl = ev.target && ev.target.closest ? ev.target.closest('[data-sc-part]') : null;
            var sec = ev.target && ev.target.closest ? ev.target.closest('[data-sc-widget]') : null;
            if (!sec) return;
            var partPath = partEl ? (partEl.getAttribute('data-sc-part') || '') : '';
            var itemAncestor = partEl;
            while (itemAncestor && !isItemArrayPart(itemAncestor.getAttribute('data-sc-part') || '')) {
              itemAncestor = itemAncestor.parentElement ? itemAncestor.parentElement.closest('[data-sc-part]') : null;
            }
            if (itemAncestor && sec.getAttribute('data-sc-widget') === selId && selPart) {
              dragSrcId = selId;
              dragSrcPart = itemAncestor.getAttribute('data-sc-part') || '';
              if (ev.dataTransfer) {
                ev.dataTransfer.effectAllowed = 'move';
                ev.dataTransfer.setData('text/plain', dragSrcPart);
              }
              return;
            }
            dragSrcPart = '';
            dragSrcId = sec.getAttribute('data-sc-widget') || '';
            if (ev.dataTransfer) {
              ev.dataTransfer.effectAllowed = 'move';
              ev.dataTransfer.setData('text/plain', dragSrcId);
            }
          });

          document.addEventListener('dragover', function(ev) {
            if (!dragSrcId) return;
            ev.preventDefault();
            if (dragSrcPart) {
              var sec = findSectionById(dragSrcId);
              var rawHoverPart = ev.target && ev.target.closest ? ev.target.closest('[data-sc-part]') : null;
              while (rawHoverPart && !isItemArrayPart(rawHoverPart.getAttribute('data-sc-part') || '')) {
                rawHoverPart = rawHoverPart.parentElement ? rawHoverPart.parentElement.closest('[data-sc-part]') : null;
              }
              if (!sec || !rawHoverPart || !sec.contains(rawHoverPart)) return;
              var tPart = rawHoverPart.getAttribute('data-sc-part') || '';
              var srcArrayMatch = dragSrcPart.match(ITEM_PART_RE);
              var tgtArrayMatch = tPart.match(ITEM_PART_RE);
              if (!srcArrayMatch || !tgtArrayMatch || srcArrayMatch[1] !== tgtArrayMatch[1]) return;
              var pRect = rawHoverPart.getBoundingClientRect();
              var pBefore = ev.clientY < pRect.top + pRect.height / 2;
              dropPartTarget = { part: tPart, position: pBefore ? 'before' : 'after' };
              if (dropLine) {
                dropLine.className = 'is-subpart';
                dropLine.style.top = Math.max(4, Math.min(window.innerHeight - 6, pBefore ? pRect.top : pRect.bottom)) + 'px';
                dropLine.style.display = 'block';
              }
              return;
            }
            var secEl = ev.target && ev.target.closest ? ev.target.closest('[data-sc-widget]') : null;
            if (!secEl) return;
            var targetId = secEl.getAttribute('data-sc-widget') || '';
            var rect = secEl.getBoundingClientRect();
            var before = ev.clientY < rect.top + rect.height / 2;
            dropTarget = { id: targetId, position: before ? 'before' : 'after' };
            if (dropLine) {
              dropLine.className = '';
              var y = (before ? rect.top : rect.bottom) - 1.5;
              dropLine.style.top = Math.max(4, Math.min(window.innerHeight - 6, y)) + 'px';
              dropLine.style.display = 'block';
            }
          });

          document.addEventListener('dragend', function() {
            dragSrcId = '';
            dragSrcPart = '';
            dropTarget = null;
            dropPartTarget = null;
            if (dropLine) {
              dropLine.className = '';
              dropLine.style.display = 'none';
            }
          });

          document.addEventListener('drop', function(ev) {
            if (!dragSrcId) return;
            ev.preventDefault();
            if (dropLine) {
              dropLine.className = '';
              dropLine.style.display = 'none';
            }
            if (dragSrcPart && dropPartTarget && dragSrcPart !== dropPartTarget.part) {
              window.parent.postMessage({
                type: 'sc:reorder-part',
                sectionId: dragSrcId,
                fromPart: dragSrcPart,
                targetPart: dropPartTarget.part,
                position: dropPartTarget.position
              }, '*');
            } else if (!dragSrcPart && dropTarget && dragSrcId !== dropTarget.id) {
              window.parent.postMessage({
                type: 'sc:reorder-section',
                fromSectionId: dragSrcId,
                targetSectionId: dropTarget.id,
                position: dropTarget.position
              }, '*');
            }
            dragSrcId = '';
            dragSrcPart = '';
            dropTarget = null;
            dropPartTarget = null;
          });

          document.addEventListener('dblclick', function(ev) {
            var partEl = ev.target && ev.target.closest ? ev.target.closest('[data-sc-part]') : null;
            var sec = ev.target && ev.target.closest ? ev.target.closest('[data-sc-widget]') : null;
            if (!sec || !partEl) return;
            var partPath = partEl.getAttribute('data-sc-part') || '';
            if (partEl.getAttribute('data-sc-editable') !== 'text') return;
            ev.preventDefault();
            ev.stopPropagation();
            var secId = sec.getAttribute('data-sc-widget') || '';
            partEl.setAttribute('contenteditable', 'true');
            partEl.focus();
            var onFinish = function() {
              partEl.removeAttribute('contenteditable');
              partEl.removeEventListener('blur', onFinish);
              window.parent.postMessage({
                type: 'sc:edit-part-text',
                sectionId: secId,
                partPath: partPath,
                text: partEl.innerText
              }, '*');
            };
            partEl.addEventListener('blur', onFinish);
          }, true);

          document.addEventListener('click', function(ev) {
            if (ev.target && ev.target.getAttribute && ev.target.getAttribute('contenteditable') === 'true') return;
            if (ev.target && ev.target.closest && ev.target.closest('[contenteditable="true"]')) return;
            var pTag = ev.target && ev.target.closest ? ev.target.closest('#sc-parent-widget-tag') : null;
            if (pTag) {
              ev.preventDefault();
              ev.stopPropagation();
              clearSubPartHighlight();
              positionToolbar();
              emitComputed();
              window.parent.postMessage({ type: 'sc:select-parent-widget', sectionId: selId }, '*');
              return;
            }
            var tbBtn = ev.target && ev.target.closest ? ev.target.closest('#sc-el-toolbar button[data-act]') : null;
            if (tbBtn) {
              ev.preventDefault();
              ev.stopPropagation();
              var act = tbBtn.getAttribute('data-act');
              if (act === 'up' && selId) {
                if (selPart && isItemArrayPart(selPart)) {
                  window.parent.postMessage({ type: 'sc:move-part', sectionId: selId, partPath: selPart, direction: -1 }, '*');
                } else {
                  window.parent.postMessage({ type: 'sc:move-section', sectionId: selId, direction: -1 }, '*');
                }
              } else if (act === 'down' && selId) {
                if (selPart && isItemArrayPart(selPart)) {
                  window.parent.postMessage({ type: 'sc:move-part', sectionId: selId, partPath: selPart, direction: 1 }, '*');
                } else {
                  window.parent.postMessage({ type: 'sc:move-section', sectionId: selId, direction: 1 }, '*');
                }
              } else if (act === 'delete' && selId) {
                if (selPart && isItemArrayPart(selPart)) {
                  window.parent.postMessage({ type: 'sc:request-delete-part', sectionId: selId, partPath: selPart }, '*');
                } else {
                  window.parent.postMessage({ type: 'sc:request-delete-section', sectionId: selId }, '*');
                }
              } else if (act === 'clear') {
                window.parent.postMessage({ type: 'sc:clear-selection' }, '*');
              }
              return;
            }
            if (ev.target && ev.target.closest && ev.target.closest('#sc-el-toolbar')) return;
            var a = ev.target && ev.target.closest ? ev.target.closest('a') : null;
            if (a) ev.preventDefault();
            var sec = ev.target && ev.target.closest ? ev.target.closest('[data-sc-widget]') : null;
            if (!sec) {
              clearSubPartHighlight();
              selId = '';
              positionToolbar();
              window.parent.postMessage({ type: 'sc:clear-selection' }, '*');
              return;
            }
            var secId = sec.getAttribute('data-sc-widget') || '';
            var widgetType = sec.getAttribute('data-sc-widget-type') || '';
            var directPartEl = ev.target.closest ? ev.target.closest('[data-sc-part]') : null;
            if (directPartEl && !sec.contains(directPartEl)) directPartEl = null;

            var nextPartPath = '';
            var nextPartLabel = '';
            var isStandaloneImg = Boolean(sec.querySelector && sec.querySelector('[data-sc-standalone-image="true"]'));
            if (secId === selId || COLLECTION_WIDGETS[widgetType] || isStandaloneImg) {
              if (directPartEl) {
                nextPartPath = directPartEl.getAttribute('data-sc-part') || '';
                nextPartLabel = directPartEl.getAttribute('data-sc-part-label') || nextPartPath;
              } else if (secId === selId) {
                var fallback = ev.target.closest('h1, h2, h3, h4, p, blockquote, img, figure, a, button, li, figcaption');
                if (fallback && fallback !== sec) {
                  var tag = fallback.tagName.toLowerCase();
                  nextPartPath = tag === 'h1' || tag === 'h2' ? 'heading' : tag === 'img' ? 'imageUrl' : tag === 'p' ? 'subheading' : '';
                  nextPartLabel = nextPartPath || (tag === 'p' ? 'Text' : 'Inner piece');
                }
              }
            }
            clearSubPartHighlight();
            if (nextPartPath) {
              selPart = nextPartPath;
              var chosenEl = findPartEl(sec, nextPartPath) || directPartEl;
              if (chosenEl) chosenEl.classList.add('sc-subpart-active');
            }
            selId = secId;
            positionToolbar();
            emitComputed();
            window.parent.postMessage({
              type: 'sc:select-section',
              sectionId: secId,
              partPath: nextPartPath || null,
              subPartLabel: nextPartLabel || null
            }, '*');
          }, true);

          window.addEventListener('message', function(ev) {
            if (!ev.data || typeof ev.data !== 'object') return;
            if (ev.data.type === 'sc:clear-subpart') {
              var nextPart = typeof ev.data.partPath === 'string' ? ev.data.partPath : '';
              clearSubPartHighlight();
              if (nextPart) {
                selPart = nextPart;
                var sec = findSectionById(selId);
                var pEl = findPartEl(sec, nextPart);
                if (pEl) pEl.classList.add('sc-subpart-active');
              }
              positionToolbar();
              emitComputed();
            } else if (ev.data.type === 'sc:set-selection') {
              clearSubPartHighlight();
              selId = ev.data.sectionId || '';
              selPart = typeof ev.data.partPath === 'string' ? ev.data.partPath : '';
              if (selPart && selId) {
                var sec2 = findSectionById(selId);
                var pEl2 = findPartEl(sec2, selPart);
                if (pEl2) pEl2.classList.add('sc-subpart-active');
              }
              positionToolbar();
              emitComputed();
            }
          });

          window.addEventListener('scroll', function() { positionToolbar(); }, { passive: true });
          window.addEventListener('resize', function() { positionToolbar(); });
          positionToolbar();
          emitComputed();
        })();
      </script>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeAttr(desc)}" />
<meta property="og:title" content="${escapeAttr(title)}" />
<meta property="og:description" content="${escapeAttr(desc)}" />
<meta property="og:type" content="article" />
${page.settings?.ogImageUrl ? `<meta property="og:image" content="${escapeAttr(page.settings.ogImageUrl)}" />` : ''}
${page.settings?.allowIndexing === false ? `<meta name="robots" content="noindex, nofollow" />` : ''}
<meta name="twitter:card" content="summary_large_image" />
${canonical ? `<link rel="canonical" href="${escapeAttr(canonical)}" />` : ''}
${opts.oEmbedUrl ? `<link rel="alternate" type="application/json+oembed" href="${escapeAttr(opts.oEmbedUrl)}" title="${escapeAttr(title)}" />` : ''}
<style>
${buildTypeRampCss(page.design)}
:root { --sc-accent: ${resolved.accentColor}; --sc-bg: ${resolved.backgroundColor}; --sc-text: ${resolved.textColor}; }
${SHARED_RUNTIME_CSS}
${uniqueCss}
</style>
</head>
<body>
<a class="sc-skip-link" href="#story-main">Skip to content</a>
${headerHtml}
<main id="story-main">
${rendered.map((r) => r.html).join('\n')}
</main>
${footerHtml}
${gdprHtml}
<noscript><div style="padding:1rem;border-top:1px solid ${resolved.borderColor}">JavaScript is disabled; reading in static accessible mode.</div></noscript>
<script>${SHARED_RUNTIME_JS}</script>
${editorOverlayHtml}
</body>
</html>`;
}

export function measureRuntimeBudget(): {
  sharedJsRawBytes: number;
  sharedJsGzipBytes: number;
  sharedCssGzipBytes: number;
} {
  return {
    sharedJsRawBytes: Buffer.byteLength(SHARED_RUNTIME_JS, 'utf8'),
    sharedJsGzipBytes: gzipSync(Buffer.from(SHARED_RUNTIME_JS, 'utf8')).byteLength,
    sharedCssGzipBytes: gzipSync(Buffer.from(SHARED_RUNTIME_CSS, 'utf8')).byteLength,
  };
}
