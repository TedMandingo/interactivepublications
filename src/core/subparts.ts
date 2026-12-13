import type { PartStyle, WidgetInstance, WidgetJsonSchema } from './types.ts';

export type ParsedPartPath =
  | { kind: 'scalar'; field: string }
  | { kind: 'item'; arrayKey: string; index: number }
  | { kind: 'itemField'; arrayKey: string; index: number; field: string };

const ITEM_RE = /^([a-zA-Z0-9_]+)\[(\d+)\]$/;
const ITEM_FIELD_RE = /^([a-zA-Z0-9_]+)\[(\d+)\]\.([a-zA-Z0-9_]+)$/;

export function parsePartPath(partPath: string): ParsedPartPath | null {
  const mField = partPath.match(ITEM_FIELD_RE);
  if (mField) {
    return { kind: 'itemField', arrayKey: mField[1], index: Number(mField[2]), field: mField[3] };
  }
  const mItem = partPath.match(ITEM_RE);
  if (mItem) {
    return { kind: 'item', arrayKey: mItem[1], index: Number(mItem[2]) };
  }
  if (/^[a-zA-Z0-9_]+$/.test(partPath)) {
    return { kind: 'scalar', field: partPath };
  }
  return null;
}

export function getParentPartPath(partPath: string | null | undefined): string | null {
  if (!partPath) return null;
  const parsed = parsePartPath(partPath);
  if (parsed?.kind === 'itemField') {
    return `${parsed.arrayKey}[${parsed.index}]`;
  }
  return null;
}

const FIELD_LABELS: Record<string, string> = {
  heading: 'Heading',
  subheading: 'Subheading',
  kicker: 'Kicker',
  eyebrow: 'Eyebrow',
  byline: 'Byline',
  sentence: 'Sentence',
  body: 'Paragraph',
  takeaway: 'Takeaway',
  ctaLabel: 'Button',
  submitLabel: 'Submit button',
  imageUrl: 'Image',
  posterUrl: 'Poster image',
  title: 'Title',
  caption: 'Caption',
  label: 'Label',
  note: 'Note',
  question: 'Question',
  answer: 'Answer',
  date: 'Date',
  number: 'Number',
  tag: 'Tag',
  price: 'Price',
  productTitle: 'Product title',
  metricValue: 'Metric',
  metricLabel: 'Metric label',
  period: 'Period',
  annotation: 'Note',
};

const ARRAY_SINGULAR: Record<string, string> = {
  items: 'Item',
  cards: 'Card',
  slides: 'Slide',
  tiles: 'Tile',
  panels: 'Panel',
  steps: 'Step',
  events: 'Event',
  chapters: 'Chapter',
  paragraphs: 'Paragraph',
  points: 'Point',
  locations: 'Location',
  products: 'Product',
  data: 'Item',
  series: 'Series',
  periods: 'Period',
  rows: 'Row',
  variants: 'Variant',
};

export function formatPartLabel(partPath: string): string {
  const parsed = parsePartPath(partPath);
  if (!parsed) return partPath;
  if (parsed.kind === 'scalar') {
    return FIELD_LABELS[parsed.field] || parsed.field;
  }
  const singular = ARRAY_SINGULAR[parsed.arrayKey] || parsed.arrayKey;
  const base = `${singular} #${parsed.index + 1}`;
  if (parsed.kind === 'item') return base;
  return `${base} › ${FIELD_LABELS[parsed.field] || parsed.field}`;
}

export function getPartValue(props: Record<string, unknown>, partPath: string): unknown {
  const parsed = parsePartPath(partPath);
  if (!parsed) return undefined;
  if (parsed.kind === 'scalar') return props[parsed.field];
  const arr = Array.isArray(props[parsed.arrayKey]) ? (props[parsed.arrayKey] as unknown[]) : null;
  if (!arr || parsed.index < 0 || parsed.index >= arr.length) return undefined;
  if (parsed.kind === 'item') return arr[parsed.index];
  const item = arr[parsed.index];
  if (!item || typeof item !== 'object' || Array.isArray(item)) return undefined;
  return (item as Record<string, unknown>)[parsed.field];
}

