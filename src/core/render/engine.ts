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

  const editorOverlayHtml = opts.editorSelectedSectionId !== undefined
    ? `<style>
        [data-sc-widget] { cursor: pointer; transition: outline-color 120ms ease; }
        [data-sc-widget]:hover { outline: 2px dashed rgba(99, 102, 241, 0.65); outline-offset: -2px; }
        [data-sc-widget="${escapeAttr(opts.editorSelectedSectionId)}"] { outline: 2px solid #6366f1 !important; outline-offset: -2px; }
      </style>
      <script>
        document.addEventListener('click', function(ev) {
          var sec = ev.target && ev.target.closest ? ev.target.closest('[data-sc-widget]') : null;
          if (!sec) return;
          var a = ev.target.closest('a');
          if (a) ev.preventDefault();
          window.parent.postMessage({ type: 'sc:select-section', sectionId: sec.getAttribute('data-sc-widget') }, '*');
        }, true);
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
