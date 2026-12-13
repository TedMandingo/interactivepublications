import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ApiKeyScope, BillingChannel, BillingInterval, Page, PlanId, WidgetInstance, WorkspaceRole } from '../core/types.ts';
import {
  EDITOR_ONLY_WIDGET_COUNT,
  getWidgetDefinition,
  MCP_WIDGET_COUNT,
  PUBLIC_WIDGET_COUNT,
  TOTAL_WIDGET_COUNT,
  WIDGET_DEFINITIONS,
} from '../core/widgets-catalog.ts';
import { COMPETITOR_MATRIX, CREDIT_COSTS, PRICING_PLANS } from '../core/pricing.ts';
import { DEFAULT_DESIGN_TOKENS } from '../core/theme.ts';
import { decodeWcfg, validateWidgetInstance } from '../core/validation.ts';
import { renderStory, renderWidget } from '../core/render/engine.ts';
import { buildDeterministicInlineImageUri, buildRocketFrameSvg } from '../core/render/assets.ts';
import { getTemplateById, TEMPLATE_CATEGORIES, TEMPLATES } from '../core/templates.ts';
import { DUMMY_ASSETS, getDummyAsset } from '../core/dummy-content.ts';
import { exportStoryToZip } from '../core/zip.ts';
import { applyPartAiPrompt, inferTargetPartFromPrompt, isImagePartPath, setPartValue } from '../core/subparts.ts';
import { AI_IMAGE_MODELS } from '../core/media.ts';
import { AppStore } from './store.ts';
import { handleMcpJsonRpc, TokenBucketRateLimiter, type McpAuthContext } from './mcp.ts';

function json(res: http.ServerResponse, status: number, body: unknown, extraHeaders: Record<string, string> = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(payload);
}

function html(res: http.ServerResponse, status: number, body: string) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
}

