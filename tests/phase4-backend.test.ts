import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import type http from 'node:http';
import { AppStore } from '../src/server/store.ts';
import { createAppHandler } from '../src/server/app.ts';
import { EVAL_12_BRIEFS, EVAL_3_IMPORTS, scoreGeneratedStory } from '../src/core/generation-evals.ts';
import { exportStoryToZip } from '../src/core/zip.ts';
import { DEFAULT_DESIGN_TOKENS } from '../src/core/theme.ts';
import { WIDGET_MAP } from '../src/core/widgets-catalog.ts';

function startTestApp() {
  const store = new AppStore(':memory:');
  const handler = createAppHandler(store);
  const baseUrl = 'http://scrollcraft.local';

  const request = async (
    method: string,
    urlPath: string,
    opts: { headers?: Record<string, string>; body?: unknown } = {},
  ): Promise<{ status: number; headers: Record<string, string>; body: Buffer; json: <T = unknown>() => T }> => {
    const rawBody = opts.body !== undefined ? JSON.stringify(opts.body) : '';
    const req = Readable.from(rawBody ? [Buffer.from(rawBody, 'utf8')] : []) as unknown as http.IncomingMessage;
    req.url = urlPath.replace(baseUrl, '');
    req.method = method;
    req.headers = {
      host: 'scrollcraft.local',
      ...Object.fromEntries(Object.entries(opts.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])),
    };
    (req as unknown as { socket: { remoteAddress: string } }).socket = { remoteAddress: '127.0.0.1' };

    return new Promise((resolve, reject) => {
      let status = 200;
      const resHeaders: Record<string, string> = {};
      const chunks: Buffer[] = [];

      const res = {
        setHeader(k: string, v: string) {
          resHeaders[k.toLowerCase()] = String(v);
        },
        writeHead(s: number, hdrs?: Record<string, string>) {
          status = s;
          if (hdrs) {
            for (const [k, v] of Object.entries(hdrs)) {
              resHeaders[k.toLowerCase()] = String(v);
            }
          }
          return this;
        },
        write(chunk: Buffer | string) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          return true;
        },
        end(chunk?: Buffer | string) {
          if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          const buf = Buffer.concat(chunks);
          resolve({
            status,
            headers: resHeaders,
            body: buf,
            json: <T = unknown>() => JSON.parse(buf.toString('utf8')) as T,
          });
        },
      } as unknown as http.ServerResponse;

      Promise.resolve(handler(req, res)).catch(reject);
    });
  };

  return { store, baseUrl, request };
}

