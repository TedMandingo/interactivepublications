import React, { useEffect, useState } from 'react';
import { api } from '../api.ts';
import type { Story } from '../../core/types.ts';
import { ARCHITECTURE_SHOWCASE_PAGE, UNSPLASH_ARCHITECTURE_PHOTOS } from '../../core/dummy-content.ts';

export function AnalyticsPage({ navigate }: { navigate: (to: string) => void }) {
  const [range, setRange] = useState<'24h' | '7d' | '30d' | '90d'>('30d');
  const [stories, setStories] = useState<Story[]>([]);

  useEffect(() => {
    api.listStories().then((r) => setStories(r.stories)).catch(() => {});
  }, []);

  const published = stories.filter((s) => s.status === 'published');

  return (
    <div className="container" style={{ display: 'grid', gap: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <span className="pill">Cookieless Telemetry</span>
          <h1 style={{ margin: '0.35rem 0 0' }}>Analytics</h1>
        </div>
        <div style={{ display: 'flex', gap: '0.35rem' }}>
          {(['24h', '7d', '30d', '90d'] as const).map((r) => (
            <button key={r} className={`btn btn-sm ${range === r ? 'btn-primary' : ''}`} onClick={() => setRange(r)}>
              {r === '24h' ? '24 hours' : r === '7d' ? '7 days' : r === '30d' ? '30 days' : '90 days'}
            </button>
          ))}
        </div>
      </div>

      {published.length === 0 ? (
        <div className="card" style={{ display: 'grid', gap: '1rem' }}>
          <h2 style={{ margin: 0 }}>Analytics unlock when you publish</h2>
          <p className="muted" style={{ margin: 0 }}>
            Publish a story to start collecting reader engagement across {range}:
          </p>
          <div className="grid-3">
            {[
              'Visitors & pageviews',
              'Average time on page',
              'Scroll depth',
              'Link & button clicks',
              'Top referrers',
              'Devices & browsers',
              'Countries',
              'Form submissions',
            ].map((m) => (
              <div key={m} className="recon-row">
                <span>{m}</span>
                <span className="pill">Ready</span>
              </div>
            ))}
          </div>
          <p className="muted" style={{ fontSize: '0.82rem', margin: 0 }}>
            Privacy-friendly &amp; cookieless by default; respects the GDPR consent popup if you enable it in Story settings.
          </p>
          <div>
            <button className="btn btn-primary" onClick={() => navigate('/app')}>Go to your stories</button>
          </div>
        </div>
      ) : (
        <div className="card" style={{ display: 'grid', gap: '1rem' }}>
          <h2 style={{ margin: 0 }}>Published Stories ({published.length})</h2>
          <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
            Showing published stories for window: <strong>{range}</strong>. Live traffic collection is gated behind the <code>FEATURE_ANALYTICS</code> flag.
          </p>
          <div className="grid-3">
            {published.map((s) => (
              <div key={s.id} className="recon-row" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <strong>{s.page.title}</strong>
                <span className="muted" style={{ fontSize: '0.78rem' }}>/s/{s.slug}</span>
                <a className="btn btn-sm" href={`/s/${s.slug}`} target="_blank" rel="noreferrer">Open live story</a>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function MediaLibraryPage({ navigate }: { navigate: (to: string) => void }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'architecture' | 'interior' | 'samples'>('all');
  const [uploaded, setUploaded] = useState<Array<{ id: string; title: string; category: string; url: string }>>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const sampleItems = [
    { id: 'smp-1', title: 'Sample Plate 01 (SVG)', category: 'samples', url: '/app-assets/samples/sample-1.svg' },
    { id: 'smp-2', title: 'Sample Plate 02 (SVG)', category: 'samples', url: '/app-assets/samples/sample-2.svg' },
    { id: 'smp-3', title: 'Sample Plate 03 (SVG)', category: 'samples', url: '/app-assets/samples/sample-3.svg' },
    { id: 'smp-4', title: 'Sample Plate 04 (SVG)', category: 'samples', url: '/app-assets/samples/sample-4.svg' },
  ];

  const allItems = [...uploaded, ...UNSPLASH_ARCHITECTURE_PHOTOS, ...sampleItems];
  const visible = allItems.filter((item) => {
    if (filter !== 'all' && item.category !== filter) return false;
    if (query.trim() && !item.title.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="container" style={{ display: 'grid', gap: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <span className="pill">Unsplash Architecture &amp; Interior + Sample Plates</span>
          <h1 style={{ margin: '0.35rem 0 0' }}>Media library</h1>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <label className="btn btn-sm btn-primary" style={{ cursor: 'pointer' }}>
            Upload image
            <input
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  setUploaded((prev) => [
                    { id: `up-${Date.now()}`, title: file.name, category: 'architecture', url: String(reader.result || '') },
                    ...prev,
                  ]);
                };
                reader.readAsDataURL(file);
              }}
            />
          </label>
          <button
            className="btn btn-sm"
            onClick={async () => {
              const res = await api.createStory({ page: ARCHITECTURE_SHOWCASE_PAGE });
              navigate(`/editor/${res.story.id}`);
            }}
          >
            Create Architecture Story
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          className="input"
          style={{ maxWidth: 280 }}
          placeholder="Search prompt or file name..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {(['all', 'architecture', 'interior', 'samples'] as const).map((f) => (
          <button key={f} className={`btn btn-sm ${filter === f ? 'btn-primary' : ''}`} onClick={() => setFilter(f)}>
            {f}
          </button>
        ))}
      </div>

      <div className="grid-3">
        {visible.map((item) => (
          <div key={item.id} className="card" style={{ padding: '0.85rem', display: 'grid', gap: '0.6rem' }}>
            <img
              src={item.url}
              alt={item.title}
              loading="lazy"
              style={{ width: '100%', height: 180, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--border)' }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <span className="pill">{item.category}</span>
              <button
                className="btn btn-sm"
                onClick={() => {
                  navigator.clipboard?.writeText(item.url);
                  setCopiedId(item.id);
                  setTimeout(() => setCopiedId(null), 1500);
                }}
              >
                {copiedId === item.id ? 'Copied!' : 'Copy URL'}
              </button>
            </div>
            <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>{item.title}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

const HELP_TOPICS = [
  {
    category: 'Getting Started',
    title: 'How the 4-stage AI Scene Plan works',
    body: 'Stage 1 ingests your prompt, URL, or CSV/Markdown upload. Stage 2 emits an editable scene plan (0 credits) where you can swap widgets or reorder chapters. Stage 3 & 4 build sections and hero media.',
  },
  {
    category: 'Widgets & Runtime',
    title: '35 Public Widgets + 5 Editor-Only Extras',
    body: 'Every widget compiles deterministically from one JSON schema. Scrubbed video uses pre-extracted frames on <canvas>, never video.currentTime on scroll, and falls back cleanly for prefers-reduced-motion.',
  },
  {
    category: 'Publishing & Sharing',
    title: 'Custom Domains, WordPress & oEmbed',
    body: 'Pro plans unlock custom domains (CNAME + TXT verification), watermark removal, unlimited published stories, and .zip export. Paste any published URL into WordPress to auto-embed via /oembed or use [scrollytelling].',
  },
  {
    category: 'Credits & Billing',
    title: 'Manual editing is always free',
    body: 'Editing text, colors, fonts, reordering sections, and using the Widget Playground cost 0 credits. Only AI generation (48-72 cr), hero video (20 cr), AI images (4 cr), and AI edits (2-4 cr) spend credits.',
  },
  {
    category: 'Integrations & MCP',
    title: 'Connecting Claude Code, Cursor & VS Code',
    body: 'Authenticate via OAuth 2.1 + PKCE at /mcp or create a personal stl_ API key under Settings -> Integrations. All 12 MCP tools share the exact same schema as the editor.',
  },
];

export function HelpCenterPage() {
  const [search, setSearch] = useState('');
  const filtered = HELP_TOPICS.filter(
    (t) =>
      !search.trim() ||
      t.title.toLowerCase().includes(search.toLowerCase()) ||
      t.body.toLowerCase().includes(search.toLowerCase()) ||
      t.category.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="container" style={{ display: 'grid', gap: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <span className="pill">Documentation</span>
          <h1 style={{ margin: '0.35rem 0 0' }}>Help center</h1>
        </div>
        <input
          className="input"
          style={{ maxWidth: 300 }}
          placeholder="Search the docs..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="grid-2">
        {filtered.map((t) => (
          <div key={t.title} className="card" style={{ display: 'grid', gap: '0.5rem' }}>
            <span className="pill">{t.category}</span>
            <h3 style={{ margin: '0.2rem 0 0' }}>{t.title}</h3>
            <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>{t.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
