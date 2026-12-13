import type { DesignTokens, Page, PlaygroundWcfg, Story, Template, User, WidgetDefinition, WidgetInstance, Workspace } from '../core/types.ts';
import type { GenerationInput, ScenePlan, SourceDocument } from '../core/generation.ts';
import type { GenerationJob } from '../server/store.ts';
import type { PlanSpec } from '../core/pricing.ts';
import type { AiImageModel, WorkspaceMediaItem } from '../core/media.ts';

const TOKEN_KEY = 'scrollcraft_session_token';

export function getSessionToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setSessionToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(url: string, opts: RequestInit = {}): Promise<T> {
  const token = getSessionToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((opts.headers as Record<string, string>) ?? {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(url, { ...opts, headers });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(data.error || data.message || `HTTP ${res.status}`));
  }
  return data as T;
}

export function encodeWcfgBrowser(instance: WidgetInstance): string {
  const payload: PlaygroundWcfg = {
    type: instance.type,
    ...instance.props,
  };
  if (instance.theme) {
    payload.theme = {
      ...(instance.theme.accentColor ? { accent: instance.theme.accentColor } : {}),
      ...(instance.theme.backgroundColor ? { bg: instance.theme.backgroundColor } : {}),
      ...(instance.theme.textColor ? { text: instance.theme.textColor } : {}),
      ...(instance.theme.headingFont ? { headingFont: instance.theme.headingFont } : {}),
      ...(instance.theme.bodyFont ? { bodyFont: instance.theme.bodyFont } : {}),
    };
  }
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function decodeWcfgBrowser(encoded: string): WidgetInstance | null {
  try {
    const b64 = encoded.replaceAll('-', '+').replaceAll('_', '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const bin = atob(b64 + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as PlaygroundWcfg;
    const { type, theme, ...props } = parsed;
    return {
      schemaVersion: 1,
      type,
      props,
      ...(theme
        ? {
            theme: {
              ...(theme.accent ? { accentColor: theme.accent } : {}),
              ...(theme.bg ? { backgroundColor: theme.bg } : {}),
              ...(theme.text ? { textColor: theme.text } : {}),
              ...(theme.headingFont ? { headingFont: theme.headingFont } : {}),
              ...(theme.bodyFont ? { bodyFont: theme.bodyFont } : {}),
            },
          }
        : {}),
    };
  } catch {
    return null;
  }
}

export const api = {
  getWidgets: (wcfg?: string) =>
    apiFetch<{
      counts: { public: number; mcp: number; editorOnly: number; total: number };
      widgets: WidgetDefinition[];
      decodedWcfg: WidgetInstance | null;
    }>(`/api/widgets${wcfg ? `?wcfg=${encodeURIComponent(wcfg)}` : ''}`),

  renderWidget: (body: {
    instance: WidgetInstance;
    design?: DesignTokens;
    format?: 'html' | 'iframe';
    iframeHeight?: number;
    inlineImages?: boolean;
  }) => apiFetch<{ html: string; byteLength: number }>('/api/widgets/render', { method: 'POST', body: JSON.stringify(body) }),

  getTemplates: (category?: string) =>
    apiFetch<{
      total: number;
      categories: Array<{ name: string; slug: string; exampleFocus: string; accent: string }>;
      templates: Template[];
    }>(`/api/templates${category ? `?category=${encodeURIComponent(category)}` : ''}`),

  getSamples: () =>
    apiFetch<{
      samples: Array<{
        filename: string;
        title: string;
        kind: 'csv' | 'markdown' | 'json';
        description: string;
        byteSize: number;
        downloadUrl: string;
        content: string;
      }>;
    }>('/api/samples'),

  getPricing: () =>
    apiFetch<{
      plans: PlanSpec[];
      creditCosts: Record<string, number>;
      competitors: Array<{ slug: string; name: string; tagline: string; rows: Array<{ feature: string; us: string; them: string }> }>;
      disclosure: string;
    }>('/api/pricing'),

  me: () =>
    apiFetch<{
      user: User;
      workspace: Workspace;
      plan: PlanSpec;
      balance: number;
      featureFlags: { analytics: boolean };
    }>('/api/auth/me'),

  login: (email: string, password: string) =>
    apiFetch<{ token: string; user: User; workspace: Workspace; balance: number }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (email: string, name: string, password: string) =>
    apiFetch<{ token: string; user: User; workspace: Workspace; balance: number }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, name, password }),
    }),

  googleAuth: (email: string, name?: string) =>
    apiFetch<{ token: string; user: User; workspace: Workspace; balance: number }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ email, name }),
    }),

  listStories: () => apiFetch<{ stories: Story[] }>('/api/stories'),
  createStory: (body: { page?: Page; templateId?: string; wcfg?: string }) =>
    apiFetch<{ story: Story }>('/api/stories', { method: 'POST', body: JSON.stringify(body) }),
  getStory: (id: string) => apiFetch<{ story: Story; job: GenerationJob | null }>(`/api/stories/${id}`),
  updateStory: (id: string, page: Page, checkpointLabel?: string) =>
    apiFetch<{ story: Story }>(`/api/stories/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ page, checkpointLabel }),
    }),
  renderStory: (id: string, page?: Page, editorSelectedSectionId?: string, editorSelectedPart?: string) =>
    apiFetch<{ html: string }>(`/api/stories/${id}/render`, {
      method: 'POST',
      body: JSON.stringify({
        page,
        ...(editorSelectedSectionId !== undefined ? { editorSelectedSectionId } : {}),
        ...(editorSelectedPart !== undefined ? { editorSelectedPart } : {}),
      }),
    }),
  aiAction: (
    id: string,
    sectionId: string,
    action: 'rewrite' | 'shorten' | 'tone' | 'swap_image' | 'ai_spotlight' | 'custom_prompt',
    opts?: { tone?: string; prompt?: string; partPath?: string; modelId?: string },
  ) =>
    apiFetch<{ story: Story; balance: number; cost: number; modifiedPartPath?: string; generatedItem?: WorkspaceMediaItem }>(`/api/stories/${id}/ai-action`, {
      method: 'POST',
      body: JSON.stringify({ sectionId, action, ...(opts ?? {}) }),
    }),
  listMedia: () => apiFetch<{ items: WorkspaceMediaItem[]; models: AiImageModel[] }>('/api/media'),
  uploadMedia: (body: { filename: string; mimeType: string; dataUri: string }) =>
    apiFetch<{ item: WorkspaceMediaItem; items: WorkspaceMediaItem[] }>('/api/media/upload', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  generateMedia: (body: { prompt: string; modelId?: string; storyId?: string; accent?: string; bg?: string }) =>
    apiFetch<{ item: WorkspaceMediaItem; items: WorkspaceMediaItem[]; balance: number; cost: number }>('/api/media/generate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  duplicateStory: (id: string) =>
    apiFetch<{ story: Story }>(`/api/stories/${id}/duplicate`, { method: 'POST' }),
  listSubmissions: (id: string) =>
    apiFetch<{ submissions: Array<{ id: string; name: string; email: string; message: string; createdAt: string }> }>(
      `/api/stories/${id}/submissions`,
    ),
  publishStory: (id: string, slug?: string) =>
    apiFetch<{ story: Story; publicUrl: string }>(`/api/stories/${id}/publish`, {
      method: 'POST',
      body: JSON.stringify({ slug }),
    }),
  unpublishStory: (id: string) =>
    apiFetch<{ story: Story }>(`/api/stories/${id}/unpublish`, { method: 'POST' }),

  planGeneration: (input: GenerationInput, idempotencyKey?: string) =>
    apiFetch<{ job: GenerationJob & { sourceDoc?: SourceDocument; scenePlan?: ScenePlan }; balance: number }>(
      '/api/generate/plan',
      { method: 'POST', body: JSON.stringify({ input, idempotencyKey }) },
    ),
  buildGeneration: (jobId: string, scenePlan: ScenePlan) =>
    apiFetch<{ job: GenerationJob; story: Story; balance: number }>('/api/generate/build', {
      method: 'POST',
      body: JSON.stringify({ jobId, scenePlan }),
    }),

  getSettings: () => apiFetch<Record<string, unknown>>('/api/settings'),
  upgradePlan: (planId: string, interval: 'monthly' | 'yearly', channel: 'stripe' | 'shopify' = 'stripe') =>
    apiFetch<{ workspace: Workspace; balance: number }>('/api/billing/upgrade', {
      method: 'POST',
      body: JSON.stringify({ planId, interval, channel }),
    }),
  createApiKey: (name: string) =>
    apiFetch<{ rawKey: string; apiKey: { id: string; name: string; prefix: string } }>('/api/keys', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  revokeApiKey: (id: string) => apiFetch('/api/keys/' + id, { method: 'DELETE' }),
  revokeMcp: (id: string) => apiFetch('/api/mcp/connections/' + id, { method: 'DELETE' }),
  addDomain: (hostname: string) => apiFetch('/api/domains', { method: 'POST', body: JSON.stringify({ hostname }) }),
  verifyDomain: (id: string) => apiFetch(`/api/domains/${id}/verify`, { method: 'POST' }),
  removeDomain: (id: string) => apiFetch(`/api/domains/${id}`, { method: 'DELETE' }),
  addMember: (email: string, name: string, role: string) =>
    apiFetch('/api/team/members', { method: 'POST', body: JSON.stringify({ email, name, role }) }),
  removeMember: (userId: string) => apiFetch(`/api/team/members/${userId}`, { method: 'DELETE' }),
};
