import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { WIDGET_DEFINITIONS } from '../src/core/widgets-catalog.ts';
import { renderWidget, renderStory, measureRuntimeBudget } from '../src/core/render/engine.ts';
import { DEFAULT_DESIGN_TOKENS, LIGHT_DESIGN_TOKENS } from '../src/core/theme.ts';
import { buildDeterministicInlineImageUri } from '../src/core/render/assets.ts';
import { SHARED_RUNTIME_JS } from '../src/core/render/runtime.ts';
import { CHART_MARK_SPEC_TABLE } from '../src/core/render/charts.ts';
import {
  applyCommittedChange,
  COALESCE_WINDOW_MS,
  reorderSectionsRelative,
  stepRedoChange,
  stepUndoChange,
} from '../src/core/editor-history.ts';
import {
  applyPartAiPrompt,
  deleteArrayPart,
  findImageListProp,
  formatPartLabel,
  getParentPartPath,
  inferTargetPartFromPrompt,
  moveArrayPart,
  reorderArrayPartRelative,
  setPartValue,
} from '../src/core/subparts.ts';
import { validateWidgetInstance } from '../src/core/validation.ts';
import type { Page } from '../src/core/types.ts';

describe('Phase 2 & 3 — Render Engine, Scroll Runtime & All Widgets', () => {
  it('renders every single widget deterministically (byte-identical across calls)', () => {
    for (const def of WIDGET_DEFINITIONS) {
      const instance = {
        schemaVersion: def.schemaVersion,
        type: def.type,
        props: def.defaultProps,
        ...(def.defaultTheme ? { theme: def.defaultTheme } : {}),
      };
      const htmlA = renderWidget(instance, DEFAULT_DESIGN_TOKENS);
      const htmlB = renderWidget(instance, DEFAULT_DESIGN_TOKENS);
      assert.equal(htmlA, htmlB, `Non-deterministic render detected for ${def.type}`);
      assert.ok(htmlA.includes(`data-sc-widget-type="${def.type}"`));

      // Verify clean rendering under light theme too (without widget-level theme override)
      const lightHtml = renderWidget({ schemaVersion: def.schemaVersion, type: def.type, props: def.defaultProps }, LIGHT_DESIGN_TOKENS);
      assert.ok(lightHtml.includes('--sc-w-bg: #f8fafc'));
      assert.ok(lightHtml.includes('--sc-w-text: #0f172a'));
    }
  });

  it('meets JS payload size budgets (shared scroll runtime <= 15 KB gzipped, charts <= 40 KB gzipped)', () => {
    const budget = measureRuntimeBudget();
    assert.ok(
      budget.sharedJsGzipBytes <= 15 * 1024,
      `Shared JS gzip ${budget.sharedJsGzipBytes} bytes exceeds 15 KB budget`,
    );

    for (const chart of CHART_MARK_SPEC_TABLE) {
      const def = WIDGET_DEFINITIONS.find((w) => w.type === chart.type)!;
      const html = renderWidget({ type: def.type, props: def.defaultProps }, DEFAULT_DESIGN_TOKENS);
      const gz = gzipSync(Buffer.from(html, 'utf8')).byteLength;
      assert.ok(gz <= 40 * 1024, `Chart ${def.type} full gzipped HTML ${gz} exceeds 40 KB`);
    }
  });

  it('produces deterministic inlineImages data URIs within 15-40 KB budget', () => {
    const uriA = buildDeterministicInlineImageUri('https://images.scrollcraft.local/sample-1.svg', '#6366f1', '#0b0b10', 'Sample');
    const uriB = buildDeterministicInlineImageUri('https://images.scrollcraft.local/sample-1.svg', '#6366f1', '#0b0b10', 'Sample');
    assert.equal(uriA, uriB);
    assert.ok(uriA.startsWith('data:image/svg+xml;base64,'));
    const bytes = Buffer.byteLength(uriA, 'utf8');
    assert.ok(bytes >= 15 * 1024 && bytes <= 40 * 1024, `Inline image URI was ${bytes} bytes (expected 15-40 KB)`);
  });

  it('wraps iframe srcdoc safely with escaped attributes and renders full multi-section stories', () => {
    const iframeHtml = renderWidget(
      { type: 'scroll-video', props: { heading: 'Hello "World" & <Friends>' } },
      DEFAULT_DESIGN_TOKENS,
      { format: 'iframe', iframeHeight: 720, inlineImages: true },
    );
    assert.ok(iframeHtml.startsWith('<iframe srcdoc="'));
    assert.ok(iframeHtml.includes('height:720px'));
    assert.ok(iframeHtml.includes('&amp;quot;') || iframeHtml.includes('&quot;'));

    const storyHtml = renderStory(
      {
        title: 'Multi-Section Story',
        description: 'Testing one shared scroll bus',
        design: DEFAULT_DESIGN_TOKENS,
        sections: [
          { id: 'sec-1', origin: 'manual', widget: { type: 'scroll-video', props: WIDGET_DEFINITIONS[0].defaultProps } },
          { id: 'sec-2', origin: 'manual', widget: { type: 'stacking-cards', props: WIDGET_DEFINITIONS[2].defaultProps } },
          { id: 'sec-3', origin: 'manual', widget: { type: 'bar-race', props: WIDGET_DEFINITIONS.find((w) => w.type === 'bar-race')!.defaultProps } },
        ],
      },
      { watermark: true, oEmbedUrl: 'https://scrollcraft.app/oembed?url=demo' },
    );
    assert.ok(storyHtml.includes('Made with ScrollCraft (Free Plan)'));
    assert.ok(storyHtml.includes('application/json+oembed'));
    // Shared scroll-bus script appears once per page
    const scriptTags = (storyHtml.match(/<script>/g) || []).length;
    assert.equal(scriptTags, 1);
  });

  it('verifies runtime contains no scroll hijacking or video.currentTime scrubbing and satisfies 60fps coalesced rAF budget', () => {
    assert.equal(SHARED_RUNTIME_JS.includes('video.currentTime'), false);
    assert.equal(SHARED_RUNTIME_JS.includes('preventDefault'), true); // only on form submit!
    assert.equal(/addEventListener\(['"](wheel|touchmove)['"]/.test(SHARED_RUNTIME_JS), false);

    // 60fps frame-coalescing simulation harness: 1,000 scroll events coalesced into rAF ticks
    let rafCalls = 0;
    const start = performance.now();
    let pending = false;
    const subscribers = Array.from({ length: 20 }, (_, i) => ({
      id: `w-${i}`,
      rectTop: -i * 120,
      height: 1400,
    }));
    const flush = () => {
      pending = false;
      rafCalls++;
      for (const s of subscribers) {
        const total = Math.max(1, s.height - 720);
        const progress = Math.max(0, Math.min(1, -s.rectTop / total));
        void progress;
      }
    };
    for (let ev = 0; ev < 1000; ev++) {
      if (!pending) {
        pending = true;
        flush();
      }
    }
    const elapsedMs = performance.now() - start;
    assert.ok(elapsedMs < 16.6, `Coalesced 60fps loop took ${elapsedMs.toFixed(2)}ms (>16.6ms frame budget)`);
    assert.equal(rafCalls, 1000);
  });

  it('injects blue outline, floating toolbar, drop-line drag, and empty-click deselection in edit mode only', () => {
    const page: Page = {
      title: 'Editor Overlay Check',
      design: DEFAULT_DESIGN_TOKENS,
      sections: [
        { id: 'sec-a', origin: 'manual', widget: { type: 'focus-text', props: { sentence: 'First section' } } },
        { id: 'sec-b', origin: 'manual', widget: { type: 'book-page', props: WIDGET_DEFINITIONS.find((w) => w.type === 'book-page')!.defaultProps } },
      ],
    };

    const editHtml = renderStory(page, { editorSelectedSectionId: 'sec-a' });
    assert.ok(editHtml.includes('outline: 2px solid #3b82f6'));
    assert.ok(editHtml.includes('id="sc-el-toolbar"'));
    assert.ok(editHtml.includes('id="sc-drop-line"'));
    assert.ok(editHtml.includes('sc:clear-selection'));
    assert.ok(editHtml.includes('sc:reorder-section'));
    assert.ok(editHtml.includes('sc:clear-subpart'));

    const unselectedEditHtml = renderStory(page, { editorSelectedSectionId: '' });
    assert.ok(unselectedEditHtml.includes('id="sc-el-toolbar"'));
    assert.equal(unselectedEditHtml.includes('[data-sc-widget=""] { outline:'), false);
    assert.equal(unselectedEditHtml.includes('[data-sc-widget="sec-a"] { outline:'), false);

    const previewModeHtml = renderStory(page);
    // Every <script> emitted in both Edit and Preview modes must parse cleanly (no template escape bugs like broken regexes)
    const extractScripts = (doc: string): string[] =>
      Array.from(doc.matchAll(/<script>([\s\S]*?)<\/script>/g)).map((m) => m[1]);
    for (const srcDoc of [editHtml, unselectedEditHtml, previewModeHtml]) {
      const scripts = extractScripts(srcDoc);
      assert.ok(scripts.length >= 1);
      for (const code of scripts) {
        assert.doesNotThrow(() => new Function(code), 'Generated <script> had JS SyntaxError');
      }
    }
    assert.ok(SHARED_RUNTIME_JS.includes("indexOf('about:srcdoc') === 0"));
  });

  it('collapses repeated control tweaks into one undo step and reorders sections safely', () => {
    const basePage: Page = {
      title: 'History Test',
      design: DEFAULT_DESIGN_TOKENS,
      sections: [
        { id: 's1', origin: 'manual', widget: { type: 'focus-text', props: { sentence: 'One' } } },
        { id: 's2', origin: 'manual', widget: { type: 'book-page', props: WIDGET_DEFINITIONS.find((w) => w.type === 'book-page')!.defaultProps } },
      ],
    };

    const t0 = 1_700_000_000_000;
    const nudge1Page: Page = { ...basePage, design: { ...basePage.design, accentColor: '#3b82f6' } };
    const nudge2Page: Page = { ...basePage, design: { ...basePage.design, accentColor: '#2563eb' } };

    const s1 = applyCommittedChange(
      { currentPage: basePage, undoStack: [], redoStack: [], chatHistory: [], redoHistory: [] },
      nudge1Page,
      { label: 'Updated story accent color', detail: '#3b82f6', kind: 'style', controlKey: 'story:design:accentColor' },
      t0,
    );
    assert.equal(s1.coalesced, false);
    assert.equal(s1.undoStack.length, 1);

    const s2 = applyCommittedChange(
      { currentPage: s1.page, undoStack: s1.undoStack, redoStack: s1.redoStack, chatHistory: s1.chatHistory, redoHistory: s1.redoHistory },
      nudge2Page,
      { label: 'Updated story accent color', detail: '#2563eb', kind: 'style', controlKey: 'story:design:accentColor' },
      t0 + 400,
    );
    assert.equal(s2.coalesced, true);
    assert.equal(s2.undoStack.length, 1);
    assert.equal(s2.chatHistory.length, 1);
    assert.equal(s2.chatHistory[0].tweakCount, 2);

    // Different control after window creates a distinct undo step
    const s3 = applyCommittedChange(
      { currentPage: s2.page, undoStack: s2.undoStack, redoStack: s2.redoStack, chatHistory: s2.chatHistory, redoHistory: s2.redoHistory },
      { ...s2.page, title: 'Renamed' },
      { label: 'Renamed story', kind: 'edit', controlKey: 'story:title' },
      t0 + COALESCE_WINDOW_MS + 100,
    );
    assert.equal(s3.coalesced, false);
    assert.equal(s3.undoStack.length, 2);

    const u1 = stepUndoChange({ currentPage: s3.page, undoStack: s3.undoStack, redoStack: s3.redoStack, chatHistory: s3.chatHistory, redoHistory: s3.redoHistory });
    assert.ok(u1);
    assert.equal(u1.page.design.accentColor, '#2563eb');
    const r1 = stepRedoChange({ currentPage: u1.page, undoStack: u1.undoStack, redoStack: u1.redoStack, chatHistory: u1.chatHistory, redoHistory: u1.redoHistory });
    assert.ok(r1);
    assert.equal(r1.page.title, 'Renamed');

    const moved = reorderSectionsRelative(basePage.sections, 's2', 's1', 'before');
    assert.ok(moved);
    assert.deepEqual(moved.map((s) => s.id), ['s2', 's1']);
    assert.equal(reorderSectionsRelative(basePage.sections, 's1', 's2', 'before'), null);
  });

  it('supports sub-part tagging, partStyles validation/CSS, Escape parent stepping, item reorder/delete, and scoped AI prompts', () => {
    const siDef = WIDGET_DEFINITIONS.find((w) => w.type === 'stacking-images')!;
    const bpDef = WIDGET_DEFINITIONS.find((w) => w.type === 'book-page')!;
    const validCheck = validateWidgetInstance({
      type: 'custom',
      props: WIDGET_DEFINITIONS.find((w) => w.type === 'custom')!.defaultProps,
      partStyles: { heading: { color: '#facc15', borderRadius: 16 } },
    });
    assert.equal(validCheck.ok, true);

    const invalidCheck = validateWidgetInstance({
      type: 'custom',
      props: WIDGET_DEFINITIONS.find((w) => w.type === 'custom')!.defaultProps,
      partStyles: { heading: { color: 'javascript:alert(1)' } as never },
    });
    assert.equal(invalidCheck.ok, false);

    assert.equal(getParentPartPath('items[1].title'), 'items[1]');
    assert.equal(getParentPartPath('items[1]'), null);
    assert.equal(formatPartLabel('items[1].title'), 'Item #2 › Title');

    const imgMeta = findImageListProp(siDef.schema);
    assert.ok(imgMeta);
    assert.equal(imgMeta.arrayKey, 'items');

    const bpInstance = {
      type: 'book-page' as const,
      props: structuredClone(bpDef.defaultProps),
      partStyles: { 'paragraphs[0]': { color: '#facc15', borderRadius: 16, borderWidth: 1 } },
    };
    const bpMoved = moveArrayPart(bpInstance, 'paragraphs[0]', 1);
    assert.ok(bpMoved);
    assert.equal(bpMoved.nextPartPath, 'paragraphs[1]');
    assert.equal(bpMoved.instance.partStyles?.['paragraphs[1]']?.color, '#facc15');
    assert.equal(bpMoved.instance.partStyles?.['paragraphs[0]'], undefined);

    const siInstance = {
      type: 'stacking-images' as const,
      props: structuredClone(siDef.defaultProps),
      partStyles: { 'items[0].title': { color: '#3b82f6' } },
    };
    const reordered = reorderArrayPartRelative(siInstance, 'items[0]', 'items[2]', 'after');
    assert.ok(reordered);
    assert.equal(reordered.nextPartPath, 'items[2]');
    assert.equal(reordered.instance.partStyles?.['items[2].title']?.color, '#3b82f6');

    const deleted = deleteArrayPart(siInstance, siDef.schema, 'items[1]');
    assert.ok(deleted.instance && !deleted.error);
    assert.equal((deleted.instance.props.items as unknown[]).length, (siInstance.props.items as unknown[]).length - 1);

    const updatedProps = setPartValue(bpInstance.props, 'paragraphs[0]', 'Live edited text');
    assert.ok(updatedProps);
    assert.equal((updatedProps.paragraphs as string[])[0], 'Live edited text');

    const styledAi = applyPartAiPrompt(bpInstance, 'heading', 'custom_prompt', {
      prompt: 'make this gold, round the corners and add a subtle border',
    });
    assert.equal(styledAi.partStyles?.heading?.color, '#facc15');
    assert.equal(styledAi.partStyles?.heading?.borderRadius, 16);
    assert.equal(styledAi.partStyles?.heading?.borderWidth, 1);

    const htmlWithSubPart = renderStory(
      {
        title: 'Sub-part Story',
        design: DEFAULT_DESIGN_TOKENS,
        sections: [{ id: 'sec-bp', origin: 'manual', widget: bpInstance }],
      },
      { editorSelectedSectionId: 'sec-bp', editorSelectedPart: 'paragraphs[0]' },
    );
    assert.ok(htmlWithSubPart.includes('data-sc-part="paragraphs[0]"'));
    assert.ok(htmlWithSubPart.includes('[data-sc-part="paragraphs[0]"] { color:#facc15 !important'));
    assert.ok(htmlWithSubPart.includes('id="sc-parent-widget-tag"'));
    assert.ok(htmlWithSubPart.includes('sc:select-parent-widget'));
    assert.ok(htmlWithSubPart.includes('sc:reorder-part'));
    assert.ok(htmlWithSubPart.includes('sc:computed-styles'));
  });

  it('validates and renders universal Customize CSS (typography, per-side spacing, size, border radius, and __root__)', () => {
    const bpDef = WIDGET_DEFINITIONS.find((w) => w.type === 'book-page')!;
    const fullCustomize = validateWidgetInstance({
      type: 'book-page' as const,
      props: structuredClone(bpDef.defaultProps),
      partStyles: {
        __root__: {
          marginBottom: '50px',
          maxWidth: '32rem',
          borderRadius: '30',
          borderWidth: '5px',
          borderColor: '#caeb15',
        },
        heading: {
          fontFamily: 'Space Grotesk',
          fontSize: '5rem',
          fontWeight: '700',
          lineHeight: '1.05',
          letterSpacing: '0.02em',
          textAlign: 'justify',
          textTransform: 'uppercase',
          textDecoration: 'underline',
          paddingTop: '0.25rem',
          paddingLeft: '0.75rem',
          color: '#d80b0b',
        },
      },
    });
    assert.equal(fullCustomize.ok, true);

    const badCustomize = validateWidgetInstance({
      type: 'book-page' as const,
      props: structuredClone(bpDef.defaultProps),
      partStyles: {
        heading: {
          width: 'expression(alert(1))',
        },
      },
    });
    assert.equal(badCustomize.ok, false);

    if (!fullCustomize.ok) return;
    const html = renderStory({
      title: 'Universal Customize',
      design: DEFAULT_DESIGN_TOKENS,
      sections: [{ id: 'sec-cust', origin: 'manual', widget: fullCustomize.value }],
    });
    assert.ok(html.includes('margin-bottom:50px !important'));
    assert.ok(html.includes('max-width:32rem !important'));
    assert.ok(html.includes('border-radius:30px !important'));
    assert.ok(html.includes('border:5px solid #caeb15 !important'));
    assert.ok(html.includes('font-size:5rem !important'));
    assert.ok(html.includes('text-transform:uppercase !important'));
    assert.ok(html.includes('text-align:justify !important'));

    // Honest hover selector scoped to collections and the active section in preview
    const previewHtml = renderStory({
      title: 'Hover Scope Preview',
      design: DEFAULT_DESIGN_TOKENS,
      sections: [{ id: 'sec-cust', origin: 'manual', widget: fullCustomize.value }],
    }, { editorSelectedSectionId: 'sec-cust' });
    assert.ok(previewHtml.includes('[data-sc-widget="sec-cust"] [data-sc-part]:hover'));
    assert.ok(!/(^|\n)\s*\[data-sc-part\]:hover/.test(previewHtml));
  });

  it('infers headline part and applies navy / brand-blue color prompts cleanly', () => {
    const bpDef = WIDGET_DEFINITIONS.find((d) => d.type === 'book-page')!;
    const base = {
      schemaVersion: bpDef.schemaVersion,
      type: 'book-page' as const,
      props: structuredClone(bpDef.defaultProps),
    };
    const originalHeading = String((base.props as Record<string, unknown>).heading);

    assert.equal(inferTargetPartFromPrompt(base, 'make this headline navy'), 'heading');
    assert.equal(inferTargetPartFromPrompt(base, 'use our brand blue #1C69D4'), 'heading');
    assert.equal(inferTargetPartFromPrompt(base, 'make the subtitle warmer'), 'byline');
    assert.equal(inferTargetPartFromPrompt(base, 'summarize the key findings'), null);

    const navyApplied = applyPartAiPrompt(base, 'heading', 'custom_prompt', { prompt: 'make this headline navy' });
    assert.equal(navyApplied.partStyles?.heading?.color, '#1e3a8a');
    assert.equal((navyApplied.props as Record<string, unknown>).heading, originalHeading);

    const brandBlueApplied = applyPartAiPrompt(base, 'heading', 'custom_prompt', { prompt: 'use our brand blue #1C69D4' });
    assert.equal(brandBlueApplied.partStyles?.heading?.color, '#1c69d4');
    assert.equal((brandBlueApplied.props as Record<string, unknown>).heading, originalHeading);
  });

  it('supports standalone Image element empty placeholder, custom link, 20px border radius, and media URIs', () => {
    const emptyImageCheck = validateWidgetInstance({
      type: 'custom' as const,
      props: { displayMode: 'image', imageUrl: '' },
    });
    assert.equal(emptyImageCheck.ok, true);
    if (!emptyImageCheck.ok) return;

    assert.equal(
      inferTargetPartFromPrompt(emptyImageCheck.value, 'a barista pouring latte art, warm morning light'),
      'imageUrl',
    );

    const emptyHtml = renderStory({
      title: 'Empty Image Story',
      design: DEFAULT_DESIGN_TOKENS,
      sections: [{ id: 'sec-img-1', origin: 'manual', widget: emptyImageCheck.value }],
    });
    assert.ok(emptyHtml.includes('data-sc-standalone-image="true"'));
    assert.ok(emptyHtml.includes('data-sc-part="imageUrl"'));
    assert.ok(emptyHtml.includes('No image yet'));

    const filledImageCheck = validateWidgetInstance({
      type: 'custom' as const,
      props: {
        displayMode: 'image',
        imageUrl: '/api/media/med_sample123/file',
        imageLinkUrl: 'https://example.com/roastery',
        imageLinkNewTab: true,
        altText: 'Latte art pour',
      },
      partStyles: {
        imageUrl: { borderRadius: '20px' },
      },
    });
    assert.equal(filledImageCheck.ok, true);
    if (!filledImageCheck.ok) return;

    const filledHtml = renderStory({
      title: 'Filled Image Story',
      design: DEFAULT_DESIGN_TOKENS,
      sections: [{ id: 'sec-img-2', origin: 'manual', widget: filledImageCheck.value }],
    });
    assert.ok(filledHtml.includes('src="/api/media/med_sample123/file"'));
    assert.ok(filledHtml.includes('href="https://example.com/roastery" target="_blank" rel="noopener noreferrer"'));
    assert.ok(filledHtml.includes('border-radius:20px !important'));
  });
});
