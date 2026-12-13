import { PUBLIC_WIDGET_COUNT, WIDGET_DEFINITIONS } from './widgets-catalog.ts';
import { CREDIT_COSTS } from './pricing.ts';

export type HelpArticle = {
  slug: string;
  title: string;
  summary: string;
  proOnly?: boolean;
  sections: Array<{ heading: string; body: string }>;
};

export type HelpCategory = {
  slug: string;
  icon: string;
  name: string;
  description: string;
  articles: HelpArticle[];
};

const elementArticles: HelpArticle[] = WIDGET_DEFINITIONS.slice(0, 33).map((w) => ({
  slug: w.type,
  title: w.name,
  summary: w.summary,
  proOnly: w.type === 'depth-parallax' ? false : undefined,
  sections: [
    {
      heading: 'Overview',
      body: `${w.summary} ${w.purpose}`,
    },
    {
      heading: 'Configuration & Schema Fields',
      body: `Configurable fields: ${Object.keys(w.schema.properties).join(', ')}. ${
        w.isPinned
          ? 'This is a pinned scroll-driven widget using position: sticky inside a tall runway so it works inside 720px WordPress iframes and reverses cleanly on up-scroll.'
          : 'This is an unpinned section widget ideal as a breather between pinned scenes.'
      }`,
    },
    {
      heading: 'Accessibility & Reduced Motion',
      body: `Respects prefers-reduced-motion: reduce (collapsing sticky stages into stacked static cards and revealing final states immediately) and adapts to all 5 design tokens. ${
        w.group === 'charts' ? 'Ships with a semantic HTML <table> fallback and role="img" label.' : ''
      }${w.creditNote ? ` Note: ${w.creditNote}` : ''}`,
    },
  ],
}));