async function readBody(req: http.IncomingMessage, maxBytes = 2_000_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readJson<T = Record<string, unknown>>(req: http.IncomingMessage, maxBytes = 2_000_000): Promise<T> {
  const raw = await readBody(req, maxBytes);
  if (!raw.trim()) return {} as T;
  return JSON.parse(raw) as T;
}

export function createAppHandler(store: AppStore, opts: { distDir?: string; featureAnalytics?: boolean } = {}) {
  const mcpLimiter = new TokenBucketRateLimiter();
  const authLimiter = new TokenBucketRateLimiter();
  const anonRenderLimiter = new TokenBucketRateLimiter();
  const featureAnalytics = opts.featureAnalytics ?? process.env.FEATURE_ANALYTICS === 'true';

  const handler = async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;
    const method = (req.method || 'GET').toUpperCase();
    const baseUrl = `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host || 'localhost:3000'}`;
    const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1');

    // CORS headers for MCP / local dev
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const getAuth = (): { userId: string; workspaceId: string; via: 'web' | 'api_key' } | null => {
      const authHdr = req.headers.authorization || '';
      if (authHdr.startsWith('Bearer stl_')) {
        const resolved = store.resolveApiKey(authHdr.slice(7));
        if (!resolved) return null;
        return { userId: resolved.user.id, workspaceId: resolved.workspace.id, via: 'api_key' };
      }
      if (authHdr.startsWith('Bearer ')) {
        const s = store.verifySessionToken(authHdr.slice(7));
        if (s) return { ...s, via: 'web' };
      }
      const cookieHdr = req.headers.cookie || '';
      const match = cookieHdr.match(/sc_session=([^;]+)/);
      if (match) {
        const s = store.verifySessionToken(decodeURIComponent(match[1]));
        if (s) return { ...s, via: 'web' };
      }
      return null;
    };

    try {
      // ── 1. DETERMINISTIC SAMPLE ASSETS & 230-FRAME ROCKET SEQUENCE ──────────
      if (pathname.startsWith('/app-assets/widgets/rocket-v2/frames/')) {
        const file = pathname.split('/').pop() || '0001.jpg';
        const num = Math.max(0, (parseInt(file, 10) || 1) - 1);
        const svg = buildRocketFrameSvg(num, 230, '#6366f1', '#0b0b10');
        res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' });
        res.end(svg);
        return;
      }

      if (pathname.startsWith('/app-assets/samples/')) {
        const name = pathname.split('/').pop() || 'sample-1.svg';
        const dataUri = buildDeterministicInlineImageUri(
          `https://images.scrollcraft.local/${name}`,
          '#6366f1',
          '#0b0b10',
          name.replace(/\.svg$/i, ''),
        );
        const svg = Buffer.from(dataUri.replace(/^data:image\/svg\+xml;base64,/, ''), 'base64').toString('utf8');
        res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' });
        res.end(svg);
        return;
      }

      const mediaFileMatch = pathname.match(/^\/api\/media\/([^/]+)\/file$/);
      if (mediaFileMatch && method === 'GET') {
        const file = store.getWorkspaceMediaFile(mediaFileMatch[1]);
        if (!file) {
          json(res, 404, { error: 'MEDIA_NOT_FOUND' });
          return;
        }
        res.writeHead(200, { 'Content-Type': file.mimeType, 'Cache-Control': 'public, max-age=86400' });
        res.end(file.buffer);
        return;
      }

      // ── 2. OAUTH 2.1 DISCOVERY, PKCE, DCR & MCP GATEWAY ─────────────────────
      if (pathname === '/.well-known/oauth-protected-resource') {
        json(res, 200, {
          resource: `${baseUrl}/mcp`,
          authorization_servers: [baseUrl],
          scopes_supported: ['read', 'stories:write'],
          bearer_methods_supported: ['header'],
        });
        return;
      }

      if (pathname === '/.well-known/oauth-authorization-server') {
        json(res, 200, {
          issuer: baseUrl,
          authorization_endpoint: `${baseUrl}/oauth/authorize`,
          token_endpoint: `${baseUrl}/oauth/token`,
          registration_endpoint: `${baseUrl}/oauth/register`,
          response_types_supported: ['code'],
          grant_types_supported: ['authorization_code', 'refresh_token'],
          code_challenge_methods_supported: ['S256'],
          scopes_supported: ['read', 'stories:write'],
        });
        return;
      }

      if (pathname === '/oauth/register' && method === 'POST') {
        if (!authLimiter.allow(`reg:${clientIp}`, 30)) {
          json(res, 429, { error: 'rate_limit_exceeded' });
          return;
        }
        const body = await readJson<{ client_name?: string; redirect_uris?: string[]; scope?: string }>(req);
        const scopes = (body.scope ? body.scope.split(/\s+/) : ['read', 'stories:write']) as ApiKeyScope[];
        const client = store.registerOAuthClient(
          body.client_name || 'MCP Agent Client',
          Array.isArray(body.redirect_uris) ? body.redirect_uris : ['http://127.0.0.1/callback'],
          scopes,
        );
        json(res, 201, {
          client_id: client.clientId,
          client_name: client.clientName,
          redirect_uris: client.redirectUris,
          grant_types: ['authorization_code', 'refresh_token'],
          token_endpoint_auth_method: 'none',
        });
        return;
      }

      if (pathname === '/oauth/authorize' && (method === 'POST' || method === 'GET')) {
        if (!authLimiter.allow(`auth:${clientIp}`, 30)) {
          json(res, 429, { error: 'rate_limit_exceeded' });
          return;
        }
        const auth = getAuth();
        if (!auth) {
          json(res, 401, { error: 'login_required' });
          return;
        }
        const params =
          method === 'POST'
            ? await readJson<Record<string, string>>(req)
            : Object.fromEntries(reqUrl.searchParams.entries());
        const clientId = params.client_id || '';
        const redirectUri = params.redirect_uri || '';
        const codeChallenge = params.code_challenge || '';
        const scopes = (params.scope ? params.scope.split(/\s+/) : ['read', 'stories:write']) as ApiKeyScope[];
        const client = store.getOAuthClient(clientId);
        if (!client) {
          json(res, 400, { error: 'invalid_client' });
          return;
        }
        const code = store.createOAuthCode({
          clientId,
          userId: auth.userId,
          workspaceId: auth.workspaceId,
          redirectUri,
          codeChallenge,
          scopes,
        });
        json(res, 200, { code, state: params.state || null, redirect_uri: redirectUri });
        return;
      }

      if (pathname === '/oauth/token' && method === 'POST') {
        if (!authLimiter.allow(`tok:${clientIp}`, 30)) {
          json(res, 429, { error: 'rate_limit_exceeded' });
          return;
        }
        const body = await readJson<Record<string, string>>(req);
        if (body.grant_type === 'refresh_token') {
          try {
            const refreshed = store.refreshOAuthToken(body.refresh_token || '');
            json(res, 200, {
              access_token: refreshed.accessToken,
              refresh_token: refreshed.refreshToken,
              token_type: 'Bearer',
              expires_in: refreshed.expiresIn,
            });
          } catch {
            json(res, 401, { error: 'invalid_grant' });
          }
          return;
        }
        try {
          const tok = store.exchangeOAuthCode({
            code: body.code || '',
            clientId: body.client_id || '',
            redirectUri: body.redirect_uri || '',
            codeVerifier: body.code_verifier || '',
          });
          json(res, 200, {
            access_token: tok.accessToken,
            refresh_token: tok.refreshToken,
            token_type: 'Bearer',
            expires_in: tok.expiresIn,
            scope: tok.scope,
          });
        } catch (err) {
          json(res, 400, { error: 'invalid_grant', error_description: err instanceof Error ? err.message : 'bad code' });
        }
        return;
      }

      if (pathname === '/mcp') {
        if (method !== 'POST') {
          json(res, 405, { error: 'Method Not Allowed. Streamable HTTP MCP requires POST.' });
          return;
        }
        const hdr = req.headers.authorization || '';
        const token = hdr.startsWith('Bearer ') ? hdr.slice(7).trim() : '';
        if (!token) {
          json(res, 401, { error: 'unauthorized', message: 'Missing Bearer token or stl_ API key' });
          return;
        }
        const resolved = store.resolveMcpToken(token);
        if ('errorCode' in resolved) {
          const status = resolved.errorCode === 'REVOKED' ? 403 : 401;
          json(res, status, { error: resolved.errorCode.toLowerCase() });
          return;
        }
        if (!mcpLimiter.allow(`mcp:${resolved.connectionId}`, 120)) {
          json(res, 429, { error: 'rate_limit_exceeded', limit: '120 calls/min' });
          return;
        }
        const rpcBody = await readJson<Record<string, unknown>>(req);
        const authCtx: McpAuthContext = {
          userId: resolved.user.id,
          workspaceId: resolved.workspace.id,
          scopes: resolved.scopes,
          connectionId: resolved.connectionId,
          via: token.startsWith('stl_') ? 'api_key' : 'mcp_oauth',
        };
        const response = await handleMcpJsonRpc(store, authCtx, rpcBody, baseUrl);
        json(res, 200, response);
        return;
      }

      // ── 3. PUBLIC PLAYGROUND, TEMPLATES, PUBLISHED STORIES, OEMBED, SEO ─────
      if (pathname === '/api/health' && method === 'GET') {
        json(res, 200, {
          ok: true,
          counts: {
            publicWidgets: PUBLIC_WIDGET_COUNT,
            mcpWidgets: MCP_WIDGET_COUNT,
            editorOnlyWidgets: EDITOR_ONLY_WIDGET_COUNT,
            totalWidgets: TOTAL_WIDGET_COUNT,
            templates: TEMPLATES.length,
            categories: TEMPLATE_CATEGORIES.length,
          },
          featureFlags: { analytics: featureAnalytics },
        });
        return;
      }

      if (pathname === '/api/pricing' && method === 'GET') {
        json(res, 200, {
          plans: Object.values(PRICING_PLANS),
          creditCosts: CREDIT_COSTS,
          competitors: COMPETITOR_MATRIX,
          disclosure: 'Comparison table maintained by ScrollCraft based on public product documentation as of 2026.',
        });
        return;
      }

      if (pathname === '/api/widgets' && method === 'GET') {
        const wcfg = reqUrl.searchParams.get('wcfg');
        const decoded = wcfg ? decodeWcfg(wcfg) : null;
        json(res, 200, {
          counts: {
            public: PUBLIC_WIDGET_COUNT,
            mcp: MCP_WIDGET_COUNT,
            editorOnly: EDITOR_ONLY_WIDGET_COUNT,
            total: TOTAL_WIDGET_COUNT,
          },
          widgets: WIDGET_DEFINITIONS,
          decodedWcfg: decoded?.ok ? decoded.value : null,
        });
        return;
      }

      if (pathname === '/api/widgets/render' && method === 'POST') {
        if (!anonRenderLimiter.allow(`render:${clientIp}`, 120)) {
          json(res, 429, { error: 'Rate limit exceeded for anonymous widget renders' });
          return;
        }
        const body = await readJson<{
          instance: WidgetInstance;
          design?: typeof DEFAULT_DESIGN_TOKENS;
          format?: 'html' | 'iframe';
          iframeHeight?: number;
          inlineImages?: boolean;
        }>(req);
        const check = validateWidgetInstance(body.instance, { mergeDefaults: true });
        if (!check.ok) {
          json(res, 400, { error: 'VALIDATION_ERROR', issues: check.issues });
          return;
        }
        const rendered = renderWidget(check.value, body.design ?? DEFAULT_DESIGN_TOKENS, {
          format: body.format,
          iframeHeight: body.iframeHeight,
          inlineImages: body.inlineImages,
        });
        json(res, 200, { html: rendered, byteLength: Buffer.byteLength(rendered, 'utf8') });
        return;
      }

      if (pathname === '/api/samples' && method === 'GET') {
        json(res, 200, {
          samples: DUMMY_ASSETS.map((a) => ({
            filename: a.filename,
            title: a.title,
            kind: a.kind,
            description: a.description,
            byteSize: Buffer.byteLength(a.content, 'utf8'),
            downloadUrl: `/api/samples/${encodeURIComponent(a.filename)}`,
            content: a.content,
          })),
        });
        return;
      }

      if (pathname.startsWith('/api/samples/') && method === 'GET') {
        const filename = decodeURIComponent(pathname.slice('/api/samples/'.length));
        const asset = getDummyAsset(filename);
        if (!asset) {
          json(res, 404, { error: 'SAMPLE_NOT_FOUND' });
          return;
        }
        res.writeHead(200, {
          'Content-Type': asset.mimeType,
          'Content-Disposition': `attachment; filename="${asset.filename}"`,
        });
        res.end(asset.content);
        return;
      }

      if (pathname === '/api/templates' && method === 'GET') {
        const cat = reqUrl.searchParams.get('category');
        const list = cat ? TEMPLATES.filter((t) => t.categorySlug === cat) : TEMPLATES;
        json(res, 200, {
          total: TEMPLATES.length,
          categories: TEMPLATE_CATEGORIES,
          templates: list,
        });
        return;
      }

      if (
        ((pathname.startsWith('/templates/') && pathname.endsWith('/preview')) ||
          pathname.startsWith('/preview/template/')) &&
        method === 'GET'
      ) {
        const tplId = pathname.startsWith('/preview/template/')
          ? pathname.slice('/preview/template/'.length).replace(/\/+$/, '')
          : pathname.split('/')[2];
        const tpl = getTemplateById(tplId);
        if (!tpl) {
          html(res, 404, '<h1>Template not found</h1>');
          return;
        }
        html(res, 200, renderStory(tpl.page, { canonicalUrl: `${baseUrl}${pathname}` }));
        return;
      }

      if (pathname === '/oembed' && method === 'GET') {
        const targetUrl = reqUrl.searchParams.get('url') || '';
        const slugMatch = targetUrl.match(/\/s\/([a-z0-9-]+)(?:$|\?|#)/i);
        const story = slugMatch ? store.getStoryBySlug(slugMatch[1]) : null;
        if (!story) {
          json(res, 404, { error: 'Story not found for oEmbed URL' });
          return;
        }
        const maxWidth = Number(reqUrl.searchParams.get('maxwidth') || 960);
        const maxHeight = Math.max(200, Math.min(4000, Number(reqUrl.searchParams.get('maxheight') || 720)));
        const canonical = `${baseUrl}/s/${story.slug}`;
        json(res, 200, {
          version: '1.0',
          type: 'rich',
          provider_name: 'ScrollCraft',
          provider_url: baseUrl,
          title: story.publishedSnapshot?.pageTitle ?? story.page.title,
          width: maxWidth,
          height: maxHeight,
          html: `<iframe src="${canonical}" title="${story.page.title.replaceAll('"', '&quot;')}" style="width:100%;height:${maxHeight}px;border:0;border-radius:12px;" loading="lazy" allowfullscreen></iframe>`,
        });
        return;
      }

      if (pathname.startsWith('/s/') && method === 'GET') {
        const slug = pathname.slice(3).replace(/\/+$/, '');
        const story = store.getStoryBySlug(slug);
        if (!story || !story.publishedSnapshot) {
          html(res, 404, '<h1>Published story not found</h1>');
          return;
        }
        html(res, 200, story.publishedSnapshot.html);
        return;
      }

      if (pathname.startsWith('/preview/') && method === 'GET') {
        const storyId = pathname.slice('/preview/'.length).replace(/\/+$/, '');
        const story = store.getStoryById(storyId);
        if (!story) {
          html(res, 404, '<h1>Draft not found</h1>');
          return;
        }
        html(res, 200, renderStory(story.page, { storyId: story.id }));
        return;
      }

      if (pathname === '/sitemap.xml' && method === 'GET') {
        const urls = [
          `${baseUrl}/`,
          `${baseUrl}/widgets`,
          `${baseUrl}/templates`,
          ...TEMPLATE_CATEGORIES.map((c) => `${baseUrl}/tools/${c.slug}-maker/`),
          ...COMPETITOR_MATRIX.map((c) => `${baseUrl}/vs/${c.slug}`),
        ];
        const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
          .map((u) => `  <url><loc>${u}</loc></url>`)
          .join('\n')}\n</urlset>`;
        res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8' });
        res.end(xml);
        return;
      }

      if (pathname === '/robots.txt' && method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(`User-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml\n`);
        return;
      }

      // ── 4. AUTH ROUTES ──────────────────────────────────────────────────────
      if (pathname === '/api/auth/register' && method === 'POST') {
        if (!authLimiter.allow(`signup:${clientIp}`, 30)) {
          json(res, 429, { error: 'Too many auth attempts' });
          return;
        }
        const body = await readJson<{ email: string; name: string; password?: string }>(req);
        if (!body.email || !body.name) {
          json(res, 400, { error: 'email and name are required' });
          return;
        }
        if (store.getUserByEmail(body.email)) {
          json(res, 409, { error: 'Account already exists with that email' });
          return;
        }
        const { user, workspace } = store.createUserWithWorkspace({
          email: body.email,
          name: body.name,
          password: body.password || 'demo-password-123',
        });
        const token = store.signSessionToken(user.id, workspace.id);
        json(
          res,
          201,
          { token, user, workspace, balance: store.getCreditBalance(workspace.id) },
          { 'Set-Cookie': `sc_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax` },
        );
        return;
      }

      if (pathname === '/api/auth/login' && method === 'POST') {
        if (!authLimiter.allow(`login:${clientIp}`, 30)) {
          json(res, 429, { error: 'Too many auth attempts' });
          return;
        }
        const body = await readJson<{ email: string; password: string }>(req);
        const user = store.getUserByEmail(body.email || '');
        if (!user || !user.passwordHash || !store.verifyPassword(body.password || '', user.passwordHash)) {
          json(res, 401, { error: 'Invalid email or password' });
          return;
        }
        const workspace = store.getPrimaryWorkspaceForUser(user.id)!;
        const token = store.signSessionToken(user.id, workspace.id);
        json(
          res,
          200,
          { token, user, workspace, balance: store.getCreditBalance(workspace.id) },
          { 'Set-Cookie': `sc_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax` },
        );
        return;
      }

      if (pathname === '/api/auth/google' && method === 'POST') {
        const body = await readJson<{ email: string; name?: string }>(req);
        const email = (body.email || 'creator@scrollcraft.app').toLowerCase();
        let user = store.getUserByEmail(email);
        let workspace = user ? store.getPrimaryWorkspaceForUser(user.id) : null;
        if (!user) {
          const created = store.createUserWithWorkspace({
            email,
            name: body.name || email.split('@')[0],
            emailVerified: true,
          });
          user = { ...created.user, passwordHash: null };
          workspace = created.workspace;
        }
        const token = store.signSessionToken(user.id, workspace!.id);
        json(
          res,
          200,
          { token, user, workspace, balance: store.getCreditBalance(workspace!.id) },
          { 'Set-Cookie': `sc_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax` },
        );
        return;
      }

      if (pathname === '/api/forms/submit' && method === 'POST') {
        const body = await readJson<{ storyId: string; name: string; email: string; message?: string }>(req);
        const sub = store.submitStoryForm(body.storyId, body.name, body.email, body.message || '');
        json(res, 201, { ok: true, submission: sub });
        return;
      }

      // ── 5. AUTHENTICATED APP ROUTES ─────────────────────────────────────────
      if (pathname.startsWith('/api/')) {
        const auth = getAuth();
        if (!auth) {
          json(res, 401, { error: 'AUTH_REQUIRED', message: 'Sign in required' });
          return;
        }
        const user = store.getUserById(auth.userId)!;
        const workspace = store.getWorkspaceById(auth.workspaceId)!;

        if ((pathname === '/api/auth/me' || pathname === '/api/authentication/me') && method === 'GET') {
          json(res, 200, {
            user,
            workspace,
            plan: PRICING_PLANS[workspace.planId],
            balance: store.getCreditBalance(workspace.id),
            featureFlags: { analytics: featureAnalytics },
          });
          return;
        }

        if (pathname === '/api/stories' && method === 'GET') {
          json(res, 200, { stories: store.listStories(workspace.id) });
          return;
        }

        if (pathname === '/api/stories' && method === 'POST') {
          const body = await readJson<{ page?: Page; templateId?: string; wcfg?: string }>(req);
          let page: Page | undefined = body.page;
          if (!page && body.templateId) {
            page = structuredClone(getTemplateById(body.templateId)?.page);
          }
          if (!page && body.wcfg) {
            const dec = decodeWcfg(body.wcfg);
            if (dec.ok) {
              const def = getWidgetDefinition(dec.value.type);
              page = {
                title: String(dec.value.props.heading || def?.name || 'Playground Story'),
                design: { ...DEFAULT_DESIGN_TOKENS, ...(dec.value.theme ?? {}) },
                sections: [{ id: 'sec-1', origin: 'manual', widget: dec.value }],
              };
            }
          }
          if (!page) {
            page = structuredClone(TEMPLATES[0].page);
          }
          const story = store.createStory({
            workspaceId: workspace.id,
            userId: user.id,
            origin: body.templateId ? 'template' : 'editor',
            page,
          });
          json(res, 201, { story });
          return;
        }

        const storyMatch = pathname.match(/^\/api\/stories\/([^/]+)(?:\/(.+))?$/);
        if (storyMatch) {
          const storyId = storyMatch[1];
          const sub = storyMatch[2] || '';
          const story = store.getStoryById(storyId);
          if (!story || story.workspaceId !== workspace.id) {
            json(res, 404, { error: 'STORY_NOT_FOUND' });
            return;
          }

          if (!sub && method === 'GET') {
            json(res, 200, { story, job: store.getJobByStoryId(storyId) });
            return;
          }

          if (!sub && method === 'PUT') {
            const body = await readJson<{ page: Page; checkpointLabel?: string }>(req);
            const updated = store.updateStory({
              storyId,
              userId: user.id,
              page: body.page,
              checkpointLabel: body.checkpointLabel,
            });
            json(res, 200, { story: updated });
            return;
          }

          if (sub === 'render' && method === 'POST') {
            const body = await readJson<{ page?: Page; editorSelectedSectionId?: string; editorSelectedPart?: string }>(req);
            const targetPage = body.page ?? story.page;
            const rendered = renderStory(targetPage, {
              storyId: story.id,
              watermark: !PRICING_PLANS[workspace.planId].watermarkRemoved,
              ...(body.editorSelectedSectionId !== undefined
                ? { editorSelectedSectionId: body.editorSelectedSectionId }
                : {}),
              ...(body.editorSelectedPart !== undefined
                ? { editorSelectedPart: body.editorSelectedPart }
                : {}),
            });
            json(res, 200, { html: rendered });
            return;
          }

          if (sub === 'duplicate' && method === 'POST') {
            const copyPage: Page = structuredClone(story.page);
            copyPage.title = `${copyPage.title} (Copy)`;
            const dup = store.createStory({
              workspaceId: workspace.id,
              userId: user.id,
              origin: 'editor',
              page: copyPage,
            });
            json(res, 201, { story: dup });
            return;
          }

          if (sub === 'ai-action' && method === 'POST') {
            const body = await readJson<{
              sectionId: string;
              action: 'rewrite' | 'shorten' | 'tone' | 'swap_image' | 'ai_spotlight' | 'custom_prompt';
              tone?: string;
              prompt?: string;
              partPath?: string;
              modelId?: string;
            }>(req);
            const nextPage: Page = structuredClone(story.page);
            const sec = nextPage.sections.find((s) => s.id === body.sectionId);
            const inferredPart = sec && !body.partPath?.trim() && body.prompt?.trim()
              ? inferTargetPartFromPrompt(sec.widget, body.prompt)
              : null;
            const effectivePart = body.partPath?.trim() || inferredPart || '';
            const isImageIntent =
              body.action === 'swap_image' ||
              (isImagePartPath(effectivePart) &&
                Boolean(body.prompt?.trim()) &&
                !/\b(round|rounded|corner|corners|pill|border|outline|stroke|frame|padding|space|margin|width|height|size|bigger|smaller|color|navy|blue|red|gold|transparent)\b/i.test(body.prompt || ''));

            let modifiedPartPath: string | undefined;
            let cost: number;
            let generatedItem: ReturnType<typeof store.generateAiMedia>['item'] | undefined;
            let balance: number;

            if (sec && isImageIntent) {
              const targetPart = isImagePartPath(effectivePart) ? effectivePart : 'imageUrl';
              const promptUsed = body.prompt?.trim() || String(sec.widget.props.heading || nextPage.title || 'Editorial visual');
              const gen = store.generateAiMedia({
                workspaceId: workspace.id,
                userId: user.id,
                storyId: story.id,
                prompt: promptUsed,
                modelId: body.modelId,
                accent: nextPage.design.accentColor,
                bg: nextPage.design.backgroundColor,
              });
              generatedItem = gen.item;
              cost = gen.cost;
              balance = gen.balance;
              const nextProps = setPartValue(sec.widget.props, targetPart, gen.item.url);
              if (nextProps) sec.widget = { ...sec.widget, props: nextProps };
              modifiedPartPath = targetPart;
            } else {
              cost = CREDIT_COSTS.aiRewrite;
              const ledger = store.appendLedger({
                workspaceId: workspace.id,
                userId: user.id,
                storyId: story.id,
                reason: body.action === 'ai_spotlight' ? 'ai_spotlight' : 'ai_rewrite',
                amount: -cost,
                metadata: { action: body.action, sectionId: body.sectionId, prompt: body.prompt, partPath: body.partPath },
              });
              balance = ledger.balanceAfter;
              if (sec) {
                if (effectivePart) {
                  sec.widget = applyPartAiPrompt(sec.widget, effectivePart, body.action, {
                    tone: body.tone,
                    prompt: body.prompt,
                  });
                  modifiedPartPath = effectivePart === '__root__' ? undefined : effectivePart;
                } else if (body.prompt && body.prompt.trim()) {
                  if (typeof sec.widget.props.heading === 'string') {
                    sec.widget.props.heading = `${sec.widget.props.heading} — ${body.prompt.trim().slice(0, 60)}`;
                  }
                  if (typeof sec.widget.props.subheading === 'string') {
                    sec.widget.props.subheading = `Updated per instruction ("${body.prompt.trim().slice(0, 80)}"): ${sec.widget.props.subheading}`.slice(0, 260);
                  }
                } else {
                  if (typeof sec.widget.props.heading === 'string') {
                    sec.widget.props.heading =
                      body.action === 'shorten'
                        ? sec.widget.props.heading.split(' ').slice(0, 5).join(' ')
                        : `${sec.widget.props.heading} (${body.tone || body.action})`;
                  }
                  if (typeof sec.widget.props.subheading === 'string') {
                    sec.widget.props.subheading =
                      body.action === 'shorten'
                        ? sec.widget.props.subheading.slice(0, 90)
                        : `Refined via AI ${body.action}: ${sec.widget.props.subheading}`;
                  }
                }
              }
            }
            const updated = store.updateStory({
              storyId,
              userId: user.id,
              page: nextPage,
              checkpointLabel: generatedItem ? `AI image: ${generatedItem.title}` : `AI ${body.action}`,
            });
            json(res, 200, {
              story: updated,
              balance,
              cost,
              ...(modifiedPartPath ? { modifiedPartPath } : {}),
              ...(generatedItem ? { generatedItem } : {}),
            });
            return;
          }

          if (sub === 'publish' && method === 'POST') {
            const body = await readJson<{ slug?: string; pageTitle?: string; pageDescription?: string }>(req);
            const published = store.publishStory({
              storyId,
              userId: user.id,
              actorVia: auth.via,
              slug: body.slug,
              pageTitle: body.pageTitle,
              pageDescription: body.pageDescription,
              baseUrl,
            });
            json(res, 200, { story: published, publicUrl: `${baseUrl}/s/${published.slug}` });
            return;
          }

          if (sub === 'unpublish' && method === 'POST') {
            const unpublished = store.unpublishStory(storyId, user.id, auth.via);
            json(res, 200, { story: unpublished });
            return;
          }

          if (sub === 'export.zip' && method === 'GET') {
            if (!PRICING_PLANS[workspace.planId].zipExport) {
              json(res, 403, { error: 'PRO_REQUIRED', message: '.zip export requires a Pro plan.' });
              return;
            }
            const includeFrames = reqUrl.searchParams.get('includeFrames') === 'true';
            const exp = exportStoryToZip(story.slug || story.id, story.page, {
              includeFrames,
              hostedUrl: story.slug ? `${baseUrl}/s/${story.slug}` : undefined,
              assetMap: store.getWorkspaceMediaAssetMap(workspace.id),
            });
            res.writeHead(200, {
              'Content-Type': 'application/zip',
              'Content-Disposition': `attachment; filename="${story.slug || story.id}.zip"`,
              ...(exp.warning ? { 'X-Export-Warning': exp.warning } : {}),
            });
            res.end(exp.zipBuffer);
            return;
          }

          if (sub === 'submissions' && method === 'GET') {
            json(res, 200, { submissions: store.listFormSubmissions(storyId) });
            return;
          }

          if (sub === 'submissions.csv' && method === 'GET') {
            const rows = store.listFormSubmissions(storyId);
            const csv = [
              'id,name,email,message,createdAt',
              ...rows.map((r) =>
                [r.id, r.name, r.email, r.message.replaceAll('"', '""'), r.createdAt]
                  .map((v) => `"${v}"`)
                  .join(','),
              ),
            ].join('\n');
            res.writeHead(200, {
              'Content-Type': 'text/csv; charset=utf-8',
              'Content-Disposition': `attachment; filename="${storyId}-submissions.csv"`,
            });
            res.end(csv);
            return;
          }
        }

        if (pathname === '/api/media' && method === 'GET') {
          json(res, 200, { items: store.listWorkspaceMedia(workspace.id), models: AI_IMAGE_MODELS });
          return;
        }

        if (pathname === '/api/media/upload' && method === 'POST') {
          const body = await readJson<{ filename: string; mimeType: string; dataUri: string }>(req, 4_000_000);
          const item = store.saveUploadedMedia({
            workspaceId: workspace.id,
            filename: body.filename || 'upload.png',
            mimeType: body.mimeType || 'image/png',
            dataUri: body.dataUri || '',
          });
          json(res, 201, { item, items: store.listWorkspaceMedia(workspace.id) });
          return;
        }

        if (pathname === '/api/media/generate' && method === 'POST') {
          const body = await readJson<{
            prompt: string;
            modelId?: string;
            storyId?: string;
            accent?: string;
            bg?: string;
          }>(req);
          const generated = store.generateAiMedia({
            workspaceId: workspace.id,
            userId: user.id,
            storyId: body.storyId,
            prompt: body.prompt || '',
            modelId: body.modelId,
            accent: body.accent,
            bg: body.bg,
          });
          json(res, 201, {
            item: generated.item,
            items: store.listWorkspaceMedia(workspace.id),
            balance: generated.balance,
            cost: generated.cost,
          });
          return;
        }

        // ── GENERATION PIPELINE ENDPOINTS ─────────────────────────────────────
        if (pathname === '/api/generate/plan' && method === 'POST') {
          const body = await readJson<{
            input: Parameters<typeof store.startPlanGeneration>[0]['input'];
            idempotencyKey?: string;
            autoBuild?: boolean;
          }>(req);
          const job = store.startPlanGeneration({
            workspaceId: workspace.id,
            userId: user.id,
            input: body.input,
            idempotencyKey: body.idempotencyKey,
            autoBuild: body.autoBuild,
          });
          json(res, 201, { job, balance: store.getCreditBalance(workspace.id) });
          return;
        }

        if (pathname === '/api/generate/build' && method === 'POST') {
          const body = await readJson<{
            jobId: string;
            scenePlan?: Parameters<typeof store.executeBuildFromPlan>[1];
          }>(req);
          const job = store.executeBuildFromPlan(body.jobId, body.scenePlan);
          json(res, 200, {
            job,
            story: store.getStoryById(job.storyId),
            balance: store.getCreditBalance(workspace.id),
          });
          return;
        }

        if (pathname.startsWith('/api/generate/jobs/') && method === 'GET') {
          const jobId = pathname.slice('/api/generate/jobs/'.length);
          const job = store.getJobById(jobId);
          if (!job || job.workspaceId !== workspace.id) {
            json(res, 404, { error: 'JOB_NOT_FOUND' });
            return;
          }
          json(res, 200, { job, story: store.getStoryById(job.storyId) });
          return;
        }

        // ── SETTINGS, BILLING, DOMAINS, TEAM, KEYS, MCP ───────────────────────
        if (pathname === '/api/settings' && method === 'GET') {
          json(res, 200, {
            user,
            workspace,
            plan: PRICING_PLANS[workspace.planId],
            balance: store.getCreditBalance(workspace.id),
            ledger: store.listCreditLedger(workspace.id),
            reconciliation: store.reconcileLedger(workspace.id),
            domains: store.listDomains(workspace.id),
            members: store.listWorkspaceMembers(workspace.id),
            apiKeys: store.listApiKeys(workspace.id),
            mcpConnections: store.listMcpConnections(workspace.id),
            auditLogs: store.listAuditLogs(workspace.id),
          });
          return;
        }

        if (pathname === '/api/billing/upgrade' && method === 'POST') {
          const body = await readJson<{
            planId: PlanId;
            interval?: BillingInterval;
            channel?: BillingChannel;
            shopifyShopDomain?: string;
          }>(req);
          const updated = store.upgradeWorkspacePlan(
            workspace.id,
            user.id,
            body.planId,
            body.interval ?? 'yearly',
            body.channel ?? 'stripe',
            body.shopifyShopDomain,
          );
          json(res, 200, { workspace: updated, balance: store.getCreditBalance(workspace.id) });
          return;
        }

        if (pathname === '/api/domains' && method === 'POST') {
          const body = await readJson<{ hostname: string; storyId?: string }>(req);
          const domain = store.addCustomDomain(workspace.id, user.id, body.hostname, body.storyId);
          json(res, 201, { domain });
          return;
        }

        if (pathname.match(/^\/api\/domains\/([^/]+)\/verify$/) && method === 'POST') {
          const domId = pathname.split('/')[3];
          const domain = store.verifyDomain(domId, user.id, true);
          json(res, 200, { domain });
          return;
        }

        if (pathname.startsWith('/api/domains/') && method === 'DELETE') {
          const domId = pathname.split('/')[3];
          store.removeDomain(domId, user.id);
          json(res, 200, { ok: true });
          return;
        }

        if (pathname === '/api/team/members' && method === 'POST') {
          const body = await readJson<{ email: string; name: string; role: WorkspaceRole }>(req);
          const member = store.addWorkspaceMember(workspace.id, user.id, body.email, body.name, body.role);
          json(res, 201, { member });
          return;
        }

        if (pathname.startsWith('/api/team/members/') && method === 'DELETE') {
          const targetId = pathname.split('/')[4];
          store.removeWorkspaceMember(workspace.id, user.id, targetId);
          json(res, 200, { ok: true });
          return;
        }

        if (pathname === '/api/keys' && method === 'POST') {
          const body = await readJson<{ name: string; scopes?: ApiKeyScope[] }>(req);
          const created = store.createApiKey(workspace.id, user.id, body.name || 'Personal Key', body.scopes ?? ['read', 'stories:write']);
          json(res, 201, created);
          return;
        }

        if (pathname.startsWith('/api/keys/') && method === 'DELETE') {
          const keyId = pathname.split('/')[3];
          store.revokeApiKey(keyId, workspace.id, user.id);
          json(res, 200, { ok: true });
          return;
        }

        if (pathname.startsWith('/api/mcp/connections/') && method === 'DELETE') {
          const connId = pathname.split('/')[4];
          store.revokeMcpConnection(connId, workspace.id, user.id);
          json(res, 200, { ok: true });
          return;
        }

        json(res, 404, { error: 'NOT_FOUND' });
        return;
      }

      // ── 6. SERVE BUILT FRONTEND SPA (IF PRESENT) ────────────────────────────
      if (opts.distDir && fs.existsSync(opts.distDir)) {
        const safeRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        const candidate = path.join(opts.distDir, safeRel);
        if (candidate.startsWith(opts.distDir) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          const ext = path.extname(candidate);
          const mime =
            ext === '.html' ? 'text/html; charset=utf-8'
            : ext === '.js' ? 'application/javascript; charset=utf-8'
            : ext === '.css' ? 'text/css; charset=utf-8'
            : ext === '.svg' ? 'image/svg+xml'
            : 'application/octet-stream';
          res.writeHead(200, { 'Content-Type': mime });
          fs.createReadStream(candidate).pipe(res);
          return;
        }
        const indexHtml = path.join(opts.distDir, 'index.html');
        if (fs.existsSync(indexHtml)) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          fs.createReadStream(indexHtml).pipe(res);
          return;
        }
      }

      html(
        res,
        200,
        `<!DOCTYPE html><html><body style="font-family:system-ui;padding:2rem;background:#0b0b10;color:#fff"><h1>ScrollCraft API Server</h1><p>Run <code>npm run dev:web</code> or <code>npm run build</code> for the React UI.</p></body></html>`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Internal server error';
      const status =
        msg.startsWith('INSUFFICIENT_CREDITS') ? 402
        : msg.startsWith('FREE_SLOT_LIMIT') || msg.startsWith('PRO_REQUIRED') || msg.startsWith('TEAM_PRO_REQUIRED') || msg.startsWith('MCP_ORIGIN_FORBIDDEN') ? 403
        : msg.startsWith('INVALID_') || msg.startsWith('RESERVED_') || msg.startsWith('SLUG_TAKEN') ? 400
        : msg.endsWith('_NOT_FOUND') ? 404
        : 500;
      json(res, status, { error: msg });
    }
  };

  return handler;
}

export function createAppServer(store: AppStore, opts: { distDir?: string; featureAnalytics?: boolean } = {}) {
  return http.createServer(createAppHandler(store, opts));
}
