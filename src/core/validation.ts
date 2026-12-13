import {
  CURRENT_WIDGET_SCHEMA_VERSION,
  type DesignTokens,
  type JsonSchemaProperty,
  type Page,
  type PlaygroundWcfg,
  type WidgetInstance,
  type WidgetType,
} from './types.ts';
import { getWidgetDefinition } from './widgets-catalog.ts';
import { DEFAULT_DESIGN_TOKENS, isValidHexColor, SUPPORTED_FONTS } from './theme.ts';

export type ValidationIssue = {
  field: string;
  code: string;
  message: string;
};

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; issues: ValidationIssue[] };

function isSafeUri(val: string): boolean {
  if (val === '') return true; // optional empty string unless required
  if (val.startsWith('https://') || val.startsWith('data:')) return true;
  if (val.startsWith('#')) return true; // allow anchor links when not image
  return false;
}

function isSafeImageUri(val: string): boolean {
  if (val === '') return true;
  if (val.startsWith('https://') || val.startsWith('data:')) return true;
  if ((val.startsWith('/app-assets/') || val.startsWith('/api/media/')) && !val.startsWith('//')) return true;
  return false;
}

function validatePropValue(
  field: string,
  value: unknown,
  spec: JsonSchemaProperty,
  issues: ValidationIssue[],
): void {
  if (value === undefined || value === null) return;

  if (spec.type === 'string') {
    if (typeof value !== 'string') {
      issues.push({ field, code: 'INVALID_TYPE', message: `Expected string for ${field}` });
      return;
    }
    if (spec.maxLength !== undefined && value.length > spec.maxLength) {
      issues.push({ field, code: 'MAX_LENGTH', message: `${field} exceeds maxLength ${spec.maxLength}` });
    }
    if (spec.enum && !spec.enum.includes(value)) {
      issues.push({ field, code: 'INVALID_ENUM', message: `${field} must be one of: ${spec.enum.join(', ')}` });
    }
    if (spec.format === 'uri') {
      const isImageField = field.toLowerCase().includes('image') || field.toLowerCase().includes('poster') || field.toLowerCase().includes('url');
      const ok = field.toLowerCase().includes('cta') || field.toLowerCase().includes('href')
        ? isSafeUri(value)
        : isImageField
          ? isSafeImageUri(value)
          : isSafeUri(value);
      if (!ok) {
        issues.push({
          field,
          code: 'INVALID_URI',
          message: `${field} must be a public https:// URL or data: URI`,
        });
      }
    }
    if (/<script[\s>]/i.test(value)) {
      issues.push({ field, code: 'RAW_HTML_REJECTED', message: `${field} cannot contain <script> tags` });
    }
    return;
  }

  if (spec.type === 'integer' || spec.type === 'number') {
    if (typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) {
      issues.push({ field, code: 'INVALID_TYPE', message: `Expected finite number for ${field}` });
      return;
    }
    if (spec.type === 'integer' && !Number.isInteger(value)) {
      issues.push({ field, code: 'INVALID_INTEGER', message: `Expected integer for ${field}` });
    }
    if (spec.minimum !== undefined && value < spec.minimum) {
      issues.push({ field, code: 'BELOW_MIN', message: `${field} must be >= ${spec.minimum}` });
    }
    if (spec.maximum !== undefined && value > spec.maximum) {
      issues.push({ field, code: 'ABOVE_MAX', message: `${field} must be <= ${spec.maximum}` });
    }
    return;
  }

  if (spec.type === 'boolean') {
    if (typeof value !== 'boolean') {
      issues.push({ field, code: 'INVALID_TYPE', message: `Expected boolean for ${field}` });
    }
    return;
  }

  if (spec.type === 'array') {
    if (!Array.isArray(value)) {
      issues.push({ field, code: 'INVALID_TYPE', message: `Expected array for ${field}` });
      return;
    }
    if (spec.minItems !== undefined && value.length < spec.minItems) {
      issues.push({ field, code: 'MIN_ITEMS', message: `${field} requires at least ${spec.minItems} items` });
    }
    if (spec.maxItems !== undefined && value.length > spec.maxItems) {
      issues.push({ field, code: 'MAX_ITEMS', message: `${field} allows at most ${spec.maxItems} items` });
    }
    if (spec.items) {
      value.forEach((item, idx) => {
        const itemPath = `${field}[${idx}]`;
        if (spec.items && 'properties' in spec.items && spec.items.type === 'object') {
          if (!item || typeof item !== 'object' || Array.isArray(item)) {
            issues.push({ field: itemPath, code: 'INVALID_TYPE', message: `Expected object at ${itemPath}` });
            return;
          }
          const rec = item as Record<string, unknown>;
          const reqKeys = spec.items.required ?? [];
          const itemProps = spec.items.properties ?? {};
          for (const reqKey of reqKeys) {
            if (rec[reqKey] === undefined || rec[reqKey] === null || rec[reqKey] === '') {
              issues.push({ field: `${itemPath}.${reqKey}`, code: 'REQUIRED', message: `Missing required field ${reqKey}` });
            }
          }
          for (const [subKey, subVal] of Object.entries(rec)) {
            const subSpec = itemProps[subKey];
            if (!subSpec) {
              issues.push({ field: `${itemPath}.${subKey}`, code: 'UNKNOWN_PROPERTY', message: `Unknown field ${subKey}` });
              continue;
            }
            validatePropValue(`${itemPath}.${subKey}`, subVal, subSpec, issues);
          }
        } else if (spec.items) {
          validatePropValue(itemPath, item, spec.items as JsonSchemaProperty, issues);
        }
      });
    }
  }
}