export const HELP_CATEGORIES: HelpCategory[] = [
  {
    slug: 'getting-started',
    icon: '🚀',
    name: 'Getting started',
    description: 'What ScrollCraft is and how to make your first scroll-driven story in about a minute.',
    articles: [
      {
        slug: 'what-is-scrollytelling',
        title: 'What is ScrollCraft?',
        summary: 'The 1-minute mental model: prompt, URL, or file -> editable scene plan -> visual polish -> one-click publish.',
        sections: [
          { heading: 'Core workflow', body: 'Describe your story, paste a URL, or upload a CSV/Markdown/PDF extract. ScrollCraft builds an editable Scene Plan before spending build credits, compiles deterministic HTML from one shared widget schema, and lets you edit visually for free.' },
          { heading: 'Deterministic architecture', body: 'Every consumer—Playground, Visual Editor, Published Story, WordPress/iframe embed, .zip export, and MCP—uses the exact same widget schema and render engine.' },
        ],
      },
      {
        slug: 'dashboard-tour',
        title: 'The dashboard tour',
        summary: 'Prompt composer, input paths, page-type tags, templates, and saved drafts.',
        sections: [
          { heading: 'Composer & options', body: 'Use the "What do you want to build?" composer on Home, attach Files or a Link, choose Writing Power (Lite, Standard, Max) and Speed (Express, Default, Research), or pick a Kind of page tag.' },
          { heading: 'Dummy data & templates', body: 'Download ready-to-test CSV, Markdown, and JSON story kits (including Unsplash architecture & interior imagery) directly under Your stories.' },
        ],
      },
      {
        slug: 'create-your-first-story',
        title: 'Create your first story',
        summary: 'From a prompt, URL, or CSV upload to a full editable draft.',
        sections: [
          { heading: 'Three input paths', body: 'Start with a brief (title + 1-2 sentences), paste a public URL to strip chrome and extract text/images, or upload a CSV/document to extract numeric findings.' },
          { heading: 'Start without AI', body: 'Click "Create without AI" or pick any of the 151 templates across 30 categories to start editing with 0 AI credits spent.' },
        ],
      },
      {
        slug: 'plan-your-story',
        title: 'Plan your story',
        summary: 'Inspect, reorder, and swap widgets in the Scene Plan before building.',
        sections: [
          { heading: 'Why the Scene Plan matters', body: 'Before spending 48-72 generation credits, Stage 2 emits an inspectable storyboard showing each chapter, its chosen widget, and a one-line rationale.' },
          { heading: 'Planner guardrails', body: 'The planner always opens with a motion hero, inserts charts only when numeric figures are detected, inserts maps when >= 3 locations exist, and avoids back-to-back pinned sections.' },
        ],
      },
      {
        slug: 'how-ai-generation-works',
        title: 'How AI generation works',
        summary: 'The 4-stage pipeline: Ingest -> Plan -> Build -> Hero.',
        sections: [
          { heading: 'Stage 1 & 2 (Free)', body: 'Ingest normalizes text, numbers, places, and images into stable block IDs. Plan assigns widgets and estimates credits.' },
          { heading: 'Stage 3 & 4 (Reserve-then-settle)', body: 'Build compiles sections in parallel checkpoints. Hero builds the scrub frame sequence (or falls back to video background on error without double-charging).' },
        ],
      },
      {
        slug: 'your-first-edit',
        title: 'Your first edit',
        summary: 'A quick win in two minutes inside the 2-pane editor.',
        sections: [
          { heading: 'Click any section', body: 'Select a section in the left sidebar to open the contextual Widget & Section Inspector. Change headings, reorder items, or swap media with zero credit cost.' },
          { heading: 'Preview & Publish', body: 'Toggle Edit / Preview (press Esc to exit preview), test Mobile view, and click Publish story when ready.' },
        ],
      },
      {
        slug: 'credits-and-free-story',
        title: 'Credits & your free first story',
        summary: 'Free accounts start with 50 one-time credits—enough for one full AI story.',
        sections: [
          { heading: 'Free vs Pro', body: 'Free includes 50 one-time credits and 1 published story slot on a subdomain. Manual editing, the Widget Playground, and unpublishing to recycle your live slot are always free.' },
        ],
      },
    ],
  },
  {
    slug: 'editor',
    icon: '✏️',
    name: 'The editor',
    description: 'The canvas, the AI prompt bar, the Inspector, and Story settings.',
    articles: [
      {
        slug: 'editor-tour',
        title: 'Editor tour',
        summary: 'Every part of the editor labelled: canvas, top bar, left panel, Edit/Preview, Mobile view, and Open in new tab.',
        sections: [
          { heading: 'Edit Mode, Preview Mode & Mobile View', body: 'Use Edit | Preview in the top bar to read your story without edit outlines (press Esc to exit Preview). Toggle Mobile/Desktop to test the 375px phone frame, or click Open in new tab for a full-screen reader render.' },
          { heading: 'Canvas Click-to-Select', body: 'Click any section directly on the live canvas to outline it and open its contextual Widget & Section Inspector in the left panel. Press Esc to step back to the section list.' },
          { heading: 'Left Panel, Bottom Rail & AI Prompt', body: 'The left panel switches between Sections, Inspector (Widget/Section), and the bottom 4-button rail (Styles, Header, Footer, Settings). Use the bottom AI prompt inside the Inspector to request rewrites (-4 credits) or make manual edits for free.' },
        ],
      },
      {
        slug: 'adding-elements',
        title: 'Adding elements',
        summary: 'The Add element panel: Basic elements and Widgets, themed card previews, drag-to-canvas placement, and the one-widget-per-section rule.',
        sections: [
          { heading: 'Open the panel (Basic + Widgets)', body: 'Click + Add element in the top bar to open the palette alongside the canvas. Cards are organized into Basic (Heading, Paragraph, Image, Video, Button) and Widgets (35+ scroll-driven & chart components), each previewed in your story’s live color tokens with a ? guide button.' },
          { heading: 'Click or drag onto the canvas', body: 'Click any card to add it right away, or drag it onto a section in the left sidebar or onto the canvas. New elements arrive with sample content so they render immediately.' },
          { heading: 'One widget per section', body: 'Every section holds one widget. Adding or dropping a new widget into an occupied section automatically creates a new section right below it inheriting the same section background, shows a short notice, and supports 1-click Undo.' },
        ],
      },
      {
        slug: 'selecting-and-moving',
        title: 'Selecting & moving elements',
        summary: 'Select and deselect with the blue outline, drag or arrow-reorder, delete with confirm, and undo from chat history.',
        sections: [
          { heading: 'Select & clear selection', body: 'Click any element on the canvas to highlight it with a solid blue outline and open its toolbar, Customize panel, and AI chat target. Click an empty area of the canvas, click Clear, or press Escape to clear selection (inside widgets, Escape first steps up from an inner sub-part to the whole element, then clears).' },
          { heading: 'Move & re-order', body: 'Drag any selected element up or down on the canvas or in the Sections list—a blue landing line shows where it will drop—or use the up/down arrows on the element toolbar.' },
          { heading: 'Delete & confirm', body: 'Click Delete on the element toolbar or section card and confirm removal. Every change is saved automatically as you edit.' },
          { heading: 'Undo from chat history', body: 'Every change, add, move, and delete is recorded in Chat & History. Open the ⋮ menu on the latest change row to undo it. Repeated tweaks to the same control collapse into one undo step.' },
        ],
      },
      {
        slug: 'selecting-sub-parts',
        title: 'Selecting sub-parts',
        summary: 'Click individual pieces inside widgets and custom sections to style, reorder, inline-edit, or target with AI.',
        sections: [
          { heading: 'Two-click piece selection & collection items', body: 'Click once to select a whole widget/section, then click again on a specific heading, paragraph, button, card, or image inside it (clicking stacking or carousel widgets lands directly on a piece). Double-click selected text to edit inline, or edit live inside Customize.' },
          { heading: 'Part of … strip, breadcrumbs & Escape', body: 'While a piece is selected, use the Select widget tag pinned at the top-left of the canvas, the Part of … strip, the header breadcrumb chips, or press Escape to step up to the parent piece or whole widget and then clear selection.' },
          { heading: 'Customize piece styles & Images list', body: 'Use Customize when a piece is selected to edit just that part’s content, typography, colors, spacing, and rounded corners/border—or select the widget itself to drag thumbnails, click to focus an image, remove (×), or + Add image.' },
          { heading: 'Scoped AI chat', body: 'With any piece selected, ask AI to style or rewrite just that part (e.g. "make this gold" or "round the corners and add a subtle border").' },
        ],
      },
      {
        slug: 'customize-panel',
        title: 'The Customize panel',
        summary: 'Universal free styling controls: Content, Typography, Colors, per-side Spacing, Size, Border & radius, and Reset to defaults.',
        sections: [
          { heading: 'Always free & shows real rendered values', body: 'Everything in Customize costs 0 credits (credits only apply to AI generation and AI edits). The panel reads the live rendered CSS values from the canvas—including colors or sizes previously set by AI—so there is never any guesswork.' },
          { heading: 'Content & Typography', body: 'Edit text live with Content (including bold, italic, underline, lists, and Rewrite with AI), plus Typography controls for Font, Size (e.g. 5rem or 32px), Weight, Line height, Letter spacing, Normal/Italic style, 4-way Alignment (Left/Center/Right/Justify), Case (Aa/AA/aa), and Decoration (U/S/Ō).' },
          { heading: 'Colors, Spacing, Size & Border', body: 'Customize Text & Background colors (swatch, hex, or transparent), set independent top/right/bottom/left Padding (inside) and Margin (outside), constrain Width / Max-w / Height, adjust Border width, corner Radius, and color, or click Reset to defaults.' },
        ],
      },
      {
        slug: 'ai-chat-assistant',
        title: 'The AI chat assistant',
        summary: 'Per-section rewrites, shortening, tone shifts, and custom AI prompts.',
        sections: [
          { heading: 'Upfront credit display', body: 'Type instructions into "Tell AI how to change this section" or click Rewrite / Shorten / Tone. Each AI edit clearly displays its credit cost before running and creates a named undo checkpoint.' },
        ],
      },
      {
        slug: 'preview-and-mobile',
        title: 'Preview & mobile view',
        summary: 'Test desktop, 375px mobile, and Esc-to-exit preview.',
        sections: [
          { heading: 'Shortcuts', body: 'Press Esc to exit Preview mode. Press Cmd/Ctrl+Z to undo and Cmd/Ctrl+Shift+Z to redo.' },
        ],
      },
    ],
  },
  {
    slug: 'elements',
    icon: '🧩',
    name: 'Elements',
    description: `Every building block you can add (${PUBLIC_WIDGET_COUNT} public widgets + editor-only blocks).`,
    articles: elementArticles,
  },
  {
    slug: 'working-with-media',
    icon: '🖼️',
    name: 'Working with media',
    description: 'Generate, upload, and reuse images, videos, and Unsplash architecture photography.',
    articles: [
      {
        slug: 'three-ways-to-set-image',
        title: 'Three ways to set an image',
        summary: 'Generate with AI, upload your own, or browse the Media library — one model used everywhere.',
        sections: [
          {
            heading: 'Open the chooser',
            body: 'Every image in your story — a standalone Image element, a carousel slide, or an image inside an AI section — uses the same chooser. Add an Image (from Basic elements) or click any image on the canvas, then choose Change image.',
          },
          {
            heading: 'Generate with AI',
            body: `Describe the picture you want (for example, "a barista pouring latte art, warm morning light, shallow depth of field") and generate it right in place. Standard GPT Image 2 costs ${CREDIT_COSTS.image} credits per image (with optional premium models shown with exact credit costs). Need another take? Update the description and generate again.`,
          },
          {
            heading: 'Upload',
            body: 'Click Upload image to select a file from your computer (Free · 0 credits). Uploaded files automatically appear in your workspace Media library.',
          },
          {
            heading: 'Browse media library',
            body: 'Click Media library to reuse anything you have uploaded or AI-generated across all your stories (Free), or pick from built-in Architecture, Interior, and Sample plates.',
          },
        ],
      },
      { slug: 'ai-image-generation', title: 'AI image generation', summary: 'Costs 4 credits per generated image.', sections: [{ heading: 'Credit economics', body: `Generating new AI imagery costs ${CREDIT_COSTS.image} credits per slot. Using uploaded photos or URLs imported from links costs 0 image credits.` }] },
      { slug: 'ai-video-generation', title: 'AI video generation', summary: 'Hero scrub frames (20 credits) vs raw video fallback.', sections: [{ heading: 'Frame sequences', body: `Scroll video renders pre-extracted numbered frames (up to 350 frames) onto <canvas> via drawImage. Hero video generation costs ${CREDIT_COSTS.heroVideo} credits.` }] },
      { slug: 'media-library', title: 'The Media library', summary: 'Search, upload, copy URLs, and apply assets across sections.', sections: [{ heading: 'Workspace library', body: 'Open Media in the left sidebar or Story settings -> Media Library to filter Architecture, Interior, and Sample plates and apply them to any selected widget.' }] },
    ],
  },
  {
    slug: 'customizing',
    icon: '🎨',
    name: 'Customizing the look',
    description: 'Colors, typography, spacing, section backgrounds, and the 3-tier theme cascade.',
    articles: [
      {
        slug: 'change-headline-color',
        title: 'Change a headline’s color',
        summary: 'Pick a swatch or paste a hex color in Customize — or ask the AI chat directly.',
        sections: [
          {
            heading: 'With the Customize panel',
            body: '1) Click the headline you want to style on the canvas. 2) Switch to the Customize tab in the right-hand Inspector. 3) Under Colors, click the Text swatch to open the 12-swatch Palette, adjust the spectrum picker, or paste a hex value (like #1C69D4). Every change updates the live canvas immediately and autosaves. Tip: The Color control always reflects the headline’s live rendered color — so if the AI updated it to blue, the swatch shows that exact blue rather than guessing.',
          },
          {
            heading: 'Or just ask the chat',
            body: 'With a headline selected — or directly from the story-wide Ask anything... prompt — ask "make this headline navy" or "use our brand blue #1C69D4". ScrollCraft targets the headline part automatically, logs the exact hex change in chat history, and syncs the Customize swatch.',
          },
        ],
      },
      { slug: 'text-and-fonts', title: 'Typography & custom fonts', summary: 'Select built-in heading/body fonts or specify custom font families.', sections: [{ heading: 'Type ramp', body: 'All widgets read --sc-heading-font and --sc-body-font so changing fonts updates every section consistently.' }] },
      { slug: 'text-styling', title: 'Text styling', summary: 'Format headings and paragraphs with font, size, weight, line height, spacing, alignment, case, and decoration.', sections: [{ heading: 'Typography controls', body: 'Select any text element and open Customize -> Typography to adjust Font, Size (px/rem), Weight, Line height, Letter spacing, Style (Normal/Italic), 4-way Alignment, Case (Aa/AA/aa), and Decoration.' }] },
      { slug: 'colors-borders-radius', title: 'Colors, borders & radius', summary: 'Pick swatches or paste hex codes for text, background, border width, border color, and rounded corners.', sections: [{ heading: 'Colors & Borders', body: 'Set Text and Background colors (or transparent), add border width and color, round corners with Radius, or click Reset to defaults anytime.' }] },
      { slug: 'spacing-padding-margin', title: 'Spacing: padding & margin', summary: 'Set independent top, right, bottom, and left padding (inside) and margin (outside).', sections: [{ heading: 'Per-side T / R / B / L controls', body: 'Padding controls space inside an element; margin controls space outside it. Use T, R, B, L fields in Customize -> Spacing to adjust each side independently.' }] },
      { slug: 'colors-contrast', title: 'Colors & WCAG contrast checks', summary: 'Automatic contrast warnings in Story styles.', sections: [{ heading: 'Accessibility guardrails', body: 'Story styles checks text-vs-background (4.5:1) and accent-vs-background (3.0:1) ratios and warns if a custom palette is hard to read.' }] },
      { slug: 'section-backgrounds', title: 'Section backgrounds & transitions', summary: 'None, solid color, gradient, or background image + 7 scroll transitions.', sections: [{ heading: 'Transitions', body: 'Choose Default, Expand, Fade up, Slide in, Zoom out, Wipe, or Tilt per section.' }] },
      { slug: 'per-element-vs-story-design', title: 'Per-section vs. story-wide design', summary: 'How overrides interact when switching themes.', sections: [{ heading: 'Predictable inheritance', body: 'Sections without overrides inherit changes from Story styles immediately.' }] },
    ],
  },
  {
    slug: 'story-settings',
    icon: '⚙️',
    name: 'Story settings',
    description: 'Colors, layout, header, footer, GDPR consent, SEO, branding, and sharing.',
    articles: [
      { slug: 'colors-and-fonts', title: 'Colors & fonts', summary: '5 global design tokens (background, text, accent, headingFont, bodyFont).', sections: [{ heading: '5 tokens', body: 'Global styling reduces cleanly to 5 tokens shared across the editor, playground, and MCP.' }] },
      { slug: 'layout-content-width', title: 'Layout & content width', summary: 'Configure content width and default spacing.', sections: [{ heading: 'Container width', body: 'Default story containers cap at 1180px while full-bleed heroes and scrub videos span edge-to-edge.' }] },
      { slug: 'header', title: 'Header', summary: 'Classic vs Glass style, sticky positioning, logo, and CTA.', sections: [{ heading: 'Header bar', body: 'Enable Show header in the bottom-left Header tab, choose Classic or Glass blur, and configure Sticky behavior.' }] },
      { slug: 'footer', title: 'Footer', summary: 'Custom copyright line, links, and watermark control.', sections: [{ heading: 'Footer options', body: 'Configure footer text and toggle visibility in the Footer panel.' }] },
      { slug: 'cookie-consent', title: 'Cookie consent (GDPR)', summary: 'Built-in opt-in banner for bottom bar or corner card.', sections: [{ heading: 'GDPR popup', body: 'Enable "Show cookie consent popup" under Story settings, customize the message, and pick Bottom bar, Bottom-left, or Bottom-right.' }] },
      { slug: 'story-soundtrack', title: 'Story soundtrack', summary: 'Optional reader-initiated audio pill.', sections: [{ heading: 'Soundtrack button', body: 'Configure the soundtrack button label under Branding & Soundtrack (never autoplays unmuted).' }] },
      { slug: 'seo-search-engines', title: 'SEO & search engines', summary: 'Allow indexing toggle, canonical URL, Open Graph image, and static text fallback.', sections: [{ heading: 'Crawler-friendly HTML', body: 'Every published story includes full server-rendered section text, canonical link, OG/Twitter tags, and noindex support.' }] },
      { slug: 'password-protection', title: 'Password protection', summary: 'Restrict live story access (Pro). Note: .zip exports are unencrypted.', proOnly: true, sections: [{ heading: 'Access gate', body: 'Password protection applies to hosted stories. Offline .zip downloads contain static HTML without server-side password enforcement.' }] },
      { slug: 'branding-and-badge', title: 'Branding & the badge', summary: 'Remove the Free-plan footer badge on Pro.', proOnly: true, sections: [{ heading: 'Watermark removal', body: 'Pro plans allow toggling "Remove watermark" under Story settings -> Branding.' }] },
      { slug: 'favicon-social-sharing', title: 'Favicon & social sharing', summary: '1200x630 share image and OG metadata.', sections: [{ heading: 'Social cards', body: 'Set Share image (1200x630 recommended) and Meta description under Search engines & Meta tags.' }] },
    ],
  },
  {
    slug: 'publishing',
    icon: '🌐',
    name: 'Publishing & sharing',
    description: 'Go live on a free subdomain, custom domain, iframe embed, or standalone .zip.',
    articles: [
      { slug: 'publishing-overview', title: 'Publishing overview', summary: 'Publish pins a static snapshot separate from your working draft.', sections: [{ heading: 'Snapshot immutability', body: 'Edits in the editor never break a live story until you click "Push Live Changes" in the Publish modal.' }] },
      { slug: 'free-subdomain', title: 'Your free subdomain', summary: 'Publish to /s/<slug> (Free plan includes 1 live slot).', sections: [{ heading: 'Slot recycling', body: 'Free accounts can host 1 live story at a time. Unpublish any live story to free the slot immediately.' }] },
      { slug: 'custom-domain', title: 'Custom domain', summary: 'Connect your own hostname via CNAME + TXT DNS verification (Pro).', proOnly: true, sections: [{ heading: 'DNS setup', body: 'Add your hostname in Settings -> Workspace -> Custom Domains, configure the CNAME & TXT records, and click Verify DNS.' }] },
      { slug: 'watermark-badge', title: 'The watermark badge', summary: 'Free published stories display a footer badge; Pro removes it.', proOnly: true, sections: [{ heading: 'Pro unlock', body: 'Upgrading to any Pro tier removes the Free plan footer badge automatically.' }] },
      { slug: 'gallery', title: 'The public template gallery', summary: 'Browse 151 live-rendered public templates without signing in.', sections: [{ heading: 'Live previews', body: 'Every template renders at /preview/template/<id> with zero login required.' }] },
      { slug: 'unpublish-and-republish', title: 'Unpublish, edit link & re-publish', summary: 'Return a live story to draft or change its slug.', sections: [{ heading: 'Instant unpublish', body: 'Click Unpublish inside the Publish modal or via MCP unpublish_story to take a story offline and free your live slot.' }] },
      { slug: 'embed-anywhere', title: 'Embed on any website', summary: 'Responsive iframe snippet and oEmbed auto-discovery.', sections: [{ heading: 'Embed formats', body: 'Copy the iframe snippet or oEmbed URL from the Publish modal or MCP get_story_embed.' }] },
      { slug: 'download-your-story', title: 'Download your story (.zip)', summary: 'Self-contained static export (Pro), with honest scroll-video handling.', proOnly: true, sections: [{ heading: '.zip trade-off', body: 'By default, scroll-video frame sets are omitted from .zip exports (falling back to a poster) to avoid multi-megabyte bundles; pass ?includeFrames=true to bundle all frames.' }] },
    ],
  },
  {
    slug: 'wordpress',
    icon: '🔌',
    name: 'WordPress',
    description: 'Embed stories in WordPress 6.6+ with the official plugin, block, oEmbed, or shortcode.',
    articles: [
      { slug: 'install-wp-plugin', title: 'Install the WordPress plugin', summary: 'Requires WordPress 6.6+ / PHP 7.4+ (included in integrations/wordpress-scrollytelling).', sections: [{ heading: 'Plugin package', body: 'Install scrollytelling.php from integrations/wordpress-scrollytelling/ to enable the /scrollytelling block, oEmbed provider, and [scrollytelling] shortcode.' }] },
      { slug: 'embed-in-wordpress', title: 'Embed a story in WordPress', summary: 'Block, bare-URL auto-embed, or [scrollytelling url="..." mode="inline" height="720"].', sections: [{ heading: 'Shortcode attributes', body: 'Supports url (required), mode (inline|card), height (200-4000, default 720), title, and thumbnail.' }] },
      { slug: 'inline-vs-card', title: 'Inline vs. card display', summary: 'Card mode avoids nested scroll traps inside long articles.', sections: [{ heading: 'Choosing a mode', body: 'Use mode="inline" to play directly in the post (with 720px sticky-safe iframe) or mode="card" for a poster + "View story" button.' }] },
      { slug: 'wp-api-key', title: 'Connect your account (API key)', summary: 'Create an stl_ API key in Settings -> Integrations -> Connect WordPress.', sections: [{ heading: 'Story picker', body: 'Paste your stl_ key into WordPress Settings -> Scrollytelling to unlock the in-editor story picker and site-wide defaults.' }] },
      { slug: 'wp-troubleshooting', title: 'WordPress troubleshooting', summary: 'Unverified external URLs fall back to a safe link card.', sections: [{ heading: 'Security check', body: 'Only verified story domains render inline iframes; unverified URLs safely render as link cards.' }] },
    ],
  },
  {
    slug: 'framer',
    icon: '🧱',
    name: 'Framer',
    description: 'Add your published stories to Framer sites via responsive iframe or card embeds.',
    articles: [
      { slug: 'add-to-framer', title: 'Add a story to Framer', summary: 'Paste your published /s/<slug> URL into a Framer Embed component with Inline or Card mode.', sections: [{ heading: 'Framer embedding', body: 'Copy the live URL or responsive iframe HTML from Publish & Export and drop it into Framer’s Embed block at 720px+ height.' }] },
    ],
  },
  {
    slug: 'shopify',
    icon: '🛍️',
    name: 'Shopify',
    description: 'Shoppable story pages, OS 2.0 theme app blocks, and Shopify invoice billing.',
    articles: [
      { slug: 'install-shopify', title: 'Install the Shopify app', summary: 'Connect your storefront from Settings -> Integrations -> Shopify.', sections: [{ heading: 'OS 2.0 compatible', body: 'Publishes as pages, blog articles, or theme app blocks without modifying theme files.' }] },
      { slug: 'shopify-store-pages', title: 'Create store pages with AI', summary: 'Use shopify-buybox and shopify-product-grid editor-only widgets.', sections: [{ heading: 'Shoppable widgets', body: 'Add Product Buy Box (variant selector + Add to cart) and Product Grid sections directly in the visual editor.' }] },
      { slug: 'shopify-publish', title: 'Publish to your store', summary: 'Portrait video crops on mobile + header/footer cart links.', sections: [{ heading: 'Mobile commerce', body: 'Video Background widgets support separate portraitVideoUrl assets for mobile shoppers.' }] },
      { slug: 'shopify-theme-block', title: 'Add a story block in theme editor', summary: 'Embed any published story inside Dawn / OS 2.0 sections.', sections: [{ heading: 'Theme blocks', body: 'Target your published story URL inside the storefront theme app block.' }] },
      { slug: 'shopify-billing', title: 'Billing through Shopify', summary: 'Subscriptions can be billed via Stripe or Shopify App Invoice.', sections: [{ heading: 'Billing channel model', body: 'Select Shopify App Invoice in Settings -> Billing to model Shopify-billed workspaces cleanly.' }] },
      { slug: 'shopify-troubleshooting', title: 'Shopify troubleshooting', summary: 'Editor-only Shopify widgets are blocked over MCP.', sections: [{ heading: 'Scope fence', body: 'shopify-buybox and shopify-product-grid require an editor/Shopify context and cannot be created via MCP.' }] },
    ],
  },
  {
    slug: 'managing-stories',
    icon: '📁',
    name: 'Managing stories',
    description: 'Your dashboard, duplicating stories, autosave, and version checkpoints.',
    articles: [
      { slug: 'the-dashboard', title: 'The dashboard', summary: 'Filter drafts and published stories under Your stories.', sections: [{ heading: 'Story actions', body: 'Open in Editor, Duplicate into a fresh draft, or view the live /s/<slug> URL.' }] },
      { slug: 'trash-and-delete', title: 'Unpublish & cleanup', summary: 'Safely unpublish live stories (MCP never deletes stories).', sections: [{ heading: 'Data safety', body: 'Unpublishing returns a live story to draft without losing version history.' }] },
      { slug: 'autosave', title: 'Autosave & version checkpoints', summary: 'Continuous debounced autosave plus manual named checkpoints.', sections: [{ heading: 'Restore anytime', body: 'Save named checkpoints under Story settings -> Version History and restore any snapshot in one click.' }] },
    ],
  },
  {
    slug: 'templates',
    icon: '📐',
    name: 'Templates',
    description: '151 templates across 30 categories—preview publicly or start a draft in one click.',
    articles: [
      { slug: 'browse-templates', title: 'Browse & use templates', summary: 'Filter all 151 templates by category, Public/Flagship, or search.', sections: [{ heading: 'No-login previews', body: 'Click Preview on any template to inspect its live render at /preview/template/<id> before signing in.' }] },
      { slug: 'save-as-template', title: 'Reuse stories & JSON configs', summary: 'Download any story as a portable .json config or duplicate it.', sections: [{ heading: 'Portable JSON', body: 'Export Page JSON from the Editor top menu and re-import it anytime.' }] },
      { slug: 'duplicate-story', title: 'Duplicate a story', summary: 'Clone any draft from the dashboard or editor menu.', sections: [{ heading: '1-click clone', body: 'Duplicating creates an independent draft with 0 credit spend.' }] },
    ],
  },
  {
    slug: 'analytics',
    icon: '📊',
    name: 'Analytics',
    description: 'Cookieless reader engagement metrics behind the FEATURE_ANALYTICS flag.',
    articles: [
      { slug: 'analytics-dashboard', title: 'The analytics dashboard', summary: 'View 24h, 7d, 30d, and 90d engagement windows.', sections: [{ heading: 'Feature flag honesty', body: 'The Analytics view explains tracked metrics (Visitors, Avg. Time, Scroll depth, Referrers, Devices, Leads) and activates full traffic capture only when FEATURE_ANALYTICS=true.' }] },
      { slug: 'per-story-analytics', title: 'Form submissions & per-story leads', summary: 'Inspect leads captured by the Form widget and export CSV.', sections: [{ heading: 'Lead capture', body: 'Every submission on a published story is stored in SQLite and exportable as CSV from Story settings.' }] },
      { slug: 'consent-analytics', title: 'How consent affects analytics', summary: 'Respects the built-in GDPR consent banner when enabled.', sections: [{ heading: 'Privacy first', body: 'Enable Cookie consent under Story settings to display a customizable GDPR consent popup.' }] },
    ],
  },
  {
    slug: 'team-workspaces',
    icon: '👥',
    name: 'Team & workspaces',
    description: 'Collaborate with shared workspaces, roles, and audit logs.',
    articles: [
      { slug: 'what-is-workspace', title: 'What is a workspace?', summary: 'Shared home for stories, credits, custom domains, and API keys.', sections: [{ heading: 'Scoped resources', body: 'Credits, stories, domains, and MCP connections belong to a workspace.' }] },
      { slug: 'create-workspace', title: 'Pro shared workspaces', summary: 'Pro unlocks unlimited users in shared workspaces.', proOnly: true, sections: [{ heading: 'Collaboration', body: 'Manage workspace name and members under Settings -> Workspace.' }] },
      { slug: 'invite-members', title: 'Invite members & roles', summary: 'Invite teammates as Editor, Viewer, or Admin.', proOnly: true, sections: [{ heading: 'Role access', body: 'Every destructive or admin action is logged in the Workspace Audit Log.' }] },
      { slug: 'audit-log', title: 'Human & agent audit log', summary: 'Full accountability across web, stl_ API keys, and MCP OAuth.', sections: [{ heading: 'Traceability', body: 'View every publish, unpublish, domain, member, and key event under Settings -> Workspace -> Audit Log.' }] },
    ],
  },
  {
    slug: 'account-billing',
    icon: '💳',
    name: 'Account & billing',
    description: 'Profile, Free/Pro/Hosting plans, immutable credit ledger, and boosters.',
    articles: [
      { slug: 'profile-preferences', title: 'Profile & preferences', summary: 'Display name, form notification toggle, and language.', sections: [{ heading: 'Preferences', body: 'Update profile preferences under Settings -> Preferences.' }] },
      { slug: 'plans', title: 'Plans (Free, Pro, Hosting)', summary: 'Free $0 (50 credits, 1 live story) · Pro $12/$29/$59 mo ($10/$24/$49 yr) · Hosting $49/yr.', sections: [{ heading: 'Single-axis Pro pricing', body: 'All Pro tiers include unlimited published stories, custom domains, watermark removal, .zip export, and teams; only monthly credits differ (250 / 1,000 / 3,000).' }] },
      { slug: 'credits-system', title: 'The credits system', summary: 'Immutable credit ledger with reserve-then-settle accounting.', sections: [{ heading: 'Zero surprise charges', body: 'AI generation reserves max 72 credits up front, settles exact usage (48-72), and refunds unused or failed sections automatically.' }] },
      { slug: 'credit-boosters', title: 'On-demand credit boosters', summary: 'The Spark (100 / $10), The Scene (250 / $20), The Sequel (500 / $35), The Epic (1,000 / $60).', sections: [{ heading: 'Stackable', body: 'Non-expiring boosters stack on top of monthly Pro allowances.' }] },
      { slug: 'mcp-coding-agents', title: 'MCP Server & OAuth 2.1 (Bonus Guide)', summary: 'Connect Claude Code, Cursor, or VS Code to /mcp using OAuth 2.1 + PKCE or stl_ API keys.', sections: [{ heading: '12 MCP Tools', body: 'Includes search_widgets, get_widget, render_widget, render_story, list_stories, get_story, get_story_embed, generate_story, create_story, update_story, publish_story, and unpublish_story. Read/render tools spend 0 credits.' }] },
    ],
  },
  {
    slug: 'troubleshooting',
    icon: '🛟',
    name: 'Troubleshooting & FAQ',
    description: 'Quick fixes for generation, media, iframes, credits, and performance.',
    articles: [
      { slug: 'stuck-or-failed', title: 'A story is stuck or failed to generate', summary: 'How resumable checkpoints and automatic credit refunds work.', sections: [{ heading: 'Automatic refunds', body: 'If generation fails mid-build, unbuilt sections are refunded automatically to your immutable credit ledger.' }] },
      { slug: 'media-didnt-appear', title: 'An AI image or video didn’t appear', summary: 'Check URI validity (https:// or data:) and inlineImages mode.', sections: [{ heading: 'Sandboxed previews', body: 'When embedding in sandboxed MCP previews, pass inlineImages: true so assets inline as deterministic 15-40 KB data URIs.' }] },
      { slug: 'section-empty-until-resize', title: 'Sticky sections inside 720px WordPress iframes', summary: 'Always use position: sticky inside .sc-runway, never position: fixed.', sections: [{ heading: 'Verify in Editor', body: 'Test inside the 720px iframe mode and verify up-scroll reversal using ?debug=1.' }] },
      { slug: 'ran-out-of-credits', title: 'I ran out of credits', summary: 'Manual editing, Playground, and MCP render tools remain 100% free.', sections: [{ heading: 'Upgrade or edit manually', body: 'You can keep editing, reordering, styling, and publishing manually at 0 credit cost, or upgrade under Settings -> Billing.' }] },
      { slug: 'browser-performance', title: 'Browser support & performance', summary: '4.73 KB shared scroll runtime, rAF coalescing, and reduced-motion mode.', sections: [{ heading: 'Zero scroll hijack', body: 'Continuous progress reads run exclusively inside requestAnimationFrame without blocking wheel or keyboard scrolling.' }] },
    ],
  },
];

export const START_HERE_CARDS = [
  { categorySlug: 'getting-started', articleSlug: 'what-is-scrollytelling', title: 'What is ScrollCraft?', subtitle: 'The 1-minute mental model.' },
  { categorySlug: 'getting-started', articleSlug: 'create-your-first-story', title: 'Create your first story', subtitle: 'From a prompt or a URL to a full draft.' },
  { categorySlug: 'getting-started', articleSlug: 'your-first-edit', title: 'Your first edit', subtitle: 'A quick win in two minutes.' },
  { categorySlug: 'editor', articleSlug: 'editor-tour', title: 'Editor tour', subtitle: 'Find your way around the editor.' },
  { categorySlug: 'publishing', articleSlug: 'publishing-overview', title: 'Publish your story', subtitle: 'Go live and share the link.' },
];

export const TOTAL_HELP_ARTICLES = HELP_CATEGORIES.reduce((acc, c) => acc + c.articles.length, 0);
