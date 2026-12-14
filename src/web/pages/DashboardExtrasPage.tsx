import React, { useEffect, useState } from 'react';
import { api } from '../api.ts';
import type { Story } from '../../core/types.ts';
import { ARCHITECTURE_SHOWCASE_PAGE, UNSPLASH_ARCHITECTURE_PHOTOS } from '../../core/dummy-content.ts';
import { HELP_CATEGORIES, START_HERE_CARDS, TOTAL_HELP_ARTICLES } from '../../core/help-docs.ts';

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
  const [filter, setFilter] = useState<'all' | 'workspace' | 'architecture' | 'interior' | 'samples'>('all');
  const [workspaceItems, setWorkspaceItems] = useState<Array<{ id: string; title: string; category: string; url: string }>>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    api
      .listMedia()
      .then((res) =>
        setWorkspaceItems(
          res.items.map((m) => ({
            id: m.id,
            title: m.title,
            category: 'workspace',
            url: m.url,
          })),
        ),
      )
      .catch(() => {});
  }, []);

  const sampleItems = [
    { id: 'smp-1', title: 'Sample Plate 01 (SVG)', category: 'samples', url: '/app-assets/samples/sample-1.svg' },
    { id: 'smp-2', title: 'Sample Plate 02 (SVG)', category: 'samples', url: '/app-assets/samples/sample-2.svg' },
    { id: 'smp-3', title: 'Sample Plate 03 (SVG)', category: 'samples', url: '/app-assets/samples/sample-3.svg' },
    { id: 'smp-4', title: 'Sample Plate 04 (SVG)', category: 'samples', url: '/app-assets/samples/sample-4.svg' },
  ];

  const allItems = [...workspaceItems, ...UNSPLASH_ARCHITECTURE_PHOTOS, ...sampleItems];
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
                e.currentTarget.value = '';
                if (!file) return;
                const reader = new FileReader();
                reader.onload = async () => {
                  try {
                    const res = await api.uploadMedia({
                      filename: file.name,
                      mimeType: file.type || 'image/png',
                      dataUri: String(reader.result || ''),
                    });
                    setWorkspaceItems(
                      res.items.map((m) => ({
                        id: m.id,
                        title: m.title,
                        category: 'workspace',
                        url: m.url,
                      })),
                    );
                  } catch {
                    setWorkspaceItems((prev) => [
                      { id: `up-${Date.now()}`, title: file.name, category: 'workspace', url: String(reader.result || '') },
                      ...prev,
                    ]);
                  }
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
        {(['all', 'workspace', 'architecture', 'interior', 'samples'] as const).map((f) => (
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

export function HelpCenterPage({
  route = '/help',
  navigate,
}: {
  route?: string;
  navigate: (to: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [openCats, setOpenCats] = useState<Record<string, boolean>>({ 'getting-started': true });

  const parts = route.replace(/^\/help\/?/, '').split('/').filter(Boolean);
  const activeCatSlug = parts[0] || '';
  const activeArticleSlug = parts[1] || '';

  const activeCategory = HELP_CATEGORIES.find((c) => c.slug === activeCatSlug);
  const activeArticle = activeCategory?.articles.find((a) => a.slug === activeArticleSlug);

  const q = search.trim().toLowerCase();
  const searchResults = q
    ? HELP_CATEGORIES.flatMap((cat) =>
        cat.articles
          .filter(
            (a) =>
              a.title.toLowerCase().includes(q) ||
              a.summary.toLowerCase().includes(q) ||
              a.sections.some((s) => s.body.toLowerCase().includes(q)),
          )
          .map((a) => ({ cat, article: a })),
      )
    : [];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', minHeight: 'calc(100vh - 20px)' }}>
      {/* Left Help Center Sidebar (16 collapsible categories) */}
      <aside style={{ borderRight: '1px solid var(--border)', padding: '1.15rem 0.85rem', background: 'var(--bg-elev)', display: 'grid', gap: '0.75rem', alignContent: 'start' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ cursor: 'pointer' }} onClick={() => navigate('/help')}>Help center</strong>
          <span className="pill">{TOTAL_HELP_ARTICLES}</span>
        </div>
        <input
          className="input"
          placeholder="Search the docs..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div style={{ display: 'grid', gap: '0.25rem' }}>
          {HELP_CATEGORIES.map((cat) => {
            const isOpen = Boolean(openCats[cat.slug] || cat.slug === activeCatSlug);
            return (
              <div key={cat.slug}>
                <button
                  className="nav-btn"
                  style={{ fontSize: '0.8rem', padding: '0.42rem 0.55rem' }}
                  onClick={() => setOpenCats((prev) => ({ ...prev, [cat.slug]: !isOpen }))}
                >
                  <span>{cat.icon} {cat.name}</span>
                  <span className="muted" style={{ fontSize: '0.72rem' }}>{cat.articles.length}</span>
                </button>
                {isOpen && (
                  <div style={{ display: 'grid', gap: '0.15rem', paddingLeft: '0.85rem', marginBottom: '0.35rem' }}>
                    {cat.articles.map((art) => {
                      const isCur = cat.slug === activeCatSlug && art.slug === activeArticleSlug;
                      return (
                        <button
                          key={art.slug}
                          className={`nav-btn ${isCur ? 'active' : ''}`}
                          style={{ fontSize: '0.76rem', padding: '0.32rem 0.55rem' }}
                          onClick={() => {
                            setSearch('');
                            navigate(`/help/${cat.slug}/${art.slug}`);
                          }}
                        >
                          <span>{art.title}</span>
                          {art.proOnly && <span className="pill" style={{ fontSize: '0.62rem' }}>Pro</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {/* Main Help Center Pane */}
      <main className="container" style={{ display: 'grid', gap: '1.5rem', alignContent: 'start' }}>
        {q ? (
          <>
            <h1 style={{ margin: 0 }}>Search results for "{search}" ({searchResults.length})</h1>
            <div className="grid-2">
              {searchResults.map(({ cat, article }) => (
                <div
                  key={`${cat.slug}-${article.slug}`}
                  className="card"
                  style={{ cursor: 'pointer', display: 'grid', gap: '0.35rem' }}
                  onClick={() => {
                    setSearch('');
                    navigate(`/help/${cat.slug}/${article.slug}`);
                  }}
                >
                  <span className="pill" style={{ width: 'fit-content' }}>{cat.icon} {cat.name}</span>
                  <h3 style={{ margin: '0.2rem 0 0' }}>{article.title}</h3>
                  <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>{article.summary}</p>
                </div>
              ))}
            </div>
          </>
        ) : activeArticle && activeCategory ? (
          <article style={{ display: 'grid', gap: '1.25rem', maxWidth: 780 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem' }} className="muted">
              <button className="btn btn-sm" onClick={() => navigate('/help')}>&#8592; Help center</button>
              <span>/</span>
              <span>{activeCategory.icon} {activeCategory.name}</span>
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <h1 style={{ margin: 0 }}>{activeArticle.title}</h1>
                {activeArticle.proOnly && <span className="pill">Pro</span>}
              </div>
              <p className="muted" style={{ fontSize: '1.02rem', marginTop: '0.45rem' }}>{activeArticle.summary}</p>
            </div>
            {activeArticle.sections.map((sec) => (
              <div key={sec.heading} className="card" style={{ display: 'grid', gap: '0.4rem' }}>
                <h2 style={{ margin: 0, fontSize: '1.1rem' }}>{sec.heading}</h2>
                <p style={{ margin: 0, color: 'var(--text-soft)' }}>{sec.body}</p>
              </div>
            ))}
            {activeCategory.slug === 'elements' && (
              <div>
                <button className="btn btn-primary" onClick={() => navigate(`/widgets/${activeArticle.slug}`)}>
                  Try {activeArticle.title} in Playground &rarr;
                </button>
              </div>
            )}
            {activeArticle.slug === 'editor-tour' && (
              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                <button
                  className="btn btn-primary"
                  onClick={async () => {
                    try {
                      const list = await api.listStories();
                      if (list.stories[0]) {
                        navigate(`/editor/${list.stories[0].id}?tour=1`);
                        return;
                      }
                      const created = await api.createStory({ templateId: 'data-storytelling-flagship' });
                      navigate(`/editor/${created.story.id}?tour=1`);
                    } catch {
                      navigate('/auth/login');
                    }
                  }}
                >
                  Launch Interactive Tour in Editor &rarr;
                </button>
              </div>
            )}
          </article>
        ) : (
          <>
            <div>
              <span className="pill">{HELP_CATEGORIES.length} Categories · {TOTAL_HELP_ARTICLES} Articles</span>
              <h1 style={{ margin: '0.4rem 0 0.2rem' }}>Help center</h1>
              <p className="muted" style={{ margin: 0 }}>Guides for scene planning, the 2-pane editor, all widgets, publishing, WordPress, Shopify, and MCP.</p>
            </div>

            {/* Start here (5 cards) */}
            <section style={{ display: 'grid', gap: '0.75rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Start here</h2>
              <div className="grid-3">
                {START_HERE_CARDS.map((c) => (
                  <div
                    key={c.articleSlug}
                    className="card"
                    style={{ cursor: 'pointer', display: 'grid', gap: '0.35rem' }}
                    onClick={() => navigate(`/help/${c.categorySlug}/${c.articleSlug}`)}
                  >
                    <strong style={{ fontSize: '0.96rem' }}>{c.title}</strong>
                    <span className="muted" style={{ fontSize: '0.82rem' }}>{c.subtitle}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* All topics (16 category cards) */}
            <section style={{ display: 'grid', gap: '0.75rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.1rem' }}>All topics ({HELP_CATEGORIES.length})</h2>
              <div className="grid-3">
                {HELP_CATEGORIES.map((cat) => (
                  <div
                    key={cat.slug}
                    className="card"
                    style={{ cursor: 'pointer', display: 'grid', gap: '0.45rem' }}
                    onClick={() => {
                      setOpenCats((prev) => ({ ...prev, [cat.slug]: true }));
                      navigate(`/help/${cat.slug}/${cat.articles[0].slug}`);
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>{cat.icon} {cat.name}</strong>
                      <span className="pill">{cat.articles.length}</span>
                    </div>
                    <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>{cat.description}</p>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