function isSafeCssColor(val: string): boolean {
  return val === 'transparent' || isValidHexColor(val) || /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/.test(val);
}

const SAFE_CSS_LEN_RE = /^(?:auto|none|inherit|normal|0|-?\d{1,4}(?:\.\d+)?(?:px|rem|em|%|vw|vh|ch)?)$/i;
const SAFE_POS_LEN_RE = /^(?:auto|none|inherit|normal|0|\d{1,4}(?:\.\d+)?(?:px|rem|em|%|vw|vh|ch)?)$/i;
const VALID_FONT_FAMILIES = new Set<string>(['inherit', ...SUPPORTED_FONTS]);
const VALID_FONT_WEIGHTS = new Set(['400', '500', '600', '700', '800']);
const VALID_TEXT_ALIGNS = new Set(['left', 'center', 'right', 'justify']);
const VALID_TEXT_TRANSFORMS = new Set(['none', 'capitalize', 'uppercase', 'lowercase']);
const VALID_TEXT_DECORATIONS = new Set(['none', 'underline', 'line-through', 'overline']);
const PART_KEY_RE = /^[a-zA-Z0-9_.\[\]-]{1,80}$/;

const NON_NEG_LEN_KEYS = new Set([
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'width',
  'maxWidth',
  'height',
  'lineHeight',
]);
const SIGNED_LEN_KEYS = new Set(['marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'letterSpacing']);

function validatePartStyles(rawPartStyles: unknown, issues: ValidationIssue[]): void {
  if (!rawPartStyles || typeof rawPartStyles !== 'object' || Array.isArray(rawPartStyles)) {
    issues.push({ field: 'partStyles', code: 'INVALID_TYPE', message: 'partStyles must be an object' });
    return;
  }
  const entries = Object.entries(rawPartStyles as Record<string, unknown>);
  if (entries.length > 64) {
    issues.push({ field: 'partStyles', code: 'MAX_ITEMS', message: 'partStyles supports at most 64 entries' });
  }
  for (const [partKey, rawStyle] of entries) {
    if (!PART_KEY_RE.test(partKey)) {
      issues.push({ field: `partStyles.${partKey}`, code: 'INVALID_PART_KEY', message: `Invalid partStyles key "${partKey}"` });
      continue;
    }
    if (!rawStyle || typeof rawStyle !== 'object' || Array.isArray(rawStyle)) {
      issues.push({ field: `partStyles.${partKey}`, code: 'INVALID_TYPE', message: `Expected style object at partStyles.${partKey}` });
      continue;
    }
    for (const [k, v] of Object.entries(rawStyle as Record<string, unknown>)) {
      if (v === undefined) continue;
      const path = `partStyles.${partKey}.${k}`;
      if (k === 'color' || k === 'backgroundColor' || k === 'borderColor') {
        if (typeof v !== 'string' || !isSafeCssColor(v)) {
          issues.push({ field: path, code: 'INVALID_COLOR', message: `${path} must be a valid hex, rgb/rgba color, or "transparent"` });
        }
      } else if (k === 'padding') {
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 160) {
          issues.push({ field: path, code: 'INVALID_NUMBER', message: `${path} must be a finite number between 0 and 160` });
        }
      } else if (k === 'fontSize' || k === 'borderRadius' || k === 'borderWidth') {
        const okNum = typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 160;
        const okStr = typeof v === 'string' && SAFE_POS_LEN_RE.test(v.trim());
        if (!okNum && !okStr) {
          issues.push({ field: path, code: 'INVALID_LENGTH', message: `${path} must be a non-negative number or CSS length` });
        }
      } else if (k === 'fontFamily') {
        if (typeof v !== 'string' || !VALID_FONT_FAMILIES.has(v)) {
          issues.push({ field: path, code: 'INVALID_ENUM', message: `${path} must be "inherit" or a supported font` });
        }
      } else if (k === 'fontWeight') {
        if (typeof v !== 'string' || !VALID_FONT_WEIGHTS.has(v)) {
          issues.push({ field: path, code: 'INVALID_ENUM', message: `${path} must be one of 400..800` });
        }
      } else if (k === 'fontStyle') {
        if (v !== 'normal' && v !== 'italic') {
          issues.push({ field: path, code: 'INVALID_ENUM', message: `${path} must be normal or italic` });
        }
      } else if (k === 'textAlign') {
        if (typeof v !== 'string' || !VALID_TEXT_ALIGNS.has(v)) {
          issues.push({ field: path, code: 'INVALID_ENUM', message: `${path} must be left, center, right, or justify` });
        }
      } else if (k === 'textTransform') {
        if (typeof v !== 'string' || !VALID_TEXT_TRANSFORMS.has(v)) {
          issues.push({ field: path, code: 'INVALID_ENUM', message: `${path} must be none, capitalize, uppercase, or lowercase` });
        }
      } else if (k === 'textDecoration') {
        if (typeof v !== 'string' || !VALID_TEXT_DECORATIONS.has(v)) {
          issues.push({ field: path, code: 'INVALID_ENUM', message: `${path} must be none, underline, line-through, or overline` });
        }
      } else if (NON_NEG_LEN_KEYS.has(k)) {
        if (typeof v !== 'string' || !SAFE_POS_LEN_RE.test(v.trim())) {
          issues.push({ field: path, code: 'INVALID_LENGTH', message: `${path} must be a valid non-negative CSS length` });
        }
      } else if (SIGNED_LEN_KEYS.has(k)) {
        if (typeof v !== 'string' || !SAFE_CSS_LEN_RE.test(v.trim())) {
          issues.push({ field: path, code: 'INVALID_LENGTH', message: `${path} must be a valid CSS length` });
        }
      } else {
        issues.push({ field: path, code: 'UNKNOWN_PROPERTY', message: `Unknown style property "${k}"` });
      }
    }
  }
}

export function migrateWidgetInstance(instance: WidgetInstance): WidgetInstance {
  const version = instance.schemaVersion ?? CURRENT_WIDGET_SCHEMA_VERSION;
  // Version 1 is canonical; future migrations switch on `version` deterministically.
  return {
    ...instance,
    schemaVersion: version,
    props: { ...instance.props },
  };
}

export function validateWidgetInstance(
  raw: WidgetInstance,
  opts: { mcpOnly?: boolean; mergeDefaults?: boolean } = {},
): ValidationResult<WidgetInstance> {
  const issues: ValidationIssue[] = [];
  if (!raw || typeof raw !== 'object') {
    return { ok: false, issues: [{ field: 'widget', code: 'INVALID_TYPE', message: 'Widget must be an object' }] };
  }

  const def = getWidgetDefinition(raw.type);
  if (!def) {
    return { ok: false, issues: [{ field: 'type', code: 'UNKNOWN_WIDGET', message: `Unknown widget type "${String(raw.type)}"` }] };
  }

  if (opts.mcpOnly && !def.mcpRenderable) {
    issues.push({
      field: 'type',
      code: 'MCP_FORBIDDEN_WIDGET',
      message: `Widget "${def.type}" is editor-only and cannot be rendered or created via MCP`,
    });
  }

  const migrated = migrateWidgetInstance(raw);
  const props: Record<string, unknown> = opts.mergeDefaults
    ? { ...def.defaultProps, ...migrated.props }
    : { ...migrated.props };

  if (raw.theme) {
    if (raw.theme.accentColor && !isValidHexColor(raw.theme.accentColor)) {
      issues.push({ field: 'theme.accentColor', code: 'INVALID_COLOR', message: 'accentColor must be hex (#rrggbb)' });
    }
    if (raw.theme.backgroundColor && !isValidHexColor(raw.theme.backgroundColor)) {
      issues.push({ field: 'theme.backgroundColor', code: 'INVALID_COLOR', message: 'backgroundColor must be hex (#rrggbb)' });
    }
    if (raw.theme.textColor && !isValidHexColor(raw.theme.textColor)) {
      issues.push({ field: 'theme.textColor', code: 'INVALID_COLOR', message: 'textColor must be hex (#rrggbb)' });
    }
  }
  if (raw.partStyles !== undefined) {
    validatePartStyles(raw.partStyles, issues);
  }

  const isStandaloneCustomImage = def.type === 'custom' && props.displayMode === 'image';
  for (const req of def.schema.required) {
    if (isStandaloneCustomImage && (req === 'heading' || req === 'body')) continue;
    const val = props[req];
    if (val === undefined || val === null || val === '') {
      issues.push({ field: `props.${req}`, code: 'REQUIRED', message: `Missing required prop "${req}"` });
    }
  }

  for (const [key, val] of Object.entries(props)) {
    const propSpec = def.schema.properties[key];
    if (!propSpec) {
      issues.push({
        field: `props.${key}`,
        code: 'UNKNOWN_PROPERTY',
        message: `Unknown prop "${key}" for widget "${def.type}"`,
      });
      continue;
    }
    validatePropValue(`props.${key}`, val, propSpec, issues);
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  return {
    ok: true,
    value: {
      schemaVersion: migrated.schemaVersion ?? def.schemaVersion,
      type: def.type,
      props,
      ...(raw.theme ? { theme: raw.theme } : {}),
      ...(raw.partStyles && Object.keys(raw.partStyles).length ? { partStyles: raw.partStyles } : {}),
    },
  };
}

export function validateDesignTokens(raw: Partial<DesignTokens> | undefined): ValidationResult<DesignTokens> {
  const merged: DesignTokens = { ...DEFAULT_DESIGN_TOKENS, ...(raw ?? {}) };
  const issues: ValidationIssue[] = [];
  if (!isValidHexColor(merged.accentColor)) {
    issues.push({ field: 'design.accentColor', code: 'INVALID_COLOR', message: 'Invalid accentColor hex' });
  }
  if (!isValidHexColor(merged.backgroundColor)) {
    issues.push({ field: 'design.backgroundColor', code: 'INVALID_COLOR', message: 'Invalid backgroundColor hex' });
  }
  if (!isValidHexColor(merged.textColor)) {
    issues.push({ field: 'design.textColor', code: 'INVALID_COLOR', message: 'Invalid textColor hex' });
  }
  if (!merged.headingFont || typeof merged.headingFont !== 'string') {
    issues.push({ field: 'design.headingFont', code: 'REQUIRED', message: 'headingFont is required' });
  }
  if (!merged.bodyFont || typeof merged.bodyFont !== 'string') {
    issues.push({ field: 'design.bodyFont', code: 'REQUIRED', message: 'bodyFont is required' });
  }
  return issues.length ? { ok: false, issues } : { ok: true, value: merged };
}

export function validatePage(
  page: Page,
  opts: { mcpOnly?: boolean; mergeDefaults?: boolean } = {},
): ValidationResult<Page> {
  const issues: ValidationIssue[] = [];
  if (!page || typeof page !== 'object') {
    return { ok: false, issues: [{ field: 'page', code: 'INVALID_TYPE', message: 'Page must be an object' }] };
  }
  if (!page.title || typeof page.title !== 'string') {
    issues.push({ field: 'title', code: 'REQUIRED', message: 'Page title is required' });
  }
  const designCheck = validateDesignTokens(page.design);
  if (!designCheck.ok) {
    issues.push(...designCheck.issues);
  }
  if (!Array.isArray(page.sections) || page.sections.length === 0) {
    issues.push({ field: 'sections', code: 'MIN_ITEMS', message: 'Page must have at least one section' });
  }

  const normalizedSections = (page.sections ?? []).map((sec, idx) => {
    const rawCheck = sec as unknown as Record<string, unknown>;
    if ('rawHtml' in rawCheck || 'html' in rawCheck) {
      issues.push({
        field: `sections[${idx}]`,
        code: 'RAW_HTML_REJECTED',
        message: 'Raw HTML sections are rejected; all sections must use structured widget schemas',
      });
    }
    const wRes = validateWidgetInstance(sec.widget, opts);
    if (!wRes.ok) {
      for (const issue of wRes.issues) {
        issues.push({ ...issue, field: `sections[${idx}].widget.${issue.field}` });
      }
      return sec;
    }
    return {
      ...sec,
      widget: wRes.value,
    };
  });

  if (issues.length > 0 || !designCheck.ok) {
    return { ok: false, issues };
  }

  return {
    ok: true,
    value: {
      ...page,
      design: designCheck.value,
      sections: normalizedSections,
    },
  };
}

/**
 * Base64url JSON codec for the verified `wcfg` URL parameter format:
 *   { type, ...props, theme: { accent, bg, text, headingFont?, bodyFont? } }
 */
export function encodeWcfg(instance: WidgetInstance): string {
  const payload: PlaygroundWcfg = {
    type: instance.type,
    ...instance.props,
  };
  if (instance.theme && (instance.theme.accentColor || instance.theme.backgroundColor || instance.theme.textColor || instance.theme.headingFont || instance.theme.bodyFont)) {
    payload.theme = {
      ...(instance.theme.accentColor ? { accent: instance.theme.accentColor } : {}),
      ...(instance.theme.backgroundColor ? { bg: instance.theme.backgroundColor } : {}),
      ...(instance.theme.textColor ? { text: instance.theme.textColor } : {}),
      ...(instance.theme.headingFont ? { headingFont: instance.theme.headingFont } : {}),
      ...(instance.theme.bodyFont ? { bodyFont: instance.theme.bodyFont } : {}),
    };
  }
  const json = JSON.stringify(payload);
  return Buffer.from(json, 'utf8').toString('base64url');
}

export function decodeWcfg(encoded: string): ValidationResult<WidgetInstance> {
  try {
    const json = Buffer.from(encoded, 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as PlaygroundWcfg;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
      return { ok: false, issues: [{ field: 'wcfg', code: 'INVALID_WCFG', message: 'Missing widget type in wcfg' }] };
    }
    const { type, theme, ...restProps } = parsed;
    const mappedTheme: Partial<DesignTokens> | undefined = theme
      ? {
          ...(theme.accent ? { accentColor: theme.accent } : {}),
          ...(theme.bg ? { backgroundColor: theme.bg } : {}),
          ...(theme.text ? { textColor: theme.text } : {}),
          ...(theme.headingFont ? { headingFont: theme.headingFont } : {}),
          ...(theme.bodyFont ? { bodyFont: theme.bodyFont } : {}),
        }
      : undefined;

    return validateWidgetInstance(
      {
        schemaVersion: CURRENT_WIDGET_SCHEMA_VERSION,
        type: type as WidgetType,
        props: restProps,
        ...(mappedTheme ? { theme: mappedTheme } : {}),
      },
      { mergeDefaults: true },
    );
  } catch (err) {
    return {
      ok: false,
      issues: [{ field: 'wcfg', code: 'DECODE_ERROR', message: err instanceof Error ? err.message : 'Invalid base64url JSON' }],
    };
  }
}