export function setPartValue(
  props: Record<string, unknown>,
  partPath: string,
  newValue: unknown,
): Record<string, unknown> | null {
  const parsed = parsePartPath(partPath);
  if (!parsed) return null;
  if (parsed.kind === 'scalar') {
    return { ...props, [parsed.field]: newValue };
  }
  const arr = Array.isArray(props[parsed.arrayKey]) ? [...(props[parsed.arrayKey] as unknown[])] : null;
  if (!arr || parsed.index < 0 || parsed.index >= arr.length) return null;
  if (parsed.kind === 'item') {
    arr[parsed.index] = newValue;
    return { ...props, [parsed.arrayKey]: arr };
  }
  const item = arr[parsed.index];
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  arr[parsed.index] = { ...(item as Record<string, unknown>), [parsed.field]: newValue };
  return { ...props, [parsed.arrayKey]: arr };
}

function remapArrayPartStyles(
  partStyles: Record<string, PartStyle> | undefined,
  arrayKey: string,
  indexMap: (oldIndex: number) => number | null,
): Record<string, PartStyle> | undefined {
  if (!partStyles) return undefined;
  const prefix = `${arrayKey}[`;
  const next: Record<string, PartStyle> = {};
  for (const [key, val] of Object.entries(partStyles)) {
    if (!key.startsWith(prefix)) {
      next[key] = val;
      continue;
    }
    const rest = key.slice(prefix.length);
    const closeIdx = rest.indexOf(']');
    if (closeIdx === -1) {
      next[key] = val;
      continue;
    }
    const oldIndex = Number(rest.slice(0, closeIdx));
    if (!Number.isInteger(oldIndex)) {
      next[key] = val;
      continue;
    }
    const mappedIndex = indexMap(oldIndex);
    if (mappedIndex === null) continue;
    next[`${arrayKey}[${mappedIndex}]${rest.slice(closeIdx + 1)}`] = val;
  }
  return Object.keys(next).length ? next : undefined;
}

export function moveArrayPart(
  instance: WidgetInstance,
  arrayPartPath: string,
  direction: -1 | 1,
): { instance: WidgetInstance; nextPartPath: string } | null {
  const parsed = parsePartPath(arrayPartPath);
  if (!parsed || parsed.kind !== 'item') return null;
  const arr = Array.isArray(instance.props[parsed.arrayKey]) ? [...(instance.props[parsed.arrayKey] as unknown[])] : null;
  if (!arr) return null;
  const targetIdx = parsed.index + direction;
  if (parsed.index < 0 || parsed.index >= arr.length || targetIdx < 0 || targetIdx >= arr.length) return null;
  [arr[parsed.index], arr[targetIdx]] = [arr[targetIdx], arr[parsed.index]];

  const nextPartStyles = remapArrayPartStyles(instance.partStyles, parsed.arrayKey, (oldIdx) => {
    if (oldIdx === parsed.index) return targetIdx;
    if (oldIdx === targetIdx) return parsed.index;
    return oldIdx;
  });

  return {
    instance: {
      ...instance,
      props: { ...instance.props, [parsed.arrayKey]: arr },
      ...(nextPartStyles ? { partStyles: nextPartStyles } : { partStyles: undefined }),
    },
    nextPartPath: `${parsed.arrayKey}[${targetIdx}]`,
  };
}

