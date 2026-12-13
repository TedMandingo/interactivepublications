# ScrollCraft (`interactivereports`)

A deterministic, scroll-driven storytelling platform with an editable AI scene-plan pipeline, a shared-schema widget library (`35` public + `5` editor-only widgets), `151` data-generated templates across `30` categories, visual editor, WordPress/oEmbed/ZIP publishing, and a Streamable HTTP MCP server with OAuth 2.1 + PKCE.

## Deploy to Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/TedMandingo/interactivepublications)

Direct Blueprint URL: https://render.com/deploy?repo=https://github.com/TedMandingo/interactivepublications

> Configured via [render.yaml](render.yaml) (Node `24.0.0`, `npm install && npm run build`, `npm run start`, `/api/health` health check).

## Local Development

Requires **Node.js >= 24.0.0** (uses native TypeScript execution and built-in `node:sqlite`).

```bash
npm install
npm run build
npm run start
```

Server starts on `http://0.0.0.0:3001` (demo login: `demo@scrollcraft.app` / `demo-password-123`).

For frontend HMR alongside the API:

```bash
npm run dev:server   # Terminal 1 (port 3001)
npm run dev:web      # Terminal 2 (Vite on port 5173)
```

## Verification

```bash
npm run typecheck    # TypeScript strict check
npm run build        # Production Vite bundle
npm run eval         # Generates PARITY.md across all widgets & 15 generation briefs
npm test             # Runs unit + integration tests (node --test)
```

## Key Surfaces

- **Free Widget Playground**: `/widgets/scroll-video` (base64url `wcfg` state, HTML/iframe copy, `.html` download)
- **Public Templates & Makers**: `/templates`, `/tools/<category>-maker/`, `/vs/<competitor>`
- **Visual Editor & AI Scene-Plan Studio**: `/app` (behind sign-in)
- **MCP Gateway**: `POST /mcp` (12 tools, OAuth 2.1 + PKCE + DCR, `stl_` API keys)
- **WordPress Plugin**: [`integrations/wordpress-scrollytelling/scrollytelling.php`](integrations/wordpress-scrollytelling/scrollytelling.php)
