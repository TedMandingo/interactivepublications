export type AiImageModel = {
  id: string;
  name: string;
  credits: number;
  badge?: 'PREMIUM';
  description: string;
};

export const DEFAULT_AI_IMAGE_MODEL_ID = 'gpt-image-2';

export const AI_IMAGE_MODELS: AiImageModel[] = [
  { id: 'gpt-image-2', name: 'GPT Image 2', credits: 4, description: 'Sharp everyday images, fast' },
  { id: 'gpt-image-2-hd', name: 'GPT Image 2 HD', credits: 16, badge: 'PREMIUM', description: 'Exceptional detail, precise text and logos' },
  { id: 'flux-2-pro', name: 'FLUX.2 Pro', credits: 6, badge: 'PREMIUM', description: 'Photoreal scenes with natural light' },
  { id: 'seedream-4-5', name: 'Seedream 4.5', credits: 6, badge: 'PREMIUM', description: '4K-class scene composition' },
  { id: 'nano-banana-pro', name: 'Nano Banana Pro', credits: 20, badge: 'PREMIUM', description: 'Flagship photorealistic model' },
  { id: 'flux-1-1-ultra', name: 'FLUX 1.1 Ultra', credits: 8, badge: 'PREMIUM', description: 'Ultra-high-resolution stills' },
];

export type WorkspaceMediaItem = {
  id: string;
  workspaceId: string;
  source: 'ai' | 'upload';
  title: string;
  prompt?: string;
  modelId?: string;
  creditsSpent: number;
  mimeType: string;
  url: string;
  createdAt: string;
};

export function getAiImageModel(modelId?: string): AiImageModel {
  return AI_IMAGE_MODELS.find((m) => m.id === modelId) ?? AI_IMAGE_MODELS[0];
}

function fnv1aHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function toBase64Utf8(str: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(str, 'utf8').toString('base64');
  }
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function escXml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Generates a deterministic studio SVG data URI tailored to the prompt's mood,
 * lighting, and subject hints so in-place AI image generation and regeneration
 * produce visibly distinct, offline-safe photography-style compositions.
 */
export function buildAiGeneratedImageSvg(
  prompt: string,
  opts: { accent?: string; bg?: string; modelName?: string; variation?: number } = {},
): string {
  const cleanPrompt = prompt.trim() || 'Editorial visual composition';
  const lower = cleanPrompt.toLowerCase();
  const seed = fnv1aHash(`${cleanPrompt}:${opts.modelName || ''}:${opts.variation ?? 0}`);

  const isWarmCoffee = /\b(coffee|espresso|latte|barista|roast|morning|warm|golden|amber|cafe|bean)\b/.test(lower);
  const isNature = /\b(mountain|forest|ocean|sea|sky|landscape|nordic|aurora|sunset|hill)\b/.test(lower);
  const isVehicle = /\b(car|sports car|road|street|architecture|building|studio)\b/.test(lower);

  const bgTop = isWarmCoffee ? '#261810' : isNature ? '#0d2233' : (opts.bg || '#111520');
  const bgBottom = isWarmCoffee ? '#5e351e' : isNature ? '#1e425e' : '#1d2538';
  const glowColor = isWarmCoffee ? '#f59e0b' : isNature ? '#38bdf8' : isVehicle ? '#fb7185' : (opts.accent || '#6366f1');
  const rimColor = isWarmCoffee ? '#fde68a' : '#e0f2fe';

  const bokeh: string[] = [];
  for (let i = 0; i < 16; i++) {
    const stepHash = fnv1aHash(`${seed}-${i}`);
    const cx = 80 + (stepHash % 1040);
    const cy = 60 + ((stepHash >>> 5) % 520);
    const r = 18 + ((stepHash >>> 11) % 72);
    const op = (((stepHash >>> 3) % 24) / 100 + 0.05).toFixed(2);
    bokeh.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${i % 2 === 0 ? glowColor : rimColor}" fill-opacity="${op}" />`);
  }

  let motif = '';
  if (isWarmCoffee) {
    motif = `
      <ellipse cx="600" cy="520" rx="235" ry="48" fill="#120b07" fill-opacity="0.55" />
      <ellipse cx="600" cy="485" rx="185" ry="42" fill="#e7ded4" />
      <path d="M445 360 Q455 505 600 505 Q745 505 755 360 Z" fill="#f5efe6" />
      <path d="M745 388 C805 385 812 455 745 460" fill="none" stroke="#f5efe6" stroke-width="20" stroke-linecap="round" />
      <ellipse cx="600" cy="360" rx="155" ry="38" fill="#7c4724" />
      <path d="M555 360 C570 335 630 335 645 360 C625 385 575 385 555 360 Z" fill="#f7ead9" fill-opacity="0.92" />
      <path d="M675 180 L765 305 L728 320 L650 205 Z" fill="#cbd5e1" fill-opacity="0.9" />
      <path d="M645 305 Q615 330 602 356" fill="none" stroke="#f7ead9" stroke-width="11" stroke-linecap="round" />
    `;
  } else if (isNature) {
    motif = `
      <circle cx="880" cy="210" r="95" fill="${glowColor}" fill-opacity="0.72" />
      <path d="M0 540 L260 310 L470 470 L720 250 L1020 490 L1200 370 L1200 720 L0 720 Z" fill="#0c1b29" fill-opacity="0.88" />
      <path d="M0 600 L330 430 L610 560 L920 390 L1200 520 L1200 720 L0 720 Z" fill="#09131d" />
    `;
  } else {
    motif = `
      <rect x="190" y="150" width="820" height="420" rx="28" fill="none" stroke="${rimColor}" stroke-opacity="0.22" stroke-width="2" />
      <circle cx="${460 + (seed % 280)}" cy="330" r="150" fill="${glowColor}" fill-opacity="0.34" />
      <path d="M220 510 L470 280 L670 430 L860 250 L1020 510 Z" fill="#ffffff" fill-opacity="0.14" />
    `;
  }

  const labelText = escXml(cleanPrompt.slice(0, 72));
  const modelText = escXml(opts.modelName || 'GPT Image 2');
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 720" width="1200" height="720">`,
    `<defs>`,
    `<linearGradient id="bg-${seed}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bgTop}"/><stop offset="100%" stop-color="${bgBottom}"/></linearGradient>`,
    `<radialGradient id="gl-${seed}" cx="0.6" cy="0.35" r="0.65"><stop offset="0%" stop-color="${glowColor}" stop-opacity="0.45"/><stop offset="100%" stop-color="${glowColor}" stop-opacity="0"/></radialGradient>`,
    `</defs>`,
    `<rect width="1200" height="720" fill="url(#bg-${seed})" />`,
    `<rect width="1200" height="720" fill="url(#gl-${seed})" />`,
    bokeh.join(''),
    motif,
    `<rect x="36" y="618" width="1128" height="68" rx="14" fill="#000000" fill-opacity="0.52" stroke="${glowColor}" stroke-opacity="0.35" />`,
    `<text x="60" y="651" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="600" fill="#ffffff">${labelText}</text>`,
    `<text x="60" y="674" font-family="ui-monospace, monospace" font-size="13" fill="#cbd5e1">AI generated · ${modelText} · #${seed.toString(16).slice(0, 6)}</text>`,
    `</svg>`,
  ].join('');

  return `data:image/svg+xml;base64,${toBase64Utf8(svg)}`;
}