export function reorderArrayPartRelative(
  instance: WidgetInstance,
  fromPart: string,
  targetPart: string,
  position: 'before' | 'after',
): { instance: WidgetInstance; nextPartPath: string } | null {
  const fromParsed = parsePartPath(fromPart);
  const tgtParsed = parsePartPath(targetPart);
  if (!fromParsed || !tgtParsed || fromParsed.kind !== 'item' || tgtParsed.kind !== 'item') return null;
  if (fromParsed.arrayKey !== tgtParsed.arrayKey || fromParsed.index === tgtParsed.index) return null;
  const arrayKey = fromParsed.arrayKey;
  const arr = Array.isArray(instance.props[arrayKey]) ? (instance.props[arrayKey] as unknown[]) : null;
  if (!arr || fromParsed.index < 0 || fromParsed.index >= arr.length || tgtParsed.index < 0 || tgtParsed.index >= arr.length) {
    return null;
  }

  const tagged = arr.map((val, origIdx) => ({ val, origIdx }));
  const [moved] = tagged.splice(fromParsed.index, 1);
  const newTargetPos = tagged.findIndex((x) => x.origIdx === tgtParsed.index);
  if (newTargetPos === -1) return null;
  const insertAt = position === 'before' ? newTargetPos : newTargetPos + 1;
  tagged.splice(insertAt, 0, moved);

  const unchanged = tagged.every((x, i) => x.origIdx === i);
  if (unchanged) return null;

  const reverseMap = new Map<number, number>();
  tagged.forEach((x, newIdx) => reverseMap.set(x.origIdx, newIdx));

  const nextPartStyles = remapArrayPartStyles(instance.partStyles, arrayKey, (oldIdx) => reverseMap.get(oldIdx) ?? null);
  const nextIndex = reverseMap.get(fromParsed.index) ?? insertAt;

  return {
    instance: {
      ...instance,
      props: { ...instance.props, [arrayKey]: tagged.map((x) => x.val) },
      ...(nextPartStyles ? { partStyles: nextPartStyles } : { partStyles: undefined }),
    },
    nextPartPath: `${arrayKey}[${nextIndex}]`,
  };
}

export function deleteArrayPart(
  instance: WidgetInstance,
  schema: WidgetJsonSchema,
  arrayPartPath: string,
): { instance?: WidgetInstance; error?: string } {
  const parsed = parsePartPath(arrayPartPath);
  if (!parsed || parsed.kind !== 'item') {
    return { error: 'Only list or card items can be deleted as an item.' };
  }
  const spec = schema.properties[parsed.arrayKey];
  const minItems = Math.max(1, spec?.minItems ?? 1);
  const arr = Array.isArray(instance.props[parsed.arrayKey]) ? (instance.props[parsed.arrayKey] as unknown[]) : null;
  if (!arr) return { error: 'List not found.' };
  if (arr.length <= minItems) {
    return { error: `At least ${minItems} item${minItems > 1 ? 's' : ''} required for ${spec?.title || parsed.arrayKey}.` };
  }
  const nextArr = arr.filter((_, i) => i !== parsed.index);
  const nextPartStyles = remapArrayPartStyles(instance.partStyles, parsed.arrayKey, (oldIdx) => {
    if (oldIdx === parsed.index) return null;
    return oldIdx > parsed.index ? oldIdx - 1 : oldIdx;
  });
  return {
    instance: {
      ...instance,
      props: { ...instance.props, [parsed.arrayKey]: nextArr },
      ...(nextPartStyles ? { partStyles: nextPartStyles } : { partStyles: undefined }),
    },
  };
}

export function findImageListProp(
  schema: WidgetJsonSchema,
): { arrayKey: string; title: string; maxItems: number; minItems: number; itemFields: Record<string, { title: string; format?: string }> } | null {
  for (const [key, spec] of Object.entries(schema.properties)) {
    if (spec.type === 'array' && spec.items && 'properties' in spec.items && spec.items.properties) {
      if ('imageUrl' in spec.items.properties) {
        const itemFields: Record<string, { title: string; format?: string }> = {};
        for (const [fk, fs] of Object.entries(spec.items.properties)) {
          itemFields[fk] = { title: fs.title, format: fs.format };
        }
        return {
          arrayKey: key,
          title: spec.title,
          maxItems: spec.maxItems ?? 24,
          minItems: spec.minItems ?? 1,
          itemFields,
        };
      }
    }
  }
  return null;
}

