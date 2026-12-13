import React, { useEffect, useState } from 'react';
import { api } from '../api.ts';
import type { Page, Section, Story, Template, WidgetDefinition, WidgetType } from '../../core/types.ts';
import { checkTokenContrast, SUPPORTED_FONTS } from '../../core/theme.ts';
import { CREDIT_COSTS } from '../../core/pricing.ts';
import type { ScenePlan } from '../../core/generation.ts';
import { SchemaForm } from '../components/SchemaForm.tsx';
import { UNSPLASH_ARCHITECTURE_PHOTOS } from '../../core/dummy-content.ts';

type Props = {
  storyId?: string;
  navigate: (to: string) => void;
  onBalanceChange: (bal: number) => void;
  balance: number;
};

type SampleItem = {
  filename: string;
  title: string;
  kind: 'csv' | 'markdown' | 'json';
  description: string;
  byteSize: number;
  downloadUrl: string;
  content: string;
};

const BUILTIN_MEDIA = [
  ...UNSPLASH_ARCHITECTURE_PHOTOS.map((p) => ({ label: p.title, url: p.url, preview: p.url })),
  { label: 'Sample Plate 1', url: 'https://images.scrollcraft.local/sample-1.svg', preview: '/app-assets/samples/sample-1.svg' },
  { label: 'Sample Plate 2', url: 'https://images.scrollcraft.local/sample-2.svg', preview: '/app-assets/samples/sample-2.svg' },
  { label: 'Sample Plate 3', url: 'https://images.scrollcraft.local/sample-3.svg', preview: '/app-assets/samples/sample-3.svg' },
  { label: 'Sample Plate 4', url: 'https://images.scrollcraft.local/sample-4.svg', preview: '/app-assets/samples/sample-4.svg' },
  { label: 'Rocket Frame 01', url: 'https://cdn.scrollcraft.local/app-assets/widgets/rocket-v2/frames/0001.jpg', preview: '/app-assets/widgets/rocket-v2/frames/0001.jpg' },
];

const PRIMARY_KINDS = [
  'Landing page',
  'Sales proposal',
  'Case study',
  'Annual report',
  'Blog',
  'Product page',
  'Brand page',
];

const MORE_KINDS = [
  'Data storytelling', 'Newspaper', 'Digital magazine', 'Timeline', 'One pager',
  'About me', 'Event', 'Non-profit campaign', 'Brand style guide', 'Project timeline',
  'Sponsored story', 'Action plan', 'Brochure', 'Product launch', 'Press release',
  'SMART goals', 'Procedure', 'Job description', 'About us', 'Announcement',
  'Campaign plan', 'Executive summary', 'Improvement plan',
];

