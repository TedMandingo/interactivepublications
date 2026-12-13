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
};

function renderWidgetBody(
  instance: WidgetInstance,
  tokens: DesignTokens,
  sectionId: string,
  opts: RenderOptions,
  layout?: import('../types.ts').SectionLayout,
): { scope: string; css: string; html: string } {
  const resolved = resolveThemeCascade(tokens, instance);
  const scope = `sc-w-${deterministicHash({ type: instance.type, props: instance.props, theme: resolved }, 8)}`;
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

  const wrappedHtml = `<section id="${escapeAttr(sectionId)}" class="sc-widget" data-sc-scope="${scope}" data-sc-widget="${escapeAttr(sectionId)}" data-sc-widget-type="${escapeAttr(instance.type)}"${layout?.scrollTransition ? ` data-sc-transition="${escapeAttr(layout.scrollTransition)}"` : ''}${layoutStyles.length ? ` style="${layoutStyles.join(';')}"` : ''}>
${frag.html}
</section>`;

  return {
    scope,
    css: `${scopeVars}\n${frag.css}`,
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
  const selectedIdJson = JSON.stringify(opts.editorSelectedSectionId || '').replace(/</g, '\\u003c');
  const editorOverlayHtml = opts.editorSelectedSectionId !== undefined
    ? `<style>
        [data-sc-widget] { position: relative; cursor: pointer; transition: outline-color 120ms ease; user-select: none; }
        [data-sc-widget] img, [data-sc-widget] a { -webkit-user-drag: none; }
        [data-sc-widget]:hover { outline: 2px dashed rgba(59, 130, 246, 0.72); outline-offset: -2px; }
        ${hasSelection ? `[data-sc-widget="${escapeAttr(opts.editorSelectedSectionId!)}"] { outline: 2px solid #3b82f6 !important; outline-offset: -2px; }` : ''}
        .sc-subpart-active { outline: 2px dashed #60a5fa !important; outline-offset: 2px; border-radius: 4px; }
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
      <div id="sc-el-toolbar" role="toolbar" aria-label="Selected element toolbar">
        <span id="sc-el-label" style="padding:0 4px;color:#93c5fd;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Section</span>
        <span style="opacity:0.45;cursor:grab" title="Drag element up or down">&#8942;&#8942;</span>
        <button type="button" data-act="up" title="Move element up">&#8593;</button>
        <button type="button" data-act="down" title="Move element down">&#8595;</button>
        <button type="button" data-act="delete" title="Delete element">Delete</button>
        <button type="button" data-act="clear" title="Clear selection (Esc)">Clear</button>
      </div>
      <script>
        (function() {
          var selId = ${selectedIdJson};
          var activeSubLabel = '';
          var toolbar = document.getElementById('sc-el-toolbar');
          var labelEl = document.getElementById('sc-el-label');
          var dropLine = document.getElementById('sc-drop-line');
          var dragSrcId = '';
          var dropTarget = null;

          function findSectionById(id) {
            if (!id) return null;
            var list = document.querySelectorAll('[data-sc-widget]');
            for (var i = 0; i < list.length; i++) {
              if (list[i].getAttribute('data-sc-widget') === id) return list[i];
            }
            return null;
          }

          function clearSubPartHighlight() {
            activeSubLabel = '';
            var prev = document.querySelectorAll('.sc-subpart-active');
            for (var i = 0; i < prev.length; i++) prev[i].classList.remove('sc-subpart-active');
          }

          function positionToolbar(subLabelOverride) {
            if (typeof subLabelOverride === 'string') activeSubLabel = subLabelOverride;
            if (!toolbar) return;
            if (!selId) { toolbar.style.display = 'none'; return; }
            var sec = findSectionById(selId);
            if (!sec) { toolbar.style.display = 'none'; return; }
            var rect = sec.getBoundingClientRect();
            if (rect.bottom < 0 || rect.top > window.innerHeight) { toolbar.style.display = 'none'; return; }
            var typeLabel = (sec.getAttribute('data-sc-widget-type') || 'Section').replace(/-/g, ' ');
            if (labelEl) labelEl.textContent = activeSubLabel ? typeLabel + ' › ' + activeSubLabel : typeLabel;
            toolbar.style.display = 'flex';
            var top = Math.max(8, Math.min(window.innerHeight - 38, rect.top + 8));
            toolbar.style.top = top + 'px';
            toolbar.style.right = '12px';
          }

          var allSecs = document.querySelectorAll('[data-sc-widget]');
          for (var i = 0; i < allSecs.length; i++) {
            allSecs[i].setAttribute('draggable', 'true');
            var childLinksAndImgs = allSecs[i].querySelectorAll('img, a');
            for (var j = 0; j < childLinksAndImgs.length; j++) {
              childLinksAndImgs[j].setAttribute('draggable', 'false');
            }
          }

          document.addEventListener('dragstart', function(ev) {
            var sec = ev.target && ev.target.closest ? ev.target.closest('[data-sc-widget]') : null;
            if (!sec) return;
            dragSrcId = sec.getAttribute('data-sc-widget') || '';
            if (ev.dataTransfer) {
              ev.dataTransfer.effectAllowed = 'move';
              ev.dataTransfer.setData('text/plain', dragSrcId);
            }
          });

          document.addEventListener('dragover', function(ev) {
            if (!dragSrcId) return;
            ev.preventDefault();
            var sec = ev.target && ev.target.closest ? ev.target.closest('[data-sc-widget]') : null;
            if (!sec) return;
            var targetId = sec.getAttribute('data-sc-widget') || '';
            var rect = sec.getBoundingClientRect();
            var before = ev.clientY < rect.top + rect.height / 2;
            dropTarget = { id: targetId, position: before ? 'before' : 'after' };
            if (dropLine) {
              var y = (before ? rect.top : rect.bottom) - 1.5;
              dropLine.style.top = Math.max(4, Math.min(window.innerHeight - 6, y)) + 'px';
              dropLine.style.display = 'block';
            }
          });

          document.addEventListener('dragend', function() {
            dragSrcId = '';
            dropTarget = null;
            if (dropLine) dropLine.style.display = 'none';
          });

          document.addEventListener('drop', function(ev) {
            if (!dragSrcId) return;
            ev.preventDefault();
            if (dropLine) dropLine.style.display = 'none';
            if (dropTarget && dragSrcId !== dropTarget.id) {
              window.parent.postMessage({
                type: 'sc:reorder-section',
                fromSectionId: dragSrcId,
                targetSectionId: dropTarget.id,
                position: dropTarget.position
              }, '*');
            }
            dragSrcId = '';
            dropTarget = null;
          });

          document.addEventListener('click', function(ev) {
            var tbBtn = ev.target && ev.target.closest ? ev.target.closest('#sc-el-toolbar button[data-act]') : null;
            if (tbBtn) {
              ev.preventDefault();
              ev.stopPropagation();
              var act = tbBtn.getAttribute('data-act');
              if (act === 'up' && selId) window.parent.postMessage({ type: 'sc:move-section', sectionId: selId, direction: -1 }, '*');
              else if (act === 'down' && selId) window.parent.postMessage({ type: 'sc:move-section', sectionId: selId, direction: 1 }, '*');
              else if (act === 'delete' && selId) window.parent.postMessage({ type: 'sc:request-delete-section', sectionId: selId }, '*');
              else if (act === 'clear') window.parent.postMessage({ type: 'sc:clear-selection' }, '*');
              return;
            }
            if (ev.target && ev.target.closest && ev.target.closest('#sc-el-toolbar')) return;
            var sec = ev.target && ev.target.closest ? ev.target.closest('[data-sc-widget]') : null;
            if (!sec) {
              clearSubPartHighlight();
              selId = '';
              positionToolbar('');
              window.parent.postMessage({ type: 'sc:clear-selection' }, '*');
              return;
            }
            var a = ev.target.closest('a');
            if (a) ev.preventDefault();
            var secId = sec.getAttribute('data-sc-widget') || '';
            var subPartLabel = '';
            if (secId === selId && ev.target.closest) {
              var sub = ev.target.closest('h1, h2, h3, h4, p, blockquote, img, figure, a, button, li, figcaption');
              if (sub && sub !== sec) {
                clearSubPartHighlight();
                sub.classList.add('sc-subpart-active');
                var tag = sub.tagName.toLowerCase();
                subPartLabel = tag === 'img' || tag === 'figure' ? 'Image' : tag === 'a' || tag === 'button' ? 'Button' : tag.startsWith('h') ? 'Heading' : tag === 'p' ? 'Text' : 'Inner piece';
              } else {
                clearSubPartHighlight();
              }
            } else {
              clearSubPartHighlight();
            }
            selId = secId;
            positionToolbar(subPartLabel);
            window.parent.postMessage({ type: 'sc:select-section', sectionId: secId, subPartLabel: subPartLabel || null }, '*');
          }, true);

          window.addEventListener('message', function(ev) {
            if (!ev.data || typeof ev.data !== 'object') return;
            if (ev.data.type === 'sc:clear-subpart') {
              clearSubPartHighlight();
              positionToolbar('');
            } else if (ev.data.type === 'sc:set-selection') {
              clearSubPartHighlight();
              selId = ev.data.sectionId || '';
              positionToolbar('');
            }
          });

          window.addEventListener('scroll', function() { positionToolbar(); }, { passive: true });
          window.addEventListener('resize', function() { positionToolbar(); });
          positionToolbar();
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