const COLOR_WORDS: Record<string, string> = {
  navy: '#1e3a8a',
  midnight: '#0f172a',
  gold: '#facc15',
  amber: '#f59e0b',
  yellow: '#eab308',
  blue: '#3b82f6',
  'brand blue': '#1c69d4',
  sky: '#38bdf8',
  cyan: '#06b6d4',
  indigo: '#6366f1',
  purple: '#a855f7',
  violet: '#8b5cf6',
  pink: '#ec4899',
  rose: '#f43f5e',
  coral: '#fb7185',
  red: '#ef4444',
  crimson: '#dc2626',
  maroon: '#881337',
  green: '#22c55e',
  emerald: '#10b981',
  teal: '#14b8a6',
  lime: '#84cc16',
  orange: '#f97316',
  white: '#ffffff',
  cream: '#fef3c7',
  beige: '#f5f5dc',
  black: '#09090b',
  muted: '#a1a1aa',
  slate: '#64748b',
  silver: '#cbd5e1',
  gray: '#9ca3af',
  grey: '#9ca3af',
  transparent: 'transparent',
};

export function detectColorFromPrompt(promptLower: string): string | undefined {
  const hexMatch = promptLower.match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/i);
  if (hexMatch) return hexMatch[0].toLowerCase();
  if (/\bbrand blue\b/i.test(promptLower)) return COLOR_WORDS['brand blue'];
  for (const [word, hex] of Object.entries(COLOR_WORDS)) {
    if (word.includes(' ')) continue;
    if (new RegExp(`\\b${word}\\b`, 'i').test(promptLower)) return hex;
  }
  return undefined;
}

export function isImagePartPath(partPath?: string | null): boolean {
  if (!partPath) return false;
  return (
    partPath.endsWith('imageUrl') ||
    partPath.endsWith('posterUrl') ||
    partPath.endsWith('backgroundUrl') ||
    partPath.endsWith('backgroundImageUrl')
  );
}

/**
 * Infers the target partPath (e.g. 'heading', 'subheading', 'ctaLabel', 'imageUrl', '__root__')
 * from a natural-language chat prompt when no sub-part is explicitly selected.
 */
export function inferTargetPartFromPrompt(instance: WidgetInstance, prompt: string): string | null {
  const lower = prompt.toLowerCase();
  const props = instance.props;
  if (
    instance.type === 'custom' &&
    props.displayMode === 'image' &&
    typeof props.imageUrl === 'string'
  ) {
    return 'imageUrl';
  }
  if (
    /\b(image|photo|picture|illustration|generate image|swap image|barista|latte|sunset|mountain)\b/.test(lower) &&
    typeof props.imageUrl === 'string'
  ) {
    return 'imageUrl';
  }
  if (/\b(headline|heading|h1|h2|title)\b/.test(lower)) {
    if (typeof props.heading === 'string') return 'heading';
    if (typeof props.sentence === 'string') return 'sentence';
    if (typeof props.productTitle === 'string') return 'productTitle';
  }
  if (/\b(subheading|subtitle|kicker|eyebrow|byline|takeaway)\b/.test(lower)) {
    if (typeof props.subheading === 'string') return 'subheading';
    if (typeof props.takeaway === 'string') return 'takeaway';
    if (typeof props.kicker === 'string') return 'kicker';
    if (typeof props.eyebrow === 'string') return 'eyebrow';
    if (typeof props.byline === 'string') return 'byline';
  }
  if (/\b(paragraph|paragraphs|body|copy|text)\b/.test(lower)) {
    if (Array.isArray(props.paragraphs) && props.paragraphs.length) return 'paragraphs[0]';
    if (typeof props.body === 'string') return 'body';
    if (typeof props.subheading === 'string') return 'subheading';
  }
  if (/\b(button|cta)\b/.test(lower)) {
    if (typeof props.ctaLabel === 'string') return 'ctaLabel';
    if (typeof props.submitLabel === 'string') return 'submitLabel';
  }
  if (/\b(background|card|box|container|section|border|corner|corners|radius)\b/.test(lower) || detectColorFromPrompt(lower)) {
    // If prompt says "change color to white" while only one headline exists or whole section selected, target heading if color word without container words, else __root__
    if (detectColorFromPrompt(lower) && typeof props.heading === 'string' && !/\b(background|bg|card|box|container|section|border)\b/.test(lower)) {
      return 'heading';
    }
    return '__root__';
  }
  return null;
}

