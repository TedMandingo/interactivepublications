import React, { useEffect, useState } from 'react';
import { api } from '../api.ts';
import type { Template, WidgetDefinition } from '../../core/types.ts';
import type { PlanSpec } from '../../core/pricing.ts';

type Props = {
  route: string;
  navigate: (to: string) => void;
  onUseTemplate: (templateId: string) => void;
  onStartGeneratedStory: (storyId: string) => void;
  isAuthed: boolean;
};

export function MarketingPage({ route, navigate, onUseTemplate, isAuthed }: Props) {
  const [widgets, setWidgets] = useState<WidgetDefinition[]>([]);
  const [counts, setCounts] = useState({ public: 35, mcp: 35, total: 40 });
  const [templates, setTemplates] = useState<Template[]>([]);
  const [categories, setCategories] = useState<Array<{ name: string; slug: string; exampleFocus: string; accent: string }>>([]);
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [tplQuery, setTplQuery] = useState<string>('');
  const [tplScope, setTplScope] = useState<'public' | 'flagship'>('public');
  const [heroPrompt, setHeroPrompt] = useState<string>('');
  const [pricing, setPricing] = useState<{
    plans: PlanSpec[];
    competitors: Array<{ slug: string; name: string; tagline: string; rows: Array<{ feature: string; us: string; them: string }> }>;
    disclosure: string;
  } | null>(null);
  const [interval, setInterval] = useState<'yearly' | 'monthly'>('yearly');

  // Tool Maker form state (/tools/<category>-maker/)
  const [makerTitle, setMakerTitle] = useState('');
  const [makerAbout, setMakerAbout] = useState('');
  const [makerData, setMakerData] = useState('');
  const [makerUrl, setMakerUrl] = useState('');
  const [makerCta, setMakerCta] = useState('');

  useEffect(() => {
    api.getWidgets().then((d) => {
      setWidgets(d.widgets.filter((w) => !w.editorOnly));
      setCounts(d.counts);
    });
    api.getTemplates().then((d) => {
      setTemplates(d.templates);
      setCategories(d.categories);
    });
    api.getPricing().then((d) => setPricing(d));
  }, []);

  // /vs/<competitor>
  if (route.startsWith('/vs/')) {
    const slug = route.slice(4).replace(/\/+$/, '');
    const comp = pricing?.competitors.find((c) => c.slug === slug) ?? pricing?.competitors[0];
    return (
      <div className="container">
        <button className="btn btn-sm" onClick={() => navigate('/')}>&#8592; Back to Home</button>
        <div style={{ marginTop: '1.25rem' }}>
          <span className="pill">Comparison</span>
          <h1>ScrollCraft vs {comp?.name ?? slug}</h1>
          <p className="muted">{comp?.tagline}</p>
          {comp && (
            <div className="card" style={{ marginTop: '1rem', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left' }}>
                    <th style={{ padding: '0.75rem' }}>Capability</th>
                    <th style={{ padding: '0.75rem', color: '#0077ff' }}>ScrollCraft</th>
                    <th style={{ padding: '0.75rem' }}>{comp.name}</th>
                  </tr>
                </thead>
                <tbody>
                  {comp.rows.map((r) => (
                    <tr key={r.feature} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '0.75rem', fontWeight: 600 }}>{r.feature}</td>
                      <td style={{ padding: '0.75rem' }}>{r.us}</td>
                      <td style={{ padding: '0.75rem', color: 'var(--muted)' }}>{r.them}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted" style={{ fontSize: '0.82rem', marginTop: '1rem' }}>
            Disclosure: {pricing?.disclosure}
          </p>
        </div>
      </div>
    );
  }

  // /tools/<category>-maker
  if (route.startsWith('/tools/')) {
    const catSlug = route.replace('/tools/', '').replace(/-maker\/?$/, '');
    const cat = categories.find((c) => c.slug === catSlug) ?? categories[0];
    const catTemplates = templates.filter((t) => !cat || t.categorySlug === cat.slug).slice(0, 5);
    const hashMatch = window.location.hash.match(/t=([^&]+)/);
    const preselectedTpl = hashMatch?.[1] || catTemplates[0]?.id;

    return (
      <div className="container">
        <span className="pill">Free {cat?.name ?? 'Story'} Maker</span>
        <h1>Turn a prompt, URL, or CSV into a {cat?.name ?? 'Scroll'} Story</h1>
        <p className="muted">{cat?.exampleFocus}</p>

        <div className="grid-2" style={{ marginTop: '1.5rem', alignItems: 'start' }}>
          <div className="card" style={{ display: 'grid', gap: '0.85rem' }}>
            <div>
              <label className="label">Story Title</label>
              <input className="input" value={makerTitle} onChange={(e) => setMakerTitle(e.target.value)} placeholder={`2026 ${cat?.name ?? 'Impact'} Story`} />
            </div>
            <div>
              <label className="label">What it's about (1-2 sentences)</label>
              <textarea className="textarea" rows={3} value={makerAbout} onChange={(e) => setMakerAbout(e.target.value)} placeholder="Describe your narrative arc or key thesis..." />
            </div>
            <div>
              <label className="label">What the data is about (optional numbers/dataset)</label>
              <input className="input" value={makerData} onChange={(e) => setMakerData(e.target.value)} placeholder="e.g. Q1: 120, Q2: 195, Q3: 260, Q4: 340" />
            </div>
            <div>
              <label className="label">Or paste a URL to import</label>
              <input className="input" value={makerUrl} onChange={(e) => setMakerUrl(e.target.value)} placeholder="https://..." />
            </div>
            <div>
              <label className="label">Optional CTA link</label>
              <input className="input" value={makerCta} onChange={(e) => setMakerCta(e.target.value)} placeholder="https://yoursite.com/signup" />
            </div>
            <button
              className="btn btn-primary"
              onClick={() => {
                localStorage.setItem(
                  'scrollcraft_pending_brief',
                  JSON.stringify({
                    title: makerTitle || `${cat?.name ?? 'Scroll'} Story`,
                    description: makerAbout || cat?.exampleFocus || '',
                    datasetLine: makerData,
                    sourceUrl: makerUrl,
                    ctaUrl: makerCta,
                    templateId: preselectedTpl,
                  }),
                );
                navigate(isAuthed ? '/app' : '/login');
              }}
            >
              Plan & Build Story (Free 50-credit starter)
            </button>
          </div>

          <div style={{ display: 'grid', gap: '0.85rem' }}>
            <h3 style={{ margin: 0 }}>Ready-to-edit {cat?.name} templates</h3>
            {catTemplates.map((tpl) => (
              <div key={tpl.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                <div>
                  <strong>{tpl.title}</strong>
                  <div className="muted" style={{ fontSize: '0.82rem' }}>{tpl.summary}</div>
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexShrink: 0 }}>
                  <a className="btn btn-sm" href={`/templates/${tpl.id}/preview`} target="_blank" rel="noreferrer">Preview</a>
                  <button className="btn btn-sm btn-primary" onClick={() => onUseTemplate(tpl.id)}>Use this</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // /templates gallery
  if (route === '/templates') {
    const q = tplQuery.trim().toLowerCase();
    const visible = templates.filter((t) => {
      if (selectedCat !== 'all' && t.categorySlug !== selectedCat) return false;
      if (tplScope === 'flagship' && !t.isFlagship) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.category.toLowerCase().includes(q)) return false;
      return true;
    });
    return (
      <div className="container">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <span className="pill">{templates.length} Templates · {categories.length} Categories</span>
            <h1 style={{ marginBottom: '0.25rem' }}>Templates</h1>
            <p className="muted" style={{ margin: 0 }}>Every template renders live with zero login required.</p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button className={`btn btn-sm ${tplScope === 'public' ? 'btn-primary' : ''}`} onClick={() => setTplScope('public')}>Public ({templates.length})</button>
            <button className={`btn btn-sm ${tplScope === 'flagship' ? 'btn-primary' : ''}`} onClick={() => setTplScope('flagship')}>Flagship ({categories.length})</button>
            <input
              className="input"
              style={{ width: 220 }}
              placeholder="Search templates..."
              value={tplQuery}
              onChange={(e) => setTplQuery(e.target.value)}
            />
          </div>
        </div>

        {/* Horizontal Category Count Chips (Image 2 inspiration) */}
        <div className="cat-chip-strip" style={{ marginTop: '1rem' }}>
          <button
            className={`cat-chip ${selectedCat === 'all' ? 'active' : ''}`}
            onClick={() => setSelectedCat('all')}
          >
            <div style={{ fontSize: '0.78rem', fontWeight: 600, opacity: 0.78 }}>All</div>
            <div className="cat-chip-count">{templates.length}</div>
          </button>
          {categories.map((c) => {
            const count = templates.filter((t) => t.categorySlug === c.slug).length;
            return (
              <button
                key={c.slug}
                className={`cat-chip ${selectedCat === c.slug ? 'active' : ''}`}
                onClick={() => setSelectedCat(c.slug)}
              >
                <div style={{ fontSize: '0.78rem', fontWeight: 600, opacity: 0.78, whiteSpace: 'nowrap' }}>{c.name}</div>
                <div className="cat-chip-count">{count}</div>
              </button>
            );
          })}
        </div>

        <div className="grid-3" style={{ marginTop: '1rem' }}>
          {visible.slice(0, 60).map((tpl) => (
            <div key={tpl.id} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.75rem' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.4rem' }}>
                  <span className="pill">{tpl.category}</span>
                  <span className="muted" style={{ fontSize: '0.74rem' }}>{tpl.isFlagship ? 'Flagship' : 'Public'}</span>
                </div>
                <h3 style={{ margin: '0.6rem 0 0.25rem' }}>{tpl.title}</h3>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                <a className="btn btn-sm" href={`/preview/template/${tpl.id}`} target="_blank" rel="noreferrer">Preview</a>
                <button className="btn btn-sm btn-primary" onClick={() => onUseTemplate(tpl.id)}>Use template</button>
                <button className="btn btn-sm" onClick={() => navigate(`/tools/${tpl.categorySlug}-maker/#t=${tpl.id}`)}>Maker</button>
              </div>
            </div>
          ))}
        </div>
        {visible.length > 60 && (
          <p className="muted" style={{ marginTop: '1rem' }}>Showing first 60 of {visible.length} templates. Search or click a category chip above to narrow down.</p>
        )}
      </div>
    );
  }

  // Home marketing page
  return (
    <div className="container" style={{ display: 'grid', gap: '3rem' }}>
      <section style={{ textAlign: 'center', padding: '1.5rem 0' }}>
        <span className="pill">{counts.public} Widgets · {templates.length} Templates · MCP Ready</span>
        <h1 style={{ fontSize: 'clamp(2.1rem, 4.6vw, 3.6rem)', maxWidth: 820, margin: '0.9rem auto', lineHeight: 1.08 }}>
          Describe your story &rarr; AI plans every scene &rarr; edit visually &rarr; publish with one click
        </h1>
        <p className="muted" style={{ maxWidth: 640, margin: '0 auto 1.5rem', fontSize: '1.04rem' }}>
          Turn a prompt, URL, PDF, Word doc, or CSV into a deterministic scroll-driven page. Manual edits are always free; pay only when generating new AI media.
        </p>

        <div className="composer-box" style={{ maxWidth: 720, margin: '0 auto', textAlign: 'left' }}>
          <input
            className="input"
            placeholder="Describe what you want to build..."
            value={heroPrompt}
            onChange={(e) => setHeroPrompt(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              {[
                ['Annual Report', 'Annual report with solar/wind growth charts'],
                ['CSV Data Story', 'Turn quarterly metrics into step-by-step charts'],
                ['Architecture Monograph', 'Visual story with split scroll and bento grid'],
              ].map(([label, text]) => (
                <button key={label} type="button" className="kind-chip" onClick={() => setHeroPrompt(text)}>
                  {label}
                </button>
              ))}
            </div>
            <button
              className="btn btn-primary"
              onClick={() => {
                if (heroPrompt.trim()) {
                  localStorage.setItem(
                    'scrollcraft_pending_brief',
                    JSON.stringify({ title: heroPrompt.slice(0, 60), description: heroPrompt }),
                  );
                }
                navigate(isAuthed ? '/app' : '/auth/login');
              }}
            >
              Start with 50 Credits &rarr;
            </button>
          </div>
        </div>
      </section>

      {/* Problem Grid */}
      <section>
        <h2>Why teams switch from static pages & enterprise suites</h2>
        <div className="grid-3">
          {[
            ['Scroll effects need a developer', 'Ship frame-scrubbed heroes, sticky splits, and animated charts without writing custom IntersectionObserver code.'],
            ['Flat pages lose readers', 'Reveal one finding per scroll step so readers stay 3–5 minutes instead of bouncing on a wall of text.'],
            ['Deadlines don’t wait', 'Ingest a URL, PDF, or CSV into an editable storyboard in seconds, then build in 3–5 minutes.'],
            ['Studios cost thousands', 'Self-serve starting at $10/mo billed yearly—and manual edits never spend credits.'],
            ['Data stays stuck in spreadsheets', '11 scroll-aware charts turn CSV numbers into step-by-step visual stories with accessible HTML tables.'],
          ].map(([title, desc]) => (
            <div key={title} className="card">
              <h3 style={{ marginTop: 0 }}>{title}</h3>
              <p className="muted" style={{ marginBottom: 0 }}>{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Widget Showcase */}
      <section>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h2 style={{ marginBottom: '0.2rem' }}>{counts.public} Free Interactive Widgets</h2>
            <p className="muted" style={{ margin: 0 }}>Customize any widget live, copy self-contained HTML, or invoke over MCP ({counts.mcp} MCP-renderable).</p>
          </div>
          <button className="btn" onClick={() => navigate('/widgets/scroll-video')}>Explore all widgets &#8594;</button>
        </div>
        <div className="grid-3" style={{ marginTop: '1rem' }}>
          {widgets.slice(0, 9).map((w) => (
            <div key={w.type} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.6rem' }}>
              <div>
                <span className="pill">{w.group}</span>
                <h3 style={{ margin: '0.5rem 0 0.25rem' }}>{w.name}</h3>
                <p className="muted" style={{ fontSize: '0.84rem', margin: 0 }}>{w.summary}</p>
              </div>
              <button className="btn btn-sm" onClick={() => navigate(`/widgets/${w.type}`)}>Customize in Playground</button>
            </div>
          ))}
        </div>
      </section>

      {/* Testimonials */}
      <section>
        <h2>Built for solo operators & lean teams</h2>
        <div className="grid-2">
          {[
            ['Researcher', '“We uploaded a 40-page PDF and edited the scene plan before building—saved two weeks of front-end work.”'],
            ['Editor-in-Chief', '“Pasting our published story URL directly into WordPress auto-embeds cleanly with zero scroll traps.”'],
            ['Head of Marketing', '“Every manual copy tweak is free, so our team iterates all week without burning credits.”'],
            ['Creative Director', '“One widget schema powers the playground, editor, MCP agent, and .zip exports identically.”'],
          ].map(([role, quote]) => (
            <div key={role} className="card">
              <span className="pill">{role}</span>
              <p style={{ marginBottom: 0, fontSize: '1.02rem' }}>{quote}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing */}
      {pricing && (
        <section id="pricing">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <h2 style={{ marginBottom: '0.2rem' }}>Simple, single-axis Pro pricing</h2>
              <p className="muted" style={{ margin: 0 }}>Every Pro tier unlocks all features (unlimited stories, custom domain, no watermark, .zip, teams) — only monthly credits differ.</p>
            </div>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <button className={`btn btn-sm ${interval === 'yearly' ? 'btn-primary' : ''}`} onClick={() => setInterval('yearly')}>Yearly (Save ~17%)</button>
              <button className={`btn btn-sm ${interval === 'monthly' ? 'btn-primary' : ''}`} onClick={() => setInterval('monthly')}>Monthly</button>
            </div>
          </div>
          <div className="grid-3" style={{ marginTop: '1.25rem', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            {pricing.plans.map((p) => {
              const price = interval === 'yearly' ? p.yearlyPricePerMonthUsd : p.monthlyPriceUsd;
              return (
                <div key={p.id} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1rem' }}>
                  <div>
                    <h3 style={{ marginTop: 0 }}>{p.name}</h3>
                    <div style={{ fontSize: '2rem', fontWeight: 800 }}>
                      ${price}<span className="muted" style={{ fontSize: '0.9rem', fontWeight: 400 }}>/mo</span>
                    </div>
                    <p className="muted" style={{ fontSize: '0.84rem' }}>
                      {p.id === 'free' ? `${p.oneTimeCredits} one-time credits (≈1 story)` : `${p.creditsPerMonth.toLocaleString()} credits/month`}
                    </p>
                    <ul style={{ paddingLeft: '1.1rem', fontSize: '0.84rem', color: 'var(--muted)' }}>
                      <li>{p.maxPublishedStories ? `${p.maxPublishedStories} published story` : 'Unlimited published stories'}</li>
                      <li>{p.customDomain ? 'Custom domain + TLS' : 'Subdomain hosting + watermark'}</li>
                      <li>{p.zipExport ? 'Standalone .zip export' : 'Free widget HTML export'}</li>
                      <li>{p.teamWorkspace ? 'Shared team workspace' : 'Solo workspace'}</li>
                    </ul>
                  </div>
                  <button className="btn btn-primary" onClick={() => navigate(isAuthed ? '/settings?tab=billing' : '/login')}>
                    {p.id === 'free' ? 'Start Free' : `Choose ${p.name}`}
                  </button>
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem', flexWrap: 'wrap' }}>
            <span className="muted" style={{ fontSize: '0.85rem', alignSelf: 'center' }}>Compare vs:</span>
            {pricing.competitors.map((c) => (
              <button key={c.slug} className="btn btn-sm" onClick={() => navigate(`/vs/${c.slug}`)}>vs {c.name}</button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