export function EditorPage({ storyId, navigate, onBalanceChange, balance }: Props) {
  const [stories, setStories] = useState<Story[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [samples, setSamples] = useState<SampleItem[]>([]);
  const [story, setStory] = useState<Story | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const [undoStack, setUndoStack] = useState<Page[]>([]);
  const [redoStack, setRedoStack] = useState<Page[]>([]);
  const [selectedSecId, setSelectedSecId] = useState<string>('');

  // Original 2-pane left sidebar state
  const [leftPanel, setLeftPanel] = useState<'sections' | 'add' | 'inspector' | 'styles' | 'header' | 'footer' | 'settings'>('sections');
  const [addSearch, setAddSearch] = useState('');
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  const [editorNotice, setEditorNotice] = useState<string | null>(null);
  const [inspectorMode, setInspectorMode] = useState<'widget' | 'section'>('widget');
  const [spreadsheetPaste, setSpreadsheetPaste] = useState('');
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('edit');
  const [mobileView, setMobileView] = useState<boolean>(false);
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [widgets, setWidgets] = useState<WidgetDefinition[]>([]);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [insertAfterIndex, setInsertAfterIndex] = useState<number | null>(null);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [showStoryMenu, setShowStoryMenu] = useState(false);
  const [showTour, setShowTour] = useState<boolean>(() => new URLSearchParams(window.location.search).get('tour') === '1');
  const [tourStep, setTourStep] = useState(0);
  const [showGenModal, setShowGenModal] = useState(false);
  const [publishSlug, setPublishSlug] = useState('');
  const [aiPromptText, setAiPromptText] = useState('');
  const [submissions, setSubmissions] = useState<Array<{ id: string; name: string; email: string; message: string; createdAt: string }>>([]);
  const [uploadedMedia, setUploadedMedia] = useState<Array<{ label: string; url: string; preview: string }>>([]);

  // Dashboard "What do you want to build?" composer state
  const [dashPrompt, setDashPrompt] = useState('');
  const [showInlineTemplates, setShowInlineTemplates] = useState(false);
  const [showMoreKinds, setShowMoreKinds] = useState(false);
  const [selectedKind, setSelectedKind] = useState('');
  const [bgMusic, setBgMusic] = useState('none');
  const [aiPowerSpeed, setAiPowerSpeed] = useState('standard_default');

  // AI Generation 4-stage modal state
  const [genMode, setGenMode] = useState<'prompt' | 'url' | 'upload'>('prompt');
  const [genTitle, setGenTitle] = useState('');
  const [genDesc, setGenDesc] = useState('');
  const [genData, setGenData] = useState('');
  const [genUrl, setGenUrl] = useState('');
  const [genUploadText, setGenUploadText] = useState('');
  const [genJobId, setGenJobId] = useState<string | null>(null);
  const [scenePlan, setScenePlan] = useState<ScenePlan | null>(null);
  const [genBusy, setGenBusy] = useState(false);

  useEffect(() => {
    api.getWidgets().then((d) => setWidgets(d.widgets));
    api.listStories().then((d) => setStories(d.stories));
    api.getTemplates().then((d) => setTemplates(d.templates.slice(0, 4))).catch(() => {});
    api.getSamples().then((d) => setSamples(d.samples)).catch(() => {});

    const pendingRaw = localStorage.getItem('scrollcraft_pending_brief');
    if (pendingRaw) {
      localStorage.removeItem('scrollcraft_pending_brief');
      try {
        const p = JSON.parse(pendingRaw) as { title?: string; description?: string; datasetLine?: string; sourceUrl?: string };
        setGenTitle(p.title || '');
        setGenDesc(p.description || '');
        setGenData(p.datasetLine || '');
        setGenUrl(p.sourceUrl || '');
        setShowGenModal(true);
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    if (!storyId) return;
    api
      .getStory(storyId)
      .then((d) => {
        setStory(d.story);
        setPage(d.story.page);
        setSelectedSecId(d.story.page.sections[0]?.id || '');
        setPublishSlug(d.story.slug || d.story.page.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
        setUndoStack([]);
        setRedoStack([]);
      })
      .catch((e) => setErrorMsg(e instanceof Error ? e.message : 'Failed to load story'));
    api.listSubmissions(storyId).then((r) => setSubmissions(r.submissions)).catch(() => {});
  }, [storyId]);

  useEffect(() => {
    if (!story || !page) return;
    const t = setTimeout(() => {
      api
        .renderStory(story.id, page, editorMode === 'edit' ? selectedSecId : undefined)
        .then((r) => setPreviewHtml(r.html))
        .catch((e) => setErrorMsg(e instanceof Error ? e.message : 'Render error'));
    }, 180);
    return () => clearTimeout(t);
  }, [story?.id, page, editorMode, selectedSecId]);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.data && typeof ev.data === 'object' && ev.data.type === 'sc:select-section' && typeof ev.data.sectionId === 'string') {
        setSelectedSecId(ev.data.sectionId);
        setLeftPanel('inspector');
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  useEffect(() => {
    if (!story || !page || saveState !== 'saving') return;
    const t = setTimeout(() => {
      api
        .updateStory(story.id, page)
        .then((res) => {
          setStory(res.story);
          setSaveState('saved');
          setErrorMsg(null);
        })
        .catch((e) => {
          setSaveState('error');
          setErrorMsg(e instanceof Error ? e.message : 'Validation failed');
        });
    }, 450);
    return () => clearTimeout(t);
  }, [page, saveState, story?.id]);

  const commitPage = (nextPage: Page) => {
    if (page) {
      setUndoStack((u) => [...u.slice(-24), page]);
      setRedoStack([]);
    }
    setPage(nextPage);
    setSaveState('saving');
  };

  const undo = () => {
    if (!undoStack.length || !page) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, page]);
    setPage(prev);
    setSaveState('saving');
  };

  const redo = () => {
    if (!redoStack.length || !page) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, page]);
    setPage(next);
    setSaveState('saving');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showTour) setShowTour(false);
        else if (editorMode === 'preview') setEditorMode('edit');
        else if (leftPanel === 'inspector') setLeftPanel('sections');
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editorMode, leftPanel, showTour, undoStack, redoStack, page]);

  // ── HOME DASHBOARD (matched 100% to app.scrollytelling.ai/) ─────────────────
  if (!storyId || !story || !page) {
    const startPlanFromComposer = async (modeOverride?: 'url' | 'upload') => {
      if (modeOverride) {
        setGenMode(modeOverride);
        setShowGenModal(true);
        return;
      }
      if (!dashPrompt.trim()) return;
      setGenBusy(true);
      try {
        const res = await api.planGeneration({
          brief: {
            title: selectedKind ? `${selectedKind}: ${dashPrompt.slice(0, 50)}` : dashPrompt.slice(0, 65),
            description: dashPrompt,
          },
        });
        setGenJobId(res.job.id);
        if (res.job.scenePlan) setScenePlan(res.job.scenePlan);
        setShowGenModal(true);
      } finally {
        setGenBusy(false);
      }
    };

    return (
      <div className="container" style={{ display: 'grid', gap: '2.25rem', maxWidth: 960 }}>
        {/* Prompt Composer Section */}
        <section style={{ textAlign: 'center', paddingTop: '1rem' }}>
          <h1 style={{ fontSize: 'clamp(1.75rem, 3.5vw, 2.5rem)', margin: '0 0 0.45rem' }}>What do you want to build?</h1>
          <p className="muted" style={{ margin: '0 auto 1.35rem', maxWidth: 540 }}>
            Describe it in a sentence or two. Add a link or files if you have material.
          </p>

          <div className="composer-box" style={{ textAlign: 'left' }}>
            <textarea
              className="textarea"
              rows={3}
              style={{ border: 0, background: 'transparent', padding: '0.25rem', resize: 'vertical' }}
              placeholder="Describe what you want to build"
              value={dashPrompt}
              onChange={(e) => setDashPrompt(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button className="btn btn-sm" onClick={() => startPlanFromComposer('upload')}>Files</button>
                <button className="btn btn-sm" onClick={() => startPlanFromComposer('url')}>Link</button>
              </div>
              <button
                className="btn btn-sm btn-primary"
                disabled={!dashPrompt.trim() || genBusy}
                onClick={() => startPlanFromComposer()}
              >
                {genBusy ? 'Planning...' : 'Send'}
              </button>
            </div>
          </div>

          {/* Options bar below composer */}
          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.85rem' }}>
            <button className={`btn btn-sm ${showInlineTemplates ? 'btn-primary' : ''}`} onClick={() => setShowInlineTemplates(!showInlineTemplates)}>
              Templates
            </button>
            <select className="select" style={{ width: 'auto', padding: '0.32rem 0.7rem', fontSize: '0.8rem' }} value={bgMusic} onChange={(e) => setBgMusic(e.target.value)}>
              <option value="none">No background music</option>
              <option value="auto">Pick for me</option>
              <option value="library">Choose from library...</option>
            </select>
            <select className="select" style={{ width: 'auto', padding: '0.32rem 0.7rem', fontSize: '0.8rem' }} value={aiPowerSpeed} onChange={(e) => setAiPowerSpeed(e.target.value)}>
              <option value="standard_default">Standard · Default</option>
              <option value="lite_express">Lite · Express</option>
              <option value="max_research">Max (+25 credits) · Research</option>
            </select>
          </div>

          {/* Inline Start from a template */}
          {showInlineTemplates && (
            <div className="card" style={{ marginTop: '1rem', textAlign: 'left', display: 'grid', gap: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>Start from a template</strong>
                <button className="btn btn-sm" onClick={() => navigate('/templates')}>Browse all templates</button>
              </div>
              <div className="grid-2">
                {templates.map((tpl) => (
                  <div key={tpl.id} className="recon-row">
                    <div>
                      <div style={{ fontWeight: 600 }}>{tpl.title}</div>
                      <div className="muted" style={{ fontSize: '0.75rem' }}>{tpl.category}</div>
                    </div>
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={async () => {
                        const res = await api.createStory({ templateId: tpl.id });
                        navigate(`/editor/${res.story.id}`);
                      }}
                    >
                      Use
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Kinds of page */}
          <div style={{ marginTop: '1.25rem' }}>
            <div className="muted" style={{ fontSize: '0.76rem', marginBottom: '0.5rem' }}>Kinds of page</div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              {(showMoreKinds ? [...PRIMARY_KINDS, ...MORE_KINDS] : PRIMARY_KINDS).map((kind) => (
                <button
                  key={kind}
                  className={`kind-chip ${selectedKind === kind ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedKind(kind);
                    if (!dashPrompt) setDashPrompt(`Create a ${kind.toLowerCase()} story about `);
                  }}
                >
                  {kind}
                </button>
              ))}
              <button className="kind-chip" onClick={() => setShowMoreKinds(!showMoreKinds)}>
                {showMoreKinds ? 'Less' : 'More'}
              </button>
            </div>
          </div>

          <div style={{ marginTop: '1.15rem' }}>
            <button
              className="btn btn-sm"
              onClick={async () => {
                const res = await api.createStory({ templateId: 'data-storytelling-flagship' });
                navigate(`/editor/${res.story.id}`);
              }}
            >
              Create without AI
            </button>
          </div>
        </section>

        {/* Your stories */}
        <section style={{ display: 'grid', gap: '0.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Your stories</h2>
            <span className="muted" style={{ fontSize: '0.8rem' }}>{stories.length} total</span>
          </div>
          <div className="grid-3">
            {stories.map((st) => (
              <div key={st.id} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.8rem' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <span className="pill">{st.status}</span>
                    <span className="muted" style={{ fontSize: '0.75rem' }}>{st.origin}</span>
                  </div>
                  <h3 style={{ margin: '0.6rem 0 0.2rem', fontSize: '1rem' }}>{st.page.title}</h3>
                  <div className="muted" style={{ fontSize: '0.8rem' }}>{st.page.sections.length} sections</div>
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <button className="btn btn-sm btn-primary" onClick={() => navigate(`/editor/${st.id}`)}>Open</button>
                  <button
                    className="btn btn-sm"
                    onClick={async () => {
                      const res = await api.duplicateStory(st.id);
                      setStories((prev) => [res.story, ...prev]);
                    }}
                  >
                    Duplicate
                  </button>
                  {st.status === 'published' && st.slug && (
                    <a className="btn btn-sm" href={`/s/${st.slug}`} target="_blank" rel="noreferrer">Live</a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Download Dummy Content */}
        <section className="card" style={{ display: 'grid', gap: '0.85rem' }}>
          <div>
            <span className="pill">Sample Data &amp; Architecture Portfolio</span>
            <h3 style={{ margin: '0.4rem 0 0.15rem' }}>Download Dummy Content</h3>
            <p className="muted" style={{ margin: 0, fontSize: '0.83rem' }}>
              Download sample CSV, Markdown, or JSON story configs (including 12 Unsplash architecture &amp; interior photos) or load them directly.
            </p>
          </div>
          <div className="grid-2">
            {samples.map((smp) => (
              <div key={smp.filename} className="recon-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.55rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '0.88rem' }}>{smp.title}</strong>
                  <span className="pill">{smp.kind.toUpperCase()}</span>
                </div>
                <div className="muted" style={{ fontSize: '0.78rem' }}>{smp.description}</div>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <a className="btn btn-sm" href={smp.downloadUrl} download={smp.filename}>Download</a>
                  {smp.kind === 'json' ? (
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={async () => {
                        const parsed = JSON.parse(smp.content) as Page;
                        const res = await api.createStory({ page: parsed });
                        navigate(`/editor/${res.story.id}`);
                      }}
                    >
                      Open in Editor
                    </button>
                  ) : (
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={() => {
                        setGenMode('upload');
                        setGenTitle(smp.title.replace(/\s*\(.*?\)$/, ''));
                        setGenUploadText(smp.content);
                        setShowGenModal(true);
                      }}
                    >
                      Use in AI Plan
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {showGenModal && renderGenerationModal()}
      </div>
    );
  }

  function renderGenerationModal() {
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.78)', backdropFilter: 'blur(6px)', zIndex: 80, display: 'grid', placeItems: 'center', padding: '1rem' }}>
        <div className="card" style={{ width: '100%', maxWidth: 760, maxHeight: '90vh', overflowY: 'auto', display: 'grid', gap: '1rem', background: 'var(--surface-solid)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0 }}>AI Story Generator (4 Stages)</h2>
            <button className="btn btn-sm" onClick={() => { setShowGenModal(false); setScenePlan(null); }}>Close</button>
          </div>

          {!scenePlan ? (
            <>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                <button className={`btn btn-sm ${genMode === 'prompt' ? 'btn-primary' : ''}`} onClick={() => setGenMode('prompt')}>Prompt</button>
                <button className={`btn btn-sm ${genMode === 'url' ? 'btn-primary' : ''}`} onClick={() => setGenMode('url')}>Paste URL</button>
                <button className={`btn btn-sm ${genMode === 'upload' ? 'btn-primary' : ''}`} onClick={() => setGenMode('upload')}>Upload CSV / Doc</button>
              </div>
              <div>
                <label className="label">Story Title</label>
                <input className="input" value={genTitle} onChange={(e) => setGenTitle(e.target.value)} placeholder="e.g. 2026 Clean Energy Report" />
              </div>
              {genMode === 'prompt' && (
                <>
                  <div>
                    <label className="label">What it’s about</label>
                    <textarea className="textarea" rows={3} value={genDesc} onChange={(e) => setGenDesc(e.target.value)} placeholder="Summarize the core narrative, locations, or years..." />
                  </div>
                  <div>
                    <label className="label">Dataset / figures (optional)</label>
                    <input className="input" value={genData} onChange={(e) => setGenData(e.target.value)} placeholder="e.g. Solar: 420 GW, Wind: 310 GW, Hydro: 185 GW" />
                  </div>
                </>
              )}
              {genMode === 'url' && (
                <div>
                  <label className="label">Source URL (article, blog post, or Shorthand story)</label>
                  <input className="input" value={genUrl} onChange={(e) => setGenUrl(e.target.value)} placeholder="https://example.com/story" />
                </div>
              )}
              {genMode === 'upload' && (
                <div style={{ display: 'grid', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <label className="label" style={{ margin: 0 }}>Upload CSV / TXT / MD or load dummy data:</label>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      {samples.filter((s) => s.kind !== 'json').map((s) => (
                        <button
                          key={s.filename}
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setGenTitle(s.title.replace(/\s*\(.*?\)$/, ''));
                            setGenUploadText(s.content);
                          }}
                        >
                          Load {s.kind.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="file"
                    accept=".csv,.txt,.md"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      f.text().then((txt) => setGenUploadText(txt));
                    }}
                  />
                  <textarea className="textarea" rows={5} value={genUploadText} onChange={(e) => setGenUploadText(e.target.value)} placeholder="Region,Output&#10;North,420&#10;South,310" />
                </div>
              )}
              <button
                className="btn btn-primary"
                disabled={genBusy}
                onClick={async () => {
                  setGenBusy(true);
                  try {
                    const res = await api.planGeneration({
                      brief: { title: genTitle || 'New Scroll Story', description: genDesc || 'Interactive data narrative.', datasetLine: genData },
                      ...(genMode === 'url' && genUrl ? { sourceUrl: genUrl } : {}),
                      ...(genMode === 'upload' && genUploadText ? { upload: { filename: 'upload.csv', mimeType: 'text/csv', contentText: genUploadText } } : {}),
                    });
                    setGenJobId(res.job.id);
                    if (res.job.scenePlan) setScenePlan(res.job.scenePlan);
                  } finally {
                    setGenBusy(false);
                  }
                }}
              >
                {genBusy ? 'Ingesting & Planning...' : 'Stage 1-2: Generate Editable Scene Plan (Free)'}
              </button>
            </>
          ) : (
            <>
              <div className="warn-box">
                <strong>Inspect &amp; edit your Scene Plan before building:</strong> reorder cards, swap widgets, or remove scenes. Building reserves up to {scenePlan.maxReserveCredits} credits (estimated {scenePlan.estimatedCredits} credits; you have {balance}).
              </div>
              <div style={{ display: 'grid', gap: '0.6rem' }}>
                {scenePlan.scenes.map((sc, idx) => (
                  <div key={sc.id} style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 10, padding: '0.75rem', display: 'grid', gap: '0.4rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <strong>{idx + 1}. {sc.title}</strong>
                      <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
                        <select
                          className="select"
                          style={{ width: 'auto', padding: '0.2rem 0.5rem' }}
                          value={sc.widgetType}
                          onChange={(e) => {
                            const next = { ...scenePlan, scenes: [...scenePlan.scenes] };
                            next.scenes[idx] = { ...sc, widgetType: e.target.value as WidgetType };
                            setScenePlan(next);
                          }}
                        >
                          {widgets.filter((w) => !w.editorOnly).map((w) => (
                            <option key={w.type} value={w.type}>{w.name}</option>
                          ))}
                        </select>
                        <button
                          className="btn btn-sm"
                          disabled={idx === 0}
                          onClick={() => {
                            const copy = [...scenePlan.scenes];
                            [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                            setScenePlan({ ...scenePlan, scenes: copy });
                          }}
                        >&#8593;</button>
                        <button
                          className="btn btn-sm btn-danger"
                          disabled={scenePlan.scenes.length <= 3}
                          onClick={() => setScenePlan({ ...scenePlan, scenes: scenePlan.scenes.filter((_, i) => i !== idx) })}
                        >x</button>
                      </div>
                    </div>
                    <div className="muted" style={{ fontSize: '0.8rem' }}>{sc.rationale}</div>
                  </div>
                ))}
              </div>
              {balance < CREDIT_COSTS.storyGenerationMin ? (
                <div className="err-box">
                  You need {CREDIT_COSTS.storyGenerationMin - balance} more credits to build this story. <button className="btn btn-sm btn-primary" onClick={() => navigate('/settings?tab=billing')}>Upgrade Plan</button>
                </div>
              ) : (
                <button
                  className="btn btn-primary"
                  disabled={genBusy}
                  onClick={async () => {
                    if (!genJobId) return;
                    setGenBusy(true);
                    try {
                      const res = await api.buildGeneration(genJobId, scenePlan);
                      onBalanceChange(res.balance);
                      setShowGenModal(false);
                      setScenePlan(null);
                      navigate(`/editor/${res.story.id}`);
                    } catch (e) {
                      setErrorMsg(e instanceof Error ? e.message : 'Build failed');
                    } finally {
                      setGenBusy(false);
                    }
                  }}
                >
                  {genBusy ? 'Building scenes & hero...' : `Stage 3-4: Build Story (~${scenePlan.estimatedCredits} credits)`}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  const insertWidgetAt = (widgetType: WidgetType, afterIndex?: number | null, customProps?: Record<string, unknown>, customLabel?: string) => {
    if (!page) return;
    const def = widgets.find((w) => w.type === widgetType);
    if (!def) return;
    const targetIdx = afterIndex !== undefined && afterIndex !== null ? afterIndex : page.sections.length - 1;
    const targetSec = page.sections[targetIdx];
    const newSec: Section = {
      id: `sec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      origin: 'manual',
      ...(targetSec?.layout ? { layout: structuredClone(targetSec.layout) } : {}),
      widget: {
        schemaVersion: def.schemaVersion,
        type: def.type,
        props: { ...structuredClone(def.defaultProps), ...(customProps ?? {}) },
      },
    };
    const next = [...page.sections];
    next.splice(targetIdx + 1, 0, newSec);
    commitPage({ ...page, sections: next });
    setSelectedSecId(newSec.id);
    setLeftPanel('inspector');
    setEditorNotice(
      `Placed ${customLabel || def.name} in a new section below (one widget per section${targetSec?.layout ? ', matching background' : ''}).`,
    );
  };

  // ── 2-PANE EDITOR (matched 100% to app.scrollytelling.ai/edit/...) ──────────
  const selectedSec = page.sections.find((s) => s.id === selectedSecId) ?? page.sections[0];
  const selectedDef = selectedSec ? widgets.find((w) => w.type === selectedSec.widget.type) : undefined;
  const contrast = checkTokenContrast(page.design);
  const allMedia = [...BUILTIN_MEDIA, ...uploadedMedia];

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  };

  return (
    <div>
      {/* Original Editor Top Bar */}
      <div className="editor-toolbar">
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button className="btn btn-sm" onClick={() => setShowStoryMenu(!showStoryMenu)}>
            <span>&#9670;</span>
            <span>{page.title}</span>
            <span>&#9662;</span>
          </button>
          <span className="pill">{saveState === 'saving' ? 'Saving...' : saveState === 'error' ? 'Error' : 'Saved'}</span>

          {showStoryMenu && (
            <div className="card" style={{ position: 'absolute', top: '110%', left: 0, width: 230, zIndex: 70, padding: '0.5rem', display: 'grid', gap: '0.2rem' }}>
              <button className="nav-btn" onClick={() => navigate('/app')}>Go to dashboard</button>
              <button className="nav-btn" onClick={() => { setLeftPanel('settings'); setShowStoryMenu(false); }}>Story settings</button>
              <button
                className="nav-btn"
                onClick={async () => {
                  const res = await api.duplicateStory(story.id);
                  setShowStoryMenu(false);
                  navigate(`/editor/${res.story.id}`);
                }}
              >
                Duplicate
              </button>
              <button className="nav-btn" onClick={() => { downloadFile(`${story.slug || story.id}.html`, previewHtml, 'text/html;charset=utf-8'); setShowStoryMenu(false); }}>
                Download .html
              </button>
              <button className="nav-btn" onClick={() => { downloadFile(`${story.slug || story.id}.json`, JSON.stringify(page, null, 2), 'application/json'); setShowStoryMenu(false); }}>
                Download .json
              </button>
            </div>
          )}
        </div>

        {/* Center: Edit / Preview, Open in new tab, Mobile view */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <div style={{ display: 'inline-flex', background: 'var(--surface-2)', padding: 2, borderRadius: 8, border: '1px solid var(--border)' }}>
            <button className={`btn btn-sm ${editorMode === 'edit' ? 'btn-primary' : ''}`} style={{ border: 0 }} onClick={() => setEditorMode('edit')}>Edit</button>
            <button className={`btn btn-sm ${editorMode === 'preview' ? 'btn-primary' : ''}`} style={{ border: 0 }} onClick={() => setEditorMode('preview')}>Preview</button>
          </div>
          <a className="btn btn-sm" href={`/preview/${story.id}`} target="_blank" rel="noreferrer" title="Open in new tab">&#8599;</a>
          <button className={`btn btn-sm ${mobileView ? 'btn-primary' : ''}`} onClick={() => setMobileView(!mobileView)} title="Mobile view">
            {mobileView ? 'Mobile' : 'Desktop'}
          </button>
          {editorMode === 'preview' && <span className="muted" style={{ fontSize: '0.74rem' }}>Press Esc to exit preview</span>}
        </div>

        {/* Right: Undo, Tour, Credits, + Add element, Publish story */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <button className="btn btn-sm" onClick={undo} disabled={!undoStack.length} title="Undo (Cmd+Z)">Undo</button>
          <button className="btn btn-sm" onClick={redo} disabled={!redoStack.length} title="Redo (Cmd+Shift+Z)">Redo</button>
          <button className="btn btn-sm" onClick={() => { setTourStep(0); setShowTour(true); }} title="Guided editor tour">Tour</button>
          <button className="btn btn-sm" style={{ color: 'var(--warn)' }} onClick={() => navigate('/settings?tab=billing')}>
            &#9889; {balance}
          </button>
          <button className={`btn btn-sm ${leftPanel === 'add' ? 'btn-primary' : ''}`} onClick={() => { setInsertAfterIndex(null); setLeftPanel(leftPanel === 'add' ? 'sections' : 'add'); }}>+ Add element</button>
          <button className="btn btn-sm btn-primary" onClick={() => setShowPublishModal(true)}>Publish story</button>
        </div>
      </div>

      {/* 2-Pane Editor Body: Multi-purpose Left Sidebar + Full Canvas */}
      <div className="editor-shell-2pane" style={editorMode === 'preview' ? { gridTemplateColumns: '1fr' } : undefined}>
        {editorMode === 'edit' && (
          <aside className="editor-left-pane">
            <div className="editor-left-scroll">
              {errorMsg && <div className="err-box" style={{ marginBottom: '0.75rem' }}>{errorMsg}</div>}
              {editorNotice && (
                <div className="warn-box" style={{ marginBottom: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <span>{editorNotice}</span>
                  <div style={{ display: 'flex', gap: '0.25rem', flexShrink: 0 }}>
                    {undoStack.length > 0 && <button className="btn btn-sm" onClick={() => { undo(); setEditorNotice(null); }}>Undo</button>}
                    <button className="btn btn-sm" onClick={() => setEditorNotice(null)}>x</button>
                  </div>
                </div>
              )}

              {/* PANEL 0: ADD ELEMENT PALETTE (Basic + Widgets, live themed previews, drag-to-place & ? guides) */}
              {leftPanel === 'add' && (() => {
                const q = addSearch.trim().toLowerCase();
                const BASIC_ITEMS: Array<{ label: string; type: WidgetType; helpSlug: string; props: Record<string, unknown> }> = [
                  { label: 'Heading', type: 'focus-text', helpSlug: 'focus-text', props: { kicker: 'Section Heading', sentence: 'Lead with one crisp visual thesis.' } },
                  { label: 'Paragraph', type: 'book-page', helpSlug: 'book-page', props: { heading: 'Narrative Passage', byline: 'Section copy', paragraphs: ['Write clear editorial paragraphs that reveal smoothly as readers scroll.', 'Keep one clear idea per section for maximum retention.'] } },
                  { label: 'Image', type: 'stacking-images', helpSlug: 'stacking-images', props: { heading: 'Feature Photography' } },
                  { label: 'Video', type: 'video-background', helpSlug: 'video-background', props: { heading: 'Ambient Video Section' } },
                  { label: 'Button', type: 'custom', helpSlug: 'custom', props: { heading: 'Ready to explore?', body: 'Follow up with a clear call to action.', ctaLabel: 'Learn more', ctaUrl: 'https://example.com' } },
                ];
                const filteredBasic = BASIC_ITEMS.filter((b) => !q || b.label.toLowerCase().includes(q));
                const filteredWidgets = widgets.filter((w) => !q || w.name.toLowerCase().includes(q) || w.group.toLowerCase().includes(q));

                return (
                  <div style={{ display: 'grid', gap: '0.85rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>Add element</strong>
                      <button className="btn btn-sm" onClick={() => setLeftPanel('sections')}>&#8592; Sections</button>
                    </div>
                    <input
                      className="input"
                      placeholder="Search Basic or Widgets..."
                      value={addSearch}
                      onChange={(e) => setAddSearch(e.target.value)}
                    />
                    <div className="muted" style={{ fontSize: '0.73rem' }}>
                      Click a card or drag it onto the canvas or sections list. One widget per section.
                    </div>

                    {filteredBasic.length > 0 && (
                      <div style={{ display: 'grid', gap: '0.4rem' }}>
                        <div className="muted" style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase' }}>Basic</div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                          {filteredBasic.map((b) => (
                            <div
                              key={b.label}
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.setData('application/x-scrollcraft-widget', b.type);
                                e.dataTransfer.setData('application/x-scrollcraft-label', b.label);
                              }}
                              onClick={() => insertWidgetAt(b.type, insertAfterIndex, b.props, b.label)}
                              style={{
                                background: page.design.backgroundColor,
                                color: page.design.textColor,
                                border: `1px solid ${page.design.accentColor}55`,
                                borderRadius: 10,
                                padding: '0.55rem',
                                cursor: 'grab',
                                display: 'grid',
                                gap: '0.3rem',
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <strong style={{ fontSize: '0.78rem' }}>{b.label}</strong>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ padding: '0.1rem 0.35rem', fontSize: '0.68rem' }}
                                  title={`Open ${b.label} guide`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    window.open(`/help/elements/${b.helpSlug}`, '_blank');
                                  }}
                                >
                                  ?
                                </button>
                              </div>
                              <div style={{ height: 4, width: '42%', borderRadius: 99, background: page.design.accentColor }} />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div style={{ display: 'grid', gap: '0.45rem' }}>
                      <div className="muted" style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase' }}>
                        Widgets ({filteredWidgets.length})
                      </div>
                      {filteredWidgets.map((w) => (
                        <div
                          key={w.type}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('application/x-scrollcraft-widget', w.type);
                            e.dataTransfer.setData('application/x-scrollcraft-label', w.name);
                          }}
                          onClick={() => insertWidgetAt(w.type, insertAfterIndex)}
                          style={{
                            background: page.design.backgroundColor,
                            color: page.design.textColor,
                            border: `1px solid ${page.design.accentColor}44`,
                            borderRadius: 10,
                            padding: '0.6rem',
                            cursor: 'grab',
                            display: 'grid',
                            gap: '0.3rem',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                            <strong style={{ fontSize: '0.8rem' }}>{w.name}</strong>
                            <div style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
                              <span style={{ fontSize: '0.66rem', padding: '0.1rem 0.4rem', borderRadius: 99, background: `${page.design.accentColor}26`, color: page.design.accentColor }}>
                                {w.editorOnly ? 'editor-only' : w.group}
                              </span>
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ padding: '0.1rem 0.38rem', fontSize: '0.68rem' }}
                                title={`Learn ${w.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  window.open(`/help/elements/${w.type}`, '_blank');
                                }}
                              >
                                ?
                              </button>
                            </div>
                          </div>
                          <div style={{ fontSize: '0.72rem', opacity: 0.78 }}>{w.summary}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* PANEL 1: SECTIONS LIST */}
              {leftPanel === 'sections' && (
                <div style={{ display: 'grid', gap: '0.65rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.86rem' }}>Sections ({page.sections.length})</strong>
                    <button className="btn btn-sm" onClick={() => { setInsertAfterIndex(null); setLeftPanel('add'); }}>+ Add</button>
                  </div>
                  {page.sections.map((sec, idx) => {
                    const def = widgets.find((w) => w.type === sec.widget.type);
                    const active = sec.id === selectedSec?.id;
                    return (
                      <div
                        key={sec.id}
                        onDragOver={(e) => { e.preventDefault(); setDropTargetIdx(idx); }}
                        onDragLeave={() => setDropTargetIdx(null)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDropTargetIdx(null);
                          const droppedType = e.dataTransfer.getData('application/x-scrollcraft-widget') as WidgetType;
                          const droppedLabel = e.dataTransfer.getData('application/x-scrollcraft-label');
                          if (droppedType) insertWidgetAt(droppedType, idx, undefined, droppedLabel);
                        }}
                        onClick={() => { setSelectedSecId(sec.id); setLeftPanel('inspector'); }}
                        style={{
                          padding: '0.7rem',
                          borderRadius: 10,
                          border: `1px solid ${active ? 'var(--border-strong)' : 'var(--border)'}`,
                          borderBottom: dropTargetIdx === idx ? '3px solid var(--brand-indigo)' : undefined,
                          background: active ? 'var(--surface-2)' : 'var(--surface)',
                          cursor: 'pointer',
                          opacity: sec.hidden ? 0.5 : 1,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.3rem' }}>
                          <strong style={{ fontSize: '0.82rem' }}>{idx + 1}. {def?.name || sec.widget.type}</strong>
                          <span className="pill" style={{ fontSize: '0.65rem' }}>{def?.editorOnly ? 'Editor-only' : def?.group}</span>
                        </div>
                        <div className="muted" style={{ fontSize: '0.74rem', marginTop: '0.2rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {String(sec.widget.props.heading || sec.widget.props.sentence || sec.widget.props.productTitle || sec.id)}
                        </div>
                        <div style={{ display: 'flex', gap: '0.25rem', marginTop: '0.5rem', flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
                          <button className="btn btn-sm" onClick={() => { setSelectedSecId(sec.id); setLeftPanel('inspector'); }}>Edit</button>
                          <button
                            className="btn btn-sm"
                            disabled={idx === 0}
                            onClick={() => {
                              const copy = [...page.sections];
                              [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                              commitPage({ ...page, sections: copy });
                            }}
                          >&#8593;</button>
                          <button
                            className="btn btn-sm"
                            disabled={idx === page.sections.length - 1}
                            onClick={() => {
                              const copy = [...page.sections];
                              [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                              commitPage({ ...page, sections: copy });
                            }}
                          >&#8595;</button>
                          <button
                            className="btn btn-sm"
                            onClick={() => {
                              const dupSec: Section = { ...structuredClone(sec), id: `sec-${Date.now().toString(36)}` };
                              const copy = [...page.sections];
                              copy.splice(idx + 1, 0, dupSec);
                              commitPage({ ...page, sections: copy });
                            }}
                          >Dup</button>
                          <button
                            className="btn btn-sm"
                            onClick={() => { setInsertAfterIndex(idx); setLeftPanel('add'); }}
                          >+</button>
                          <button
                            className="btn btn-sm btn-danger"
                            disabled={page.sections.length <= 1}
                            onClick={() => commitPage({ ...page, sections: page.sections.filter((s) => s.id !== sec.id) })}
                          >x</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* PANEL 2: CONTEXTUAL SECTION & WIDGET INSPECTOR (inside left sidebar!) */}
              {leftPanel === 'inspector' && selectedSec && selectedDef && (
                <div style={{ display: 'grid', gap: '0.85rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                    <button className="btn btn-sm" onClick={() => setLeftPanel('sections')}>&#8592; Sections</button>
                    <div style={{ display: 'inline-flex', background: 'var(--surface)', padding: 2, borderRadius: 8, border: '1px solid var(--border)' }}>
                      <button className={`btn btn-sm ${inspectorMode === 'widget' ? 'btn-primary' : ''}`} style={{ border: 0, fontSize: '0.72rem' }} onClick={() => setInspectorMode('widget')}>Widget</button>
                      <button className={`btn btn-sm ${inspectorMode === 'section' ? 'btn-primary' : ''}`} style={{ border: 0, fontSize: '0.72rem' }} onClick={() => setInspectorMode('section')}>Section</button>
                    </div>
                  </div>

                  {inspectorMode === 'section' ? (
                    <div style={{ display: 'grid', gap: '0.65rem' }}>
                      <details open style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                        <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>1. Background</summary>
                        <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.5rem' }}>
                          <select
                            className="select"
                            value={selectedSec.layout?.backgroundMode || 'none'}
                            onChange={(e) => {
                              const mode = e.target.value as NonNullable<Section['layout']>['backgroundMode'];
                              commitPage({
                                ...page,
                                sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, backgroundMode: mode } } : s)),
                              });
                            }}
                          >
                            <option value="none">None (Story background)</option>
                            <option value="color">Color</option>
                            <option value="gradient">Gradient</option>
                            <option value="image">Image</option>
                          </select>
                          {selectedSec.layout?.backgroundMode === 'color' && (
                            <input
                              type="color"
                              value={selectedSec.layout.backgroundColor || page.design.backgroundColor}
                              onChange={(e) =>
                                commitPage({
                                  ...page,
                                  sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, backgroundColor: e.target.value } } : s)),
                                })
                              }
                            />
                          )}
                          {selectedSec.layout?.backgroundMode === 'gradient' && (
                            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                              <input
                                type="color"
                                value={selectedSec.layout.gradientFrom || '#0b0b10'}
                                onChange={(e) =>
                                  commitPage({
                                    ...page,
                                    sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, gradientFrom: e.target.value } } : s)),
                                  })
                                }
                              />
                              <span>&rarr;</span>
                              <input
                                type="color"
                                value={selectedSec.layout.gradientTo || page.design.accentColor}
                                onChange={(e) =>
                                  commitPage({
                                    ...page,
                                    sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, gradientTo: e.target.value } } : s)),
                                  })
                                }
                              />
                            </div>
                          )}
                          {selectedSec.layout?.backgroundMode === 'image' && (
                            <input
                              className="input"
                              placeholder="https://images.unsplash.com/..."
                              value={selectedSec.layout.backgroundImageUrl || ''}
                              onChange={(e) =>
                                commitPage({
                                  ...page,
                                  sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, backgroundImageUrl: e.target.value } } : s)),
                                })
                              }
                            />
                          )}
                        </div>
                      </details>

                      <details style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                        <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>2. Height ({selectedSec.layout?.heightPercent ?? 0}%)</summary>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={selectedSec.layout?.heightPercent ?? 0}
                          onChange={(e) =>
                            commitPage({
                              ...page,
                              sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, heightPercent: Number(e.target.value) } } : s)),
                            })
                          }
                          style={{ width: '100%', marginTop: '0.5rem' }}
                        />
                      </details>

                      <details style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                        <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>3. Content position</summary>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem', marginTop: '0.5rem' }}>
                          <select
                            className="select"
                            value={selectedSec.layout?.verticalAlign || 'middle'}
                            onChange={(e) =>
                              commitPage({
                                ...page,
                                sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, verticalAlign: e.target.value as 'top' | 'middle' | 'bottom' } } : s)),
                              })
                            }
                          >
                            <option value="top">Top</option>
                            <option value="middle">Middle</option>
                            <option value="bottom">Bottom</option>
                          </select>
                          <select
                            className="select"
                            value={selectedSec.layout?.horizontalAlign || 'center'}
                            onChange={(e) =>
                              commitPage({
                                ...page,
                                sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, horizontalAlign: e.target.value as 'left' | 'center' | 'right' } } : s)),
                              })
                            }
                          >
                            <option value="left">Left</option>
                            <option value="center">Center</option>
                            <option value="right">Right</option>
                          </select>
                        </div>
                      </details>

                      <details style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                        <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>4. Scroll transition</summary>
                        <select
                          className="select"
                          style={{ marginTop: '0.5rem' }}
                          value={selectedSec.layout?.scrollTransition || 'default'}
                          onChange={(e) =>
                            commitPage({
                              ...page,
                              sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, scrollTransition: e.target.value as NonNullable<Section['layout']>['scrollTransition'] } } : s)),
                            })
                          }
                        >
                          <option value="default">Default</option>
                          <option value="expand">Expand</option>
                          <option value="fade_up">Fade up</option>
                          <option value="slide_in">Slide in</option>
                          <option value="zoom_out">Zoom out</option>
                          <option value="wipe">Wipe</option>
                          <option value="tilt">Tilt</option>
                        </select>
                      </details>

                      <details style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                        <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>5. Spacing</summary>
                        <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.5rem' }}>
                          <label className="label" style={{ margin: 0 }}>Vertical padding ({selectedSec.layout?.paddingV ?? 48}px)</label>
                          <input
                            type="range"
                            min={0}
                            max={120}
                            value={selectedSec.layout?.paddingV ?? 48}
                            onChange={(e) =>
                              commitPage({
                                ...page,
                                sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, paddingV: Number(e.target.value) } } : s)),
                              })
                            }
                          />
                          <label className="label" style={{ margin: 0 }}>Horizontal padding ({selectedSec.layout?.paddingH ?? 24}px)</label>
                          <input
                            type="range"
                            min={0}
                            max={120}
                            value={selectedSec.layout?.paddingH ?? 24}
                            onChange={(e) =>
                              commitPage({
                                ...page,
                                sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, paddingH: Number(e.target.value) } } : s)),
                              })
                            }
                          />
                        </div>
                      </details>
                    </div>
                  ) : (
                    <>
                      {/* Section-level Theme Override */}
                      <details style={{ background: 'var(--surface)', padding: '0.6rem 0.75rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                        <summary style={{ cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600 }}>Colors Override</summary>
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                          <label className="label" style={{ margin: 0 }}>Accent</label>
                          <input
                            type="color"
                            value={selectedSec.widget.theme?.accentColor || page.design.accentColor}
                            onChange={(e) => {
                              const nextSecs = page.sections.map((s) =>
                                s.id === selectedSec.id ? { ...s, widget: { ...s.widget, theme: { ...s.widget.theme, accentColor: e.target.value } } } : s,
                              );
                              commitPage({ ...page, sections: nextSecs });
                            }}
                          />
                          <label className="label" style={{ margin: 0 }}>Bg</label>
                          <input
                            type="color"
                            value={selectedSec.widget.theme?.backgroundColor || page.design.backgroundColor}
                            onChange={(e) => {
                              const nextSecs = page.sections.map((s) =>
                                s.id === selectedSec.id ? { ...s, widget: { ...s.widget, theme: { ...s.widget.theme, backgroundColor: e.target.value } } } : s,
                              );
                              commitPage({ ...page, sections: nextSecs });
                            }}
                          />
                          <button
                            className="btn btn-sm"
                            onClick={() => {
                              const nextSecs = page.sections.map((s) => (s.id === selectedSec.id ? { ...s, widget: { ...s.widget, theme: undefined } } : s));
                              commitPage({ ...page, sections: nextSecs });
                            }}
                          >Reset</button>
                        </div>
                      </details>

                      {/* Paste from a spreadsheet importer for data-array charts */}
                      {selectedDef.group === 'charts' && Array.isArray(selectedSec.widget.props.data) && (
                        <details style={{ background: 'var(--surface)', padding: '0.6rem 0.75rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                          <summary style={{ cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600 }}>Paste from a spreadsheet</summary>
                          <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.5rem' }}>
                            <textarea
                              className="textarea"
                              rows={3}
                              placeholder="Solar, 420&#10;Wind, 310&#10;Hydro, 185"
                              value={spreadsheetPaste}
                              onChange={(e) => setSpreadsheetPaste(e.target.value)}
                            />
                            <button
                              className="btn btn-sm btn-primary"
                              onClick={() => {
                                const rows = spreadsheetPaste
                                  .split(/\r?\n/)
                                  .map((l) => l.split(/[,\t]/).map((c) => c.trim()))
                                  .filter((cols) => cols.length >= 2 && !Number.isNaN(Number(cols[1])));
                                if (!rows.length) return;
                                const nextData = rows.map((r) => ({ label: r[0], value: Number(r[1]), note: r[2] || '' }));
                                const nextSecs = page.sections.map((s) =>
                                  s.id === selectedSec.id ? { ...s, widget: { ...s.widget, props: { ...s.widget.props, data: nextData } } } : s,
                                );
                                commitPage({ ...page, sections: nextSecs });
                                setSpreadsheetPaste('');
                              }}
                            >
                              Replace the rows with these
                            </button>
                          </div>
                        </details>
                      )}

                      <SchemaForm
                        schema={selectedDef.schema}
                        propsValue={selectedSec.widget.props}
                        onChange={(nextProps) => {
                          const nextSecs = page.sections.map((s) =>
                            s.id === selectedSec.id ? { ...s, widget: { ...s.widget, props: nextProps } } : s,
                          );
                          commitPage({ ...page, sections: nextSecs });
                        }}
                      />
                    </>
                  )}

                  {/* Bottom AI Prompt inside Inspector */}
                  <div style={{ background: 'var(--surface)', padding: '0.75rem', borderRadius: 10, border: '1px solid var(--border)', display: 'grid', gap: '0.5rem' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                      Tell AI how to change this {inspectorMode === 'section' ? 'Section' : selectedDef.name} (4 cr)
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <input
                        className="input"
                        placeholder="Make headline punchier..."
                        value={aiPromptText}
                        onChange={(e) => setAiPromptText(e.target.value)}
                      />
                      <button
                        className="btn btn-sm btn-primary"
                        disabled={balance < CREDIT_COSTS.aiRewrite || !aiPromptText.trim()}
                        onClick={async () => {
                          const res = await api.aiAction(story.id, selectedSec.id, 'custom_prompt', { prompt: aiPromptText });
                          onBalanceChange(res.balance);
                          setStory(res.story);
                          commitPage(res.story.page);
                          setAiPromptText('');
                        }}
                      >
                        Send
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                      {(['rewrite', 'shorten', 'tone'] as const).map((act) => (
                        <button
                          key={act}
                          className="btn btn-sm"
                          disabled={balance < CREDIT_COSTS.aiRewrite}
                          onClick={async () => {
                            const res = await api.aiAction(story.id, selectedSec.id, act);
                            onBalanceChange(res.balance);
                            setStory(res.story);
                            commitPage(res.story.page);
                          }}
                        >
                          {act}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* PANEL 3: STYLES (Story styles: Colors, Typography + Custom font, Default spacing, Layout) */}
              {leftPanel === 'styles' && (
                <div style={{ display: 'grid', gap: '0.85rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>Story styles</strong>
                    <button className="btn btn-sm" onClick={() => setLeftPanel('sections')}>&#8592; Sections</button>
                  </div>
                  {contrast.warnings.map((w) => <div key={w} className="warn-box">{w}</div>)}
                  <details open style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Colors</summary>
                    <div style={{ display: 'grid', gap: '0.55rem', marginTop: '0.55rem' }}>
                      {([
                        ['Background', 'backgroundColor'],
                        ['Text', 'textColor'],
                        ['Accent', 'accentColor'],
                      ] as const).map(([lbl, key]) => (
                        <div key={key} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                          <label className="label" style={{ margin: 0, width: 78 }}>{lbl}</label>
                          <input type="color" value={page.design[key]} onChange={(e) => commitPage({ ...page, design: { ...page.design, [key]: e.target.value } })} />
                          <input className="input" style={{ padding: '0.3rem 0.5rem' }} value={page.design[key]} onChange={(e) => commitPage({ ...page, design: { ...page.design, [key]: e.target.value } })} />
                        </div>
                      ))}
                    </div>
                  </details>

                  <details open style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Typography</summary>
                    <div style={{ display: 'grid', gap: '0.55rem', marginTop: '0.55rem' }}>
                      <div>
                        <label className="label">Heading</label>
                        <select className="select" value={page.design.headingFont} onChange={(e) => commitPage({ ...page, design: { ...page.design, headingFont: e.target.value } })}>
                          {SUPPORTED_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="label">Body</label>
                        <select className="select" value={page.design.bodyFont} onChange={(e) => commitPage({ ...page, design: { ...page.design, bodyFont: e.target.value } })}>
                          {SUPPORTED_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="label">Custom heading font</label>
                        <input
                          className="input"
                          placeholder="e.g. DM Sans"
                          value={page.styles?.customHeadingFont || ''}
                          onChange={(e) => commitPage({ ...page, styles: { ...page.styles, customHeadingFont: e.target.value } })}
                        />
                      </div>
                      <div>
                        <label className="label">Custom body font</label>
                        <input
                          className="input"
                          placeholder="e.g. DM Sans"
                          value={page.styles?.customBodyFont || ''}
                          onChange={(e) => commitPage({ ...page, styles: { ...page.styles, customBodyFont: e.target.value } })}
                        />
                      </div>
                    </div>
                  </details>

                  <details style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Default spacing &amp; Layout</summary>
                    <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.5rem' }}>
                      <div>
                        <label className="label">Padding</label>
                        <input className="input" placeholder="20px" value={page.styles?.defaultPadding || '20px'} onChange={(e) => commitPage({ ...page, styles: { ...page.styles, defaultPadding: e.target.value } })} />
                      </div>
                      <div>
                        <label className="label">Margin</label>
                        <input className="input" placeholder="0" value={page.styles?.defaultMargin || '0'} onChange={(e) => commitPage({ ...page, styles: { ...page.styles, defaultMargin: e.target.value } })} />
                      </div>
                      <div>
                        <label className="label">Content width</label>
                        <input className="input" placeholder="100%" value={page.styles?.contentWidth || '100%'} onChange={(e) => commitPage({ ...page, styles: { ...page.styles, contentWidth: e.target.value } })} />
                      </div>
                    </div>
                  </details>
                </div>
              )}

              {/* PANEL 4 & 5: HEADER & FOOTER (4-accordion drawer matched to app.scrollytelling.ai) */}
              {(leftPanel === 'header' || leftPanel === 'footer') && (
                <div style={{ display: 'grid', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>Header &amp; Footer</strong>
                    <button className="btn btn-sm" onClick={() => setLeftPanel('sections')}>&#8592; Sections</button>
                  </div>

                  <details open={leftPanel === 'header'} style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Header</summary>
                    <div style={{ display: 'grid', gap: '0.55rem', marginTop: '0.55rem' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem' }}>
                        <input
                          type="checkbox"
                          checked={page.header?.show ?? Boolean(page.headerLogoUrl || page.ctaLabel)}
                          onChange={(e) => commitPage({ ...page, header: { ...page.header, show: e.target.checked } })}
                        />
                        Show header
                      </label>
                      <div>
                        <label className="label">Style</label>
                        <select
                          className="select"
                          value={page.header?.style || 'classic'}
                          onChange={(e) => commitPage({ ...page, header: { ...page.header, style: e.target.value as 'classic' | 'glass' } })}
                        >
                          <option value="classic">Classic (traditional bar)</option>
                          <option value="glass">Glass (floating over hero)</option>
                        </select>
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(page.header?.sticky)}
                          onChange={(e) => commitPage({ ...page, header: { ...page.header, sticky: e.target.checked } })}
                        />
                        Sticky (stays at top while scrolling)
                      </label>
                      <div>
                        <label className="label">Logo text</label>
                        <input className="input" value={page.header?.logoText ?? page.title} onChange={(e) => commitPage({ ...page, header: { ...page.header, logoText: e.target.value } })} />
                      </div>
                      <div>
                        <label className="label">Logo image URL (optional)</label>
                        <input className="input" value={page.headerLogoUrl || ''} onChange={(e) => commitPage({ ...page, headerLogoUrl: e.target.value || undefined })} placeholder="https://..." />
                      </div>
                      <div>
                        <label className="label">CTA Button Label</label>
                        <input className="input" value={page.ctaLabel || ''} onChange={(e) => commitPage({ ...page, ctaLabel: e.target.value || undefined })} placeholder="Get started" />
                      </div>
                      <div>
                        <label className="label">CTA URL</label>
                        <input className="input" value={page.ctaUrl || ''} onChange={(e) => commitPage({ ...page, ctaUrl: e.target.value || undefined })} placeholder="https://..." />
                      </div>
                    </div>
                  </details>

                  <details open={leftPanel === 'footer'} style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Footer</summary>
                    <div style={{ display: 'grid', gap: '0.55rem', marginTop: '0.55rem' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem' }}>
                        <input
                          type="checkbox"
                          checked={page.footer?.show ?? true}
                          onChange={(e) => commitPage({ ...page, footer: { ...page.footer, show: e.target.checked } })}
                        />
                        Show footer
                      </label>
                      <div>
                        <label className="label">Footer Text</label>
                        <input className="input" value={page.footer?.text ?? page.footerText ?? ''} onChange={(e) => commitPage({ ...page, footerText: e.target.value || undefined, footer: { ...page.footer, text: e.target.value } })} placeholder="© 2026 Editorial Team" />
                      </div>
                    </div>
                  </details>
                </div>
              )}

              {/* PANEL 6: STORY SETTINGS (7 accordions + Media Library, History, Leads) */}
              {leftPanel === 'settings' && (
                <div style={{ display: 'grid', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>Story settings</strong>
                    <button className="btn btn-sm" onClick={() => setLeftPanel('sections')}>&#8592; Sections</button>
                  </div>

                  <details style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Cookie consent (GDPR)</summary>
                    <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.5rem' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(page.settings?.gdprConsent?.enabled)}
                          onChange={(e) =>
                            commitPage({
                              ...page,
                              settings: {
                                ...page.settings,
                                gdprConsent: {
                                  enabled: e.target.checked,
                                  message: page.settings?.gdprConsent?.message || 'We use cookieless analytics to improve this story.',
                                  acceptLabel: page.settings?.gdprConsent?.acceptLabel || 'Accept',
                                  position: page.settings?.gdprConsent?.position || 'bottom_bar',
                                },
                              },
                            })
                          }
                        />
                        Show cookie consent popup
                      </label>
                      {page.settings?.gdprConsent?.enabled && (
                        <>
                          <input
                            className="input"
                            value={page.settings.gdprConsent.message}
                            onChange={(e) =>
                              commitPage({
                                ...page,
                                settings: { ...page.settings, gdprConsent: { ...page.settings!.gdprConsent!, message: e.target.value } },
                              })
                            }
                          />
                          <select
                            className="select"
                            value={page.settings.gdprConsent.position}
                            onChange={(e) =>
                              commitPage({
                                ...page,
                                settings: { ...page.settings, gdprConsent: { ...page.settings!.gdprConsent!, position: e.target.value as 'bottom_bar' | 'bottom_left' | 'bottom_right' } },
                              })
                            }
                          >
                            <option value="bottom_bar">Bottom bar</option>
                            <option value="bottom_left">Bottom-left card</option>
                            <option value="bottom_right">Bottom-right card</option>
                          </select>
                        </>
                      )}
                    </div>
                  </details>

                  <details open style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Search engines &amp; Meta tags</summary>
                    <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.5rem' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem' }}>
                        <input
                          type="checkbox"
                          checked={page.settings?.allowIndexing !== false}
                          onChange={(e) => commitPage({ ...page, settings: { ...page.settings, allowIndexing: e.target.checked } })}
                        />
                        Allow indexing
                      </label>
                      <div>
                        <label className="label">Canonical URL</label>
                        <input className="input" placeholder="https://example.com/story" value={page.settings?.canonicalUrl || ''} onChange={(e) => commitPage({ ...page, settings: { ...page.settings, canonicalUrl: e.target.value } })} />
                      </div>
                      <div>
                        <label className="label">Share image (1200x630)</label>
                        <input className="input" placeholder="https://..." value={page.settings?.ogImageUrl || ''} onChange={(e) => commitPage({ ...page, settings: { ...page.settings, ogImageUrl: e.target.value } })} />
                      </div>
                      <div>
                        <label className="label">Meta description</label>
                        <textarea className="textarea" rows={2} value={page.description || ''} onChange={(e) => commitPage({ ...page, description: e.target.value || undefined })} />
                      </div>
                    </div>
                  </details>

                  <details style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Branding &amp; Soundtrack</summary>
                    <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.5rem' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(page.settings?.removeWatermark)}
                          onChange={(e) => commitPage({ ...page, settings: { ...page.settings, removeWatermark: e.target.checked } })}
                        />
                        Remove watermark (Pro)
                      </label>
                      <div>
                        <label className="label">Soundtrack button text</label>
                        <input className="input" placeholder="Play sound" value={page.settings?.soundtrackLabel || ''} onChange={(e) => commitPage({ ...page, settings: { ...page.settings, soundtrackLabel: e.target.value } })} />
                      </div>
                    </div>
                  </details>

                  <details style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Media Library ({allMedia.length})</summary>
                    <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.5rem' }}>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            const uri = String(reader.result || '');
                            setUploadedMedia((prev) => [{ label: file.name, url: uri, preview: uri }, ...prev]);
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                        {allMedia.slice(0, 8).map((m, idx) => (
                          <div key={idx} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '0.35rem', display: 'grid', gap: '0.25rem' }}>
                            <img src={m.preview} alt={m.label} style={{ width: '100%', height: 54, objectFit: 'cover', borderRadius: 5 }} />
                            <button
                              className="btn btn-sm"
                              style={{ fontSize: '0.7rem', padding: '0.2rem 0.4rem' }}
                              onClick={() => {
                                if (!selectedSec) return;
                                const p = { ...selectedSec.widget.props };
                                if ('posterUrl' in p) p.posterUrl = m.url;
                                else if ('imageUrl' in p) p.imageUrl = m.url;
                                else if ('backgroundUrl' in p) p.backgroundUrl = m.url;
                                const nextSecs = page.sections.map((s) => (s.id === selectedSec.id ? { ...s, widget: { ...s.widget, props: p } } : s));
                                commitPage({ ...page, sections: nextSecs });
                              }}
                            >
                              Apply
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </details>

                  <details style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Version History ({story.versionHistory.length})</summary>
                    <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.5rem' }}>
                      <button
                        className="btn btn-sm btn-primary"
                        onClick={async () => {
                          const res = await api.updateStory(story.id, page, `Checkpoint ${new Date().toLocaleTimeString()}`);
                          setStory(res.story);
                        }}
                      >
                        Save Checkpoint
                      </button>
                      {story.versionHistory.map((chk) => (
                        <div key={chk.id} style={{ fontSize: '0.76rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span>{chk.label}</span>
                          <button className="btn btn-sm" onClick={() => commitPage(chk.page)}>Restore</button>
                        </div>
                      ))}
                    </div>
                  </details>

                  <details style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Form Submissions ({submissions.length})</summary>
                    <div style={{ marginTop: '0.5rem', display: 'grid', gap: '0.4rem' }}>
                      <a className="btn btn-sm" href={`/api/stories/${story.id}/submissions.csv`} target="_blank" rel="noreferrer">Download CSV</a>
                      {submissions.map((sub) => (
                        <div key={sub.id} style={{ fontSize: '0.76rem' }}>
                          <strong>{sub.name}</strong> ({sub.email})
                        </div>
                      ))}
                    </div>
                  </details>
                </div>
              )}
            </div>

            {/* Bottom 4-Button Rail (100% matched to app.scrollytelling.ai) */}
            <div className="editor-bottom-bar">
              <button className={`btn btn-sm ${leftPanel === 'styles' ? 'btn-primary' : ''}`} onClick={() => setLeftPanel('styles')}>Styles</button>
              <button className={`btn btn-sm ${leftPanel === 'header' ? 'btn-primary' : ''}`} onClick={() => setLeftPanel('header')}>Header</button>
              <button className={`btn btn-sm ${leftPanel === 'footer' ? 'btn-primary' : ''}`} onClick={() => setLeftPanel('footer')}>Footer</button>
              <button className={`btn btn-sm ${leftPanel === 'settings' ? 'btn-primary' : ''}`} onClick={() => setLeftPanel('settings')}>Settings</button>
            </div>
          </aside>
        )}

        {/* Center/Right Live Canvas (supports dropping cards from Add element palette) */}
        <section
          className="editor-canvas-wrap"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const droppedType = e.dataTransfer.getData('application/x-scrollcraft-widget') as WidgetType;
            const droppedLabel = e.dataTransfer.getData('application/x-scrollcraft-label');
            if (droppedType) insertWidgetAt(droppedType, null, undefined, droppedLabel);
          }}
        >
          <div className="editor-viewport">
            <div
              style={
                mobileView
                  ? {
                      width: 395,
                      height: '100%',
                      maxHeight: 780,
                      padding: '10px',
                      borderRadius: 32,
                      border: '2px solid rgba(255,255,255,0.22)',
                      background: '#111114',
                      boxShadow: 'var(--shadow-float)',
                      display: 'flex',
                      flexDirection: 'column',
                    }
                  : { width: '100%', height: '100%', display: 'flex' }
              }
            >
              <iframe
                title="Story Canvas"
                srcDoc={previewHtml}
                style={{
                  width: mobileView ? 371 : '100%',
                  height: '100%',
                  minHeight: 580,
                  border: '1px solid var(--border)',
                  borderRadius: mobileView ? 22 : 12,
                  background: page.design.backgroundColor,
                  boxShadow: mobileView ? 'none' : 'var(--shadow-float)',
                }}
              />
            </div>
          </div>
        </section>
      </div>

      {/* Add Element / Section Modal */}
      {showAddModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.78)', backdropFilter: 'blur(6px)', zIndex: 80, display: 'grid', placeItems: 'center', padding: '1rem' }}>
          <div className="card" style={{ width: '100%', maxWidth: 840, maxHeight: '85vh', overflowY: 'auto', background: 'var(--surface-solid)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 style={{ margin: 0 }}>Add Element ({widgets.length} Widgets)</h2>
              <button className="btn btn-sm" onClick={() => setShowAddModal(false)}>Close</button>
            </div>
            <div className="grid-3">
              {widgets.map((w) => (
                <div key={w.type} style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 12, padding: '0.85rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <div>
                    <span className="pill">{w.editorOnly ? `editor-only · ${w.type}` : w.group}</span>
                    <div style={{ fontWeight: 700, marginTop: '0.35rem' }}>{w.name}</div>
                    <div className="muted" style={{ fontSize: '0.78rem' }}>{w.summary}</div>
                  </div>
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      const newSec: Section = {
                        id: `sec-${Date.now().toString(36)}`,
                        origin: 'manual',
                        widget: { schemaVersion: w.schemaVersion, type: w.type, props: structuredClone(w.defaultProps) },
                      };
                      const next = [...page.sections];
                      if (insertAfterIndex !== null) next.splice(insertAfterIndex + 1, 0, newSec);
                      else next.push(newSec);
                      commitPage({ ...page, sections: next });
                      setSelectedSecId(newSec.id);
                      setLeftPanel('inspector');
                      setShowAddModal(false);
                    }}
                  >
                    Insert
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Publish & Export Modal */}
      {showPublishModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.78)', backdropFilter: 'blur(6px)', zIndex: 80, display: 'grid', placeItems: 'center', padding: '1rem' }}>
          <div className="card" style={{ width: '100%', maxWidth: 640, display: 'grid', gap: '0.9rem', background: 'var(--surface-solid)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>Publish &amp; Export</h2>
              <button className="btn btn-sm" onClick={() => setShowPublishModal(false)}>Close</button>
            </div>
            <div>
              <label className="label">Subdomain / Slug</label>
              <input className="input" value={publishSlug} onChange={(e) => setPublishSlug(e.target.value)} />
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                className="btn btn-primary"
                onClick={async () => {
                  try {
                    const res = await api.publishStory(story.id, publishSlug);
                    setStory(res.story);
                    setErrorMsg(null);
                  } catch (e) {
                    setErrorMsg(e instanceof Error ? e.message : 'Publish failed');
                  }
                }}
              >
                {story.status === 'published' ? 'Push Live Changes' : 'Publish story'}
              </button>
              {story.status === 'published' && (
                <button
                  className="btn btn-danger"
                  onClick={async () => {
                    const res = await api.unpublishStory(story.id);
                    setStory(res.story);
                  }}
                >
                  Unpublish (Free Live Slot)
                </button>
              )}
              <a className="btn" href={`/api/stories/${story.id}/export.zip`} target="_blank" rel="noreferrer">
                Download .zip (Pro)
              </a>
              <button className="btn" onClick={() => downloadFile(`${story.slug || story.id}.html`, previewHtml, 'text/html;charset=utf-8')}>
                Download .html
              </button>
            </div>
            {story.status === 'published' && story.slug && (
              <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 10, padding: '0.75rem', display: 'grid', gap: '0.5rem', fontSize: '0.82rem' }}>
                <div><strong>Live URL:</strong> <a href={`/s/${story.slug}`} target="_blank" rel="noreferrer">/s/{story.slug}</a></div>
                <div><strong>WordPress Shortcode:</strong> <code>{`[scrollytelling url="${window.location.origin}/s/${story.slug}" mode="inline" height="720"]`}</code></div>
                <div><strong>oEmbed Discovery:</strong> <code>{`${window.location.origin}/oembed?url=${encodeURIComponent(`${window.location.origin}/s/${story.slug}`)}`}</code></div>
              </div>
            )}
          </div>
        </div>
      )}

      {showGenModal && renderGenerationModal()}

      {/* Guided Interactive Editor Tour (from /help/editor/editor-tour) */}
      {showTour && (
        <div style={{ position: 'fixed', bottom: 20, right: 20, zIndex: 95, width: 'min(420px, calc(100vw - 32px))' }}>
          <div className="card" style={{ background: 'var(--surface-solid)', borderColor: 'var(--border-strong)', display: 'grid', gap: '0.7rem' }}>
            {(() => {
              const TOUR_STEPS = [
                {
                  title: '1. The Live Canvas (Click to Select)',
                  body: 'Click any section directly inside the middle canvas to outline it and open its Widget & Section Inspector in the left panel. Press Esc to step back out.',
                  action: () => { setEditorMode('edit'); setLeftPanel('inspector'); },
                },
                {
                  title: '2. Edit Mode vs. Preview Mode',
                  body: 'Switch between Edit and Preview in the top bar to read the story cleanly without selection outlines—press Esc anytime to return to Edit mode.',
                  action: () => setEditorMode('preview'),
                },
                {
                  title: '3. Desktop / Mobile Switch & Open in New Tab',
                  body: 'Toggle Mobile view to check phone layout framing inside a 375px viewport, or click Open in new tab to inspect the full-page render.',
                  action: () => { setEditorMode('edit'); setMobileView(true); },
                },
                {
                  title: '4. Customize Panel, AI Prompt & Bottom Rail',
                  body: 'Use Styles, Header, Footer, and Settings along the bottom-left rail, or tell AI how to rewrite the selected section. Manual edits are always free.',
                  action: () => { setMobileView(false); setLeftPanel('styles'); },
                },
                {
                  title: '5. Publish Story & Embed',
                  body: 'Click Publish story to pin a live snapshot at /s/<slug> with WordPress shortcode, oEmbed, and .zip export—while keeping future edits isolated in your draft.',
                  action: () => setLeftPanel('sections'),
                },
              ];
              const cur = TOUR_STEPS[tourStep] ?? TOUR_STEPS[0];
              return (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="pill">Editor Tour · {tourStep + 1}/{TOUR_STEPS.length}</span>
                    <button className="btn btn-sm" onClick={() => { setShowTour(false); setMobileView(false); setEditorMode('edit'); }}>Close</button>
                  </div>
                  <strong style={{ fontSize: '0.96rem' }}>{cur.title}</strong>
                  <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>{cur.body}</p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                    <button className="btn btn-sm" onClick={cur.action}>Try this step</button>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <button className="btn btn-sm" disabled={tourStep === 0} onClick={() => setTourStep((s) => Math.max(0, s - 1))}>Back</button>
                      {tourStep < TOUR_STEPS.length - 1 ? (
                        <button className="btn btn-sm btn-primary" onClick={() => setTourStep((s) => s + 1)}>Next</button>
                      ) : (
                        <button className="btn btn-sm btn-primary" onClick={() => { setShowTour(false); setMobileView(false); setEditorMode('edit'); }}>Done</button>
                      )}
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