export function applyPartAiPrompt(
  instance: WidgetInstance,
  partPath: string,
  action: 'rewrite' | 'shorten' | 'tone' | 'swap_image' | 'ai_spotlight' | 'custom_prompt',
  opts?: { tone?: string; prompt?: string },
): WidgetInstance {
  const next: WidgetInstance = structuredClone(instance);
  const prompt = (opts?.prompt || '').trim();
  const promptLower = prompt.toLowerCase();

  let didStyle = false;
  if (action === 'custom_prompt' && prompt) {
    const curStyle: PartStyle = { ...(next.partStyles?.[partPath] ?? {}) };
    const foundColor = detectColorFromPrompt(promptLower);
    if (foundColor) {
      if (/\b(background|bg|fill|box|card)\b/.test(promptLower) && !/\btext\b/.test(promptLower)) {
        curStyle.backgroundColor = foundColor;
      } else {
        curStyle.color = foundColor;
      }
      didStyle = true;
    }
    if (/\b(round|rounded|corner|corners|pill)\b/.test(promptLower)) {
      curStyle.borderRadius = /\bpill\b/.test(promptLower) ? 99 : 16;
      didStyle = true;
    }
    if (/\b(border|outline|stroke|frame)\b/.test(promptLower)) {
      curStyle.borderWidth = 1;
      curStyle.borderColor = curStyle.borderColor || 'rgba(255,255,255,0.28)';
      didStyle = true;
    }
    if (/\b(bold|heavy|strong)\b/.test(promptLower)) {
      curStyle.fontWeight = '800';
      didStyle = true;
    }
    if (/\bitalic\b/.test(promptLower)) {
      curStyle.fontStyle = 'italic';
      didStyle = true;
    }
    if (/\b(center|centered)\b/.test(promptLower)) {
      curStyle.textAlign = 'center';
      didStyle = true;
    }
    const basePx = typeof curStyle.fontSize === 'number'
      ? curStyle.fontSize
      : Number.parseFloat(String(curStyle.fontSize ?? '')) || 24;
    if (/\b(bigger|larger|increase size)\b/.test(promptLower)) {
      curStyle.fontSize = Math.min(96, basePx + 6);
      didStyle = true;
    } else if (/\b(smaller|compact|reduce size)\b/.test(promptLower)) {
      curStyle.fontSize = Math.max(12, basePx - 4);
      didStyle = true;
    }
    if (/\b(padding|space|spacious|breathing)\b/.test(promptLower)) {
      curStyle.padding = 16;
      didStyle = true;
    }
    if (didStyle) {
      next.partStyles = { ...(next.partStyles ?? {}), [partPath]: curStyle };
    }
  }

  const parsed = partPath === '__root__' ? null : parsePartPath(partPath);
  const currentVal = parsed ? getPartValue(next.props, partPath) : undefined;
  const shouldEditText = action !== 'custom_prompt' || (!didStyle && Boolean(prompt)) || /\b(rewrite|shorten|text|copy|rename|say|change text)\b/.test(promptLower);

  if (shouldEditText && parsed) {
    let targetPath = partPath;
    let textTarget = typeof currentVal === 'string' ? currentVal : undefined;
    if (textTarget === undefined && parsed.kind === 'item' && currentVal && typeof currentVal === 'object') {
      const rec = currentVal as Record<string, unknown>;
      const fallbackField = typeof rec.title === 'string' ? 'title' : typeof rec.question === 'string' ? 'question' : typeof rec.label === 'string' ? 'label' : typeof rec.body === 'string' ? 'body' : null;
      if (fallbackField) {
        targetPath = `${parsed.arrayKey}[${parsed.index}].${fallbackField}`;
        textTarget = String(rec[fallbackField]);
      }
    }
    if (textTarget !== undefined) {
      const updatedText =
        action === 'shorten'
          ? textTarget.split(/\s+/).slice(0, Math.max(3, Math.floor(textTarget.split(/\s+/).length * 0.6))).join(' ')
          : prompt
            ? `${textTarget} — ${prompt.slice(0, 60)}`
            : `${textTarget} (${opts?.tone || action})`;
      const nextProps = setPartValue(next.props, targetPath, updatedText);
      if (nextProps) next.props = nextProps;
    }
  }

  return next;
}