describe('Phase 4-8 Backend — Generation, Credits, Publishing, ZIP, OAuth 2.1 & MCP', () => {
  it('passes >= 80% rubric on all 12 category briefs + 3 imports (URL, PDF, CSV)', () => {
    for (const item of EVAL_12_BRIEFS) {
      const res = scoreGeneratedStory(item.input);
      assert.equal(res.passed, true, `Brief "${item.category}" failed rubric: ${JSON.stringify(res.checks)}`);
    }
    for (const imp of EVAL_3_IMPORTS) {
      const res = scoreGeneratedStory(imp.input);
      assert.equal(res.passed, true, `Import "${imp.kind}" failed rubric: ${JSON.stringify(res.checks)}`);
    }
  });

  it('enforces reserve-then-settle credit accounting, idempotency, and mid-build refunds across 20 runs', () => {
    const store = new AppStore(':memory:');
    const { user, workspace } = store.createUserWithWorkspace({
      email: 'acct@scrollcraft.app',
      name: 'Accountant',
      planId: 'pro_3000',
    });
    assert.equal(store.getCreditBalance(workspace.id), 3000);

    for (let i = 0; i < 20; i++) {
      const idemp = `run_${i}`;
      const job = store.startPlanGeneration({
        workspaceId: workspace.id,
        userId: user.id,
        idempotencyKey: idemp,
        autoBuild: true,
        simulateFailAtSection: i % 5 === 0 ? 3 : undefined,
        input: {
          brief: {
            title: `Story ${i}`,
            description: 'Testing ledger invariants with numbers 42 % and 88 %.',
          },
        },
      });
      const dup = store.startPlanGeneration({
        workspaceId: workspace.id,
        userId: user.id,
        idempotencyKey: idemp,
        autoBuild: true,
        input: { brief: { title: `Story ${i}`, description: 'Duplicate' } },
      });
      assert.equal(dup.id, job.id);
    }

    const rec = store.reconcileLedger(workspace.id);
    assert.equal(rec.matched, true, 'Ledger sum must match latest balanceAfter');
    assert.ok(rec.sumAmount > 0 && rec.sumAmount < 3000);
  });

  it('enforces Free 1-published-story slot, unpublish recycling, Pro .zip export, oEmbed, and WP shortcode', async () => {
    const ctx = startTestApp();
    const regRes = await ctx.request('POST', '/api/auth/register', {
      headers: { 'Content-Type': 'application/json' },
      body: { email: 'free@test.com', name: 'Free User', password: 'pw' },
    });
    const reg = regRes.json<{ token: string; workspace: { id: string } }>();
    assert.ok(reg.workspace.id);

    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` };

    const s1 = (
      await ctx.request('POST', '/api/stories', {
        headers: authHeaders,
        body: { templateId: 'annual-report-flagship' },
      })
    ).json<{ story: { id: string } }>();

    const s2 = (
      await ctx.request('POST', '/api/stories', {
        headers: authHeaders,
        body: { templateId: 'case-study-flagship' },
      })
    ).json<{ story: { id: string } }>();

    const p1 = await ctx.request('POST', `/api/stories/${s1.story.id}/publish`, {
      headers: authHeaders,
      body: { slug: 'my-first-story' },
    });
    assert.equal(p1.status, 200);

    const p2 = await ctx.request('POST', `/api/stories/${s2.story.id}/publish`, {
      headers: authHeaders,
      body: { slug: 'my-second-story' },
    });
    assert.equal(p2.status, 403);

    const oembedRes = await ctx.request(
      'GET',
      `/oembed?url=${encodeURIComponent(`${ctx.baseUrl}/s/my-first-story`)}&maxheight=720`,
    );
    assert.equal(oembedRes.status, 200);
    const oembed = oembedRes.json<{ version: string; height: number; html: string }>();
    assert.equal(oembed.version, '1.0');
    assert.equal(oembed.height, 720);
    assert.ok(oembed.html.includes('/s/my-first-story'));

    await ctx.request('POST', `/api/stories/${s1.story.id}/unpublish`, { headers: authHeaders });
    const p2Retry = await ctx.request('POST', `/api/stories/${s2.story.id}/publish`, {
      headers: authHeaders,
      body: { slug: 'my-second-story' },
    });
    assert.equal(p2Retry.status, 200);

    await ctx.request('POST', '/api/billing/upgrade', {
      headers: authHeaders,
      body: { planId: 'pro_250', interval: 'yearly', channel: 'shopify', shopifyShopDomain: 'demo.myshopify.com' },
    });
    const zipRes = await ctx.request('GET', `/api/stories/${s2.story.id}/export.zip`, { headers: authHeaders });
    assert.equal(zipRes.status, 200);
    assert.equal(zipRes.body.readUInt32LE(0), 0x04034b50);

    const fullZip = exportStoryToZip(
      'demo',
      {
        title: 'Demo',
        design: DEFAULT_DESIGN_TOKENS,
        sections: [{ id: 'sec-1', origin: 'manual', widget: { type: 'scroll-video', props: WIDGET_MAP['scroll-video'].defaultProps } }],
      },
      { includeFrames: true },
    );
    assert.equal(fullZip.framesBundled, true);
    assert.ok(fullZip.files.includes('demo/frames/0230.jpg'));
  });

  it('completes OAuth 2.1 + PKCE + DCR flow and runs MCP 3-step loop + story CRUD boundaries', async () => {
    const ctx = startTestApp();
    const reg = (
      await ctx.request('POST', '/api/auth/register', {
        headers: { 'Content-Type': 'application/json' },
        body: { email: 'mcp@test.com', name: 'MCP Builder', password: 'pw' },
      })
    ).json<{ token: string }>();

    const meta = (await ctx.request('GET', '/.well-known/oauth-authorization-server')).json<{
      registration_endpoint: string;
      authorization_endpoint: string;
      token_endpoint: string;
    }>();
    assert.ok(meta.registration_endpoint.endsWith('/oauth/register'));

    const dcrRes = await ctx.request('POST', meta.registration_endpoint, {
      headers: { 'Content-Type': 'application/json' },
      body: { client_name: 'Claude Code', redirect_uris: ['http://127.0.0.1/cb'], scope: 'read stories:write' },
    });
    assert.equal(dcrRes.status, 201);
    const dcr = dcrRes.json<{ client_id: string }>();

    const verifier = randomBytes(24).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const authz = (
      await ctx.request('POST', meta.authorization_endpoint, {
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
        body: {
          client_id: dcr.client_id,
          redirect_uri: 'http://127.0.0.1/cb',
          code_challenge: challenge,
          scope: 'read stories:write',
        },
      })
    ).json<{ code: string }>();

    const tok = (
      await ctx.request('POST', meta.token_endpoint, {
        headers: { 'Content-Type': 'application/json' },
        body: {
          grant_type: 'authorization_code',
          code: authz.code,
          client_id: dcr.client_id,
          redirect_uri: 'http://127.0.0.1/cb',
          code_verifier: verifier,
        },
      })
    ).json<{ access_token: string; expires_in: number }>();
    assert.equal(tok.expires_in, 86400);

    const mcpCall = async (name: string, args: Record<string, unknown>) => {
      const r = await ctx.request('POST', '/mcp', {
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok.access_token}` },
        body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
      });
      assert.equal(r.status, 200);
      return r.json<{ result: { isError?: boolean; content: Array<{ text: string }> } }>();
    };

    const searchOut = await mcpCall('search_widgets', { query: '' });
    const searchJson = JSON.parse(searchOut.result.content[0].text) as { total: number };
    assert.ok(searchJson.total >= 25);

    const getOut = await mcpCall('get_widget', { slug: 'scroll-video' });
    const getJson = JSON.parse(getOut.result.content[0].text) as { schema: { properties: Record<string, unknown> } };
    assert.ok('framesCount' in getJson.schema.properties);

    const r1 = await mcpCall('render_widget', {
      type: 'scroll-video',
      props: { heading: 'MCP Test' },
      format: 'iframe',
      iframeHeight: 720,
      inlineImages: true,
    });
    const r2 = await mcpCall('render_widget', {
      type: 'scroll-video',
      props: { heading: 'MCP Test' },
      format: 'iframe',
      iframeHeight: 720,
      inlineImages: true,
    });
    assert.equal(r1.result.content[0].text, r2.result.content[0].text);
    assert.ok(r1.result.content[0].text.startsWith('<iframe srcdoc="'));

    const cOut = await mcpCall('create_story', {
      title: 'MCP Authored Story',
      sections: [
        { type: 'focus-text', props: { sentence: 'Deterministic schema across every surface.' } },
        { type: 'bar-chart', props: WIDGET_MAP['bar-chart'].defaultProps },
      ],
    });
    const created = JSON.parse(cOut.result.content[0].text) as { storyId: string };
    assert.ok(created.storyId.startsWith('sty_'));

    const uOut = await mcpCall('update_story', { storyId: created.storyId, title: 'Updated MCP Story' });
    assert.equal(uOut.result.isError, undefined);

    const pubOut = await mcpCall('publish_story', { storyId: created.storyId, slug: 'mcp-live' });
    assert.ok(pubOut.result.content[0].text.includes('/s/mcp-live'));

    const embOut = await mcpCall('get_story_embed', { storyId: created.storyId, height: 720 });
    const embJson = JSON.parse(embOut.result.content[0].text) as { wordpressShortcode: string; oembedEndpoint: string };
    assert.ok(embJson.wordpressShortcode.includes('[scrollytelling '));
    assert.ok(embJson.oembedEndpoint.includes('/oembed'));

    const edStory = (
      await ctx.request('POST', '/api/stories', {
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
        body: { templateId: 'case-study-flagship' },
      })
    ).json<{ story: { id: string } }>();
    const forbiddenUpd = await mcpCall('update_story', { storyId: edStory.story.id, title: 'Hack' });
    assert.equal(forbiddenUpd.result.isError, true);
    assert.ok(forbiddenUpd.result.content[0].text.includes('MCP_ORIGIN_FORBIDDEN'));
  });

  it('supports three ways to set an image (AI generate with credit accounting, free upload, workspace Media library reuse)', async () => {
    const ctx = startTestApp();
    const reg = (
      await ctx.request('POST', '/api/auth/register', {
        headers: { 'Content-Type': 'application/json' },
        body: { email: 'media-owner@example.com', name: 'Media Owner', password: 'password123' },
      })
    ).json<{ token: string; balance: number }>();
    assert.equal(reg.balance, 50);

    // 1. Generate with AI (default GPT Image 2 = 4 credits)
    const gen1Res = await ctx.request('POST', '/api/media/generate', {
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
      body: { prompt: 'a barista pouring latte art, warm morning light, shallow depth of field' },
    });
    assert.equal(gen1Res.status, 201);
    const gen1 = gen1Res.json<{ item: { id: string; url: string; source: string }; balance: number; cost: number }>();
    assert.equal(gen1.cost, 4);
    assert.equal(gen1.balance, 46);
    assert.equal(gen1.item.source, 'ai');
    assert.ok(gen1.item.url.startsWith('/api/media/med_'));

    // Public image endpoint serves rendered SVG binary
    const file1 = await ctx.request('GET', gen1.item.url);
    assert.equal(file1.status, 200);
    assert.equal(file1.headers['content-type'], 'image/svg+xml');
    assert.ok(file1.body.toString('utf8').includes('<svg'));

    // 2. Regenerate with another prompt / model (FLUX.2 Pro = 6 credits)
    const gen2Res = await ctx.request('POST', '/api/media/generate', {
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
      body: { prompt: 'coffee beans pouring into a steel pot', modelId: 'flux-2-pro' },
    });
    assert.equal(gen2Res.status, 201);
    const gen2 = gen2Res.json<{ item: { url: string }; balance: number; cost: number }>();
    assert.equal(gen2.cost, 6);
    assert.equal(gen2.balance, 40);
    assert.notEqual(gen2.item.url, gen1.item.url);

    // 3. Free Upload to persistent workspace Media library (0 credits)
    const tinyPngDataUri = `data:image/png;base64,${Buffer.from('fake-png-bytes').toString('base64')}`;
    const upRes = await ctx.request('POST', '/api/media/upload', {
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
      body: { filename: 'coffee-roast.png', mimeType: 'image/png', dataUri: tinyPngDataUri },
    });
    assert.equal(upRes.status, 201);
    const up = upRes.json<{ item: { url: string; source: string }; items: Array<{ id: string }> }>();
    assert.equal(up.item.source, 'upload');
    assert.equal(up.items.length, 3);

    const listRes = await ctx.request('GET', '/api/media', {
      headers: { Authorization: `Bearer ${reg.token}` },
    });
    assert.equal(listRes.status, 200);
    const listed = listRes.json<{ items: Array<{ url: string }>; models: Array<{ id: string }> }>();
    assert.equal(listed.items.length, 3);
    assert.equal(listed.models.length, 6);

    // 4. AI chat action targeting standalone Image section generates image in place (-4 credits)
    const createdStory = (
      await ctx.request('POST', '/api/stories', {
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
        body: {
          page: {
            title: 'Nordic Roast',
            design: DEFAULT_DESIGN_TOKENS,
            sections: [
              {
                id: 'sec-img-only',
                origin: 'manual',
                widget: { type: 'custom', props: { displayMode: 'image', imageUrl: '' } },
              },
            ],
          },
        },
      })
    ).json<{ story: { id: string } }>();

    const chatImgRes = await ctx.request('POST', `/api/stories/${createdStory.story.id}/ai-action`, {
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
      body: { sectionId: 'sec-img-only', action: 'custom_prompt', prompt: 'morning sunlight over roasted espresso beans' },
    });
    assert.equal(chatImgRes.status, 200);
    const chatImg = chatImgRes.json<{
      story: { page: { sections: Array<{ widget: { props: Record<string, unknown> } }> } };
      balance: number;
      cost: number;
      modifiedPartPath?: string;
      generatedItem?: { url: string };
    }>();
    assert.equal(chatImg.cost, 4);
    assert.equal(chatImg.balance, 36);
    assert.equal(chatImg.modifiedPartPath, 'imageUrl');
    assert.ok(chatImg.generatedItem?.url.startsWith('/api/media/med_'));
    assert.equal(chatImg.story.page.sections[0].widget.props.imageUrl, chatImg.generatedItem?.url);
  });
});
