import React, { useEffect, useState } from 'react';
import { api } from '../api.ts';
import type { DesignTokens, Page, Section, Story, WidgetDefinition, WidgetType } from '../../core/types.ts';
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

type ViewportMode = 'desktop' | 'tablet' | 'mobile' | 'wp_720';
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

export function EditorPage({ storyId, navigate, onBalanceChange, balance }: Props) {
  const [stories, setStories] = useState<Story[]>([]);
  const [samples, setSamples] = useState<SampleItem[]>([]);
  const [story, setStory] = useState<Story | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const [undoStack, setUndoStack] = useState<Page[]>([]);
  const [redoStack, setRedoStack] = useState<Page[]>([]);
  const [selectedSecId, setSelectedSecId] = useState<string>('');
  const [leftTab, setLeftTab] = useState<'sections' | 'styles' | 'chrome' | 'media' | 'submissions'>('sections');
  const [rightTab, setRightTab] = useState<'inspector' | 'versions'>('inspector');
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('edit');
  const [viewport, setViewport] = useState<ViewportMode>('wp_720');
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [widgets, setWidgets] = useState<WidgetDefinition[]>([]);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [insertAfterIndex, setInsertAfterIndex] = useState<number | null>(null);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [showGenModal, setShowGenModal] = useState(false);
  const [publishSlug, setPublishSlug] = useState('');
  const [aiPromptText, setAiPromptText] = useState('');
  const [submissions, setSubmissions] = useState<Array<{ id: string; name: string; email: string; message: string; createdAt: string }>>([]);
  const [uploadedMedia, setUploadedMedia] = useState<Array<{ label: string; url: string; preview: string }>>([]);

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
        .renderStory(story.id, page)
        .then((r) => setPreviewHtml(r.html))
        .catch((e) => setErrorMsg(e instanceof Error ? e.message : 'Render error'));
    }, 180);
    return () => clearTimeout(t);
  }, [story?.id, page]);

  // Autosave debounced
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

  // Keyboard shortcuts: Esc exits preview; Cmd/Ctrl+Z undo; Cmd/Ctrl+Shift+Z redo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && editorMode === 'preview') {
        setEditorMode('edit');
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
  }, [editorMode, undoStack, redoStack, page]);

  // Workspace Dashboard when no storyId is selected (left menu is now in App.tsx .app-sidebar)
  if (!storyId || !story || !page) {
    return (
      <div className="container" style={{ display: 'grid', gap: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <span className="pill">Workspace · {balance} credits</span>
            <h1 style={{ margin: '0.35rem 0 0.2rem' }}>Your Stories</h1>
            <p className="muted" style={{ margin: 0 }}>Manual editing is always free. AI generation spends 48–72 credits.</p>
          </div>
          <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={() => setShowGenModal(true)}>+ Create with AI</button>
            <button
              className="btn"
              onClick={async () => {
                const res = await api.createStory({ templateId: 'data-storytelling-flagship' });
                navigate(`/editor/${res.story.id}`);
              }}
            >
              + Blank Story
            </button>
            <button className="btn" onClick={() => navigate('/templates')}>From Template</button>
          </div>
        </div>

        <div className="grid-3">
          {stories.map((st) => (
            <div key={st.id} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.8rem' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span className="pill">{st.status}</span>
                  <span className="muted" style={{ fontSize: '0.75rem' }}>{st.origin}</span>
                </div>
                <h3 style={{ margin: '0.6rem 0 0.2rem' }}>{st.page.title}</h3>
                <div className="muted" style={{ fontSize: '0.8rem' }}>{st.page.sections.length} sections</div>
              </div>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                <button className="btn btn-sm btn-primary" onClick={() => navigate(`/editor/${st.id}`)}>Open Editor</button>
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
                  <a className="btn btn-sm" href={`/s/${st.slug}`} target="_blank" rel="noreferrer">View Live</a>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Download Dummy Content Hub */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.9rem' }}>
            <div>
              <span className="pill">Sample Data &amp; Story Kits</span>
              <h2 style={{ margin: '0.35rem 0 0.1rem' }}>Download Dummy Content</h2>
              <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                Download sample CSV datasets, Markdown briefs, or a ready-made JSON story config—or load them straight into the editor.
              </p>
            </div>
          </div>
          <div className="grid-3">
            {samples.map((smp) => (
              <div key={smp.filename} style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 12, padding: '0.9rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.65rem' }}>
                <div>
                  <span className="pill">{smp.kind.toUpperCase()} · {smp.byteSize} B</span>
                  <div style={{ fontWeight: 700, marginTop: '0.45rem', fontSize: '0.92rem' }}>{smp.title}</div>
                  <p className="muted" style={{ fontSize: '0.78rem', margin: '0.25rem 0 0' }}>{smp.description}</p>
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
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
        </div>

        {showGenModal && renderGenerationModal()}
      </div>
    );
  }

  function renderGenerationModal() {
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(2, 8, 8, 0.78)', backdropFilter: 'blur(6px)', zIndex: 80, display: 'grid', placeItems: 'center', padding: '1rem' }}>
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
                  <div key={sc.id} style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 12, padding: '0.75rem', display: 'grid', gap: '0.4rem' }}>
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

  const selectedSec = page.sections.find((s) => s.id === selectedSecId) ?? page.sections[0];
  const selectedDef = selectedSec ? widgets.find((w) => w.type === selectedSec.widget.type) : undefined;
  const contrast = checkTokenContrast(page.design);
  const frameWidth = viewport === 'mobile' ? 360 : viewport === 'tablet' ? 768 : '100%';
  const frameHeight = viewport === 'wp_720' ? 720 : '100%';
  const hasFormSection = page.sections.some((s) => s.widget.type === 'form');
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
      {/* Editor Top Toolbar */}
      <div className="editor-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <button className="btn btn-sm" onClick={() => navigate('/app')}>&#8592; Dashboard</button>
          <input
            className="input"
            style={{ width: 210, fontWeight: 700, padding: '0.36rem 0.65rem' }}
            value={page.title}
            onChange={(e) => commitPage({ ...page, title: e.target.value })}
          />
          <span className="pill">{saveState === 'saving' ? 'Saving...' : saveState === 'error' ? 'Error' : 'Saved'}</span>
          <div style={{ display: 'inline-flex', background: 'var(--surface-2)', padding: 2, borderRadius: 999, border: '1px solid var(--border)' }}>
            <button className={`btn btn-sm ${editorMode === 'edit' ? 'btn-primary' : ''}`} style={{ border: 0 }} onClick={() => setEditorMode('edit')}>Edit</button>
            <button className={`btn btn-sm ${editorMode === 'preview' ? 'btn-primary' : ''}`} style={{ border: 0 }} onClick={() => setEditorMode('preview')}>Preview</button>
          </div>
          {editorMode === 'preview' && (
            <span className="muted" style={{ fontSize: '0.76rem' }}>Press Esc to exit preview</span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          <button className="btn btn-sm" onClick={undo} disabled={!undoStack.length} title="Cmd/Ctrl+Z">Undo</button>
          <button className="btn btn-sm" onClick={redo} disabled={!redoStack.length} title="Cmd/Ctrl+Shift+Z">Redo</button>
          <button className={`btn btn-sm ${viewport === 'desktop' ? 'btn-primary' : ''}`} onClick={() => setViewport('desktop')}>Desktop</button>
          <button className={`btn btn-sm ${viewport === 'tablet' ? 'btn-primary' : ''}`} onClick={() => setViewport('tablet')}>Tablet</button>
          <button className={`btn btn-sm ${viewport === 'mobile' ? 'btn-primary' : ''}`} onClick={() => setViewport('mobile')}>Mobile</button>
          <button className={`btn btn-sm ${viewport === 'wp_720' ? 'btn-primary' : ''}`} onClick={() => setViewport('wp_720')}>720px WP</button>
          <a className="btn btn-sm" href={`/preview/${story.id}`} target="_blank" rel="noreferrer">New Tab</a>
          <span className="pill" title="Available credits">&#9889; {balance} cr</span>
          <button className="btn btn-sm" onClick={() => { setInsertAfterIndex(null); setShowAddModal(true); }}>+ Add element</button>
          <button className="btn btn-sm btn-primary" onClick={() => setShowPublishModal(true)}>Publish story</button>
        </div>
      </div>

      {/* Main Editor Shell */}
      <div
        className="editor-shell"
        style={editorMode === 'preview' ? { gridTemplateColumns: '1fr' } : undefined}
      >
        {/* Left Sidebar: Sections / Styles / Header+Footer / Media / Submissions */}
        {editorMode === 'edit' && (
          <aside className="editor-pane" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.75rem' }}>
            <div style={{ overflowY: 'auto', flex: 1 }}>
              {leftTab === 'sections' && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
                    <strong style={{ fontSize: '0.88rem' }}>Sections ({page.sections.length})</strong>
                    <button className="btn btn-sm btn-primary" onClick={() => { setInsertAfterIndex(null); setShowAddModal(true); }}>+ Add</button>
                  </div>
                  <div style={{ display: 'grid', gap: '0.5rem' }}>
                    {page.sections.map((sec, idx) => {
                      const def = widgets.find((w) => w.type === sec.widget.type);
                      const active = sec.id === selectedSec?.id;
                      return (
                        <div
                          key={sec.id}
                          onClick={() => setSelectedSecId(sec.id)}
                          style={{
                            padding: '0.65rem',
                            borderRadius: 12,
                            border: `1.5px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                            background: active ? 'var(--accent-soft)' : 'var(--surface-solid)',
                            cursor: 'pointer',
                            opacity: sec.hidden ? 0.5 : 1,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.25rem' }}>
                            <strong style={{ fontSize: '0.82rem' }}>{idx + 1}. {def?.name || sec.widget.type}</strong>
                            {def?.editorOnly && <span className="pill" style={{ fontSize: '0.65rem' }}>Editor-only</span>}
                          </div>
                          <div className="muted" style={{ fontSize: '0.74rem', marginTop: '0.15rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {String(sec.widget.props.heading || sec.widget.props.sentence || sec.widget.props.productTitle || sec.id)}
                          </div>
                          <div style={{ display: 'flex', gap: '0.25rem', marginTop: '0.45rem', flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
                            <button
                              className="btn btn-sm"
                              disabled={idx === 0}
                              onClick={() => {
                                const copy = [...page.sections];
                                [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                                commitPage({ ...page, sections: copy });
                              }}
                              title="Move up"
                            >&#8593;</button>
                            <button
                              className="btn btn-sm"
                              disabled={idx === page.sections.length - 1}
                              onClick={() => {
                                const copy = [...page.sections];
                                [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                                commitPage({ ...page, sections: copy });
                              }}
                              title="Move down"
                            >&#8595;</button>
                            <button
                              className="btn btn-sm"
                              onClick={() => {
                                const dupSec: Section = {
                                  ...structuredClone(sec),
                                  id: `sec-${Date.now().toString(36)}`,
                                };
                                const copy = [...page.sections];
                                copy.splice(idx + 1, 0, dupSec);
                                commitPage({ ...page, sections: copy });
                                setSelectedSecId(dupSec.id);
                              }}
                              title="Duplicate section"
                            >Dup</button>
                            <button
                              className="btn btn-sm"
                              onClick={() => {
                                setInsertAfterIndex(idx);
                                setShowAddModal(true);
                              }}
                              title="Insert section below"
                            >+</button>
                            <button
                              className="btn btn-sm"
                              onClick={() => {
                                const copy = page.sections.map((s) => (s.id === sec.id ? { ...s, hidden: !s.hidden } : s));
                                commitPage({ ...page, sections: copy });
                              }}
                            >{sec.hidden ? 'Show' : 'Hide'}</button>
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
                </>
              )}

              {leftTab === 'styles' && (
                <div style={{ display: 'grid', gap: '0.85rem' }}>
                  <strong style={{ fontSize: '0.9rem' }}>Story Styles (Design Tokens)</strong>
                  {contrast.warnings.map((w) => <div key={w} className="warn-box">{w}</div>)}
                  <div>
                    <label className="label">Accent Color</label>
                    <input type="color" value={page.design.accentColor} onChange={(e) => commitPage({ ...page, design: { ...page.design, accentColor: e.target.value } })} />
                  </div>
                  <div>
                    <label className="label">Background Color</label>
                    <input type="color" value={page.design.backgroundColor} onChange={(e) => commitPage({ ...page, design: { ...page.design, backgroundColor: e.target.value } })} />
                  </div>
                  <div>
                    <label className="label">Text Color</label>
                    <input type="color" value={page.design.textColor} onChange={(e) => commitPage({ ...page, design: { ...page.design, textColor: e.target.value } })} />
                  </div>
                  <div>
                    <label className="label">Heading Font</label>
                    <select className="select" value={page.design.headingFont} onChange={(e) => commitPage({ ...page, design: { ...page.design, headingFont: e.target.value } })}>
                      {SUPPORTED_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label">Body Font</label>
                    <select className="select" value={page.design.bodyFont} onChange={(e) => commitPage({ ...page, design: { ...page.design, bodyFont: e.target.value } })}>
                      {SUPPORTED_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </div>
                  <button
                    className="btn btn-sm"
                    onClick={() => commitPage({
                      ...page,
                      design: { accentColor: '#0ea5e9', backgroundColor: '#0f172a', textColor: '#f8fafc', headingFont: 'Space Grotesk', bodyFont: 'Inter' },
                    })}
                  >
                    Match Brand Preset (Slate)
                  </button>
                </div>
              )}

              {leftTab === 'chrome' && (
                <div style={{ display: 'grid', gap: '0.85rem' }}>
                  <strong style={{ fontSize: '0.9rem' }}>Header, Footer &amp; SEO</strong>
                  <div>
                    <label className="label">Header Logo URL</label>
                    <input className="input" value={page.headerLogoUrl || ''} onChange={(e) => commitPage({ ...page, headerLogoUrl: e.target.value || undefined })} placeholder="https://..." />
                  </div>
                  <div>
                    <label className="label">Footer Text</label>
                    <input className="input" value={page.footerText || ''} onChange={(e) => commitPage({ ...page, footerText: e.target.value || undefined })} placeholder="© 2026 Editorial Team" />
                  </div>
                  <div>
                    <label className="label">SEO Meta Description</label>
                    <textarea className="textarea" rows={3} value={page.description || ''} onChange={(e) => commitPage({ ...page, description: e.target.value || undefined })} />
                  </div>
                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', display: 'grid', gap: '0.45rem' }}>
                    <strong style={{ fontSize: '0.82rem' }}>Download Story Files</strong>
                    <button className="btn btn-sm" onClick={() => downloadFile(`${story.slug || story.id}.html`, previewHtml, 'text/html;charset=utf-8')}>
                      Download .html
                    </button>
                    <button className="btn btn-sm" onClick={() => downloadFile(`${story.slug || story.id}.json`, JSON.stringify(page, null, 2), 'application/json')}>
                      Download .json config
                    </button>
                  </div>
                </div>
              )}

              {leftTab === 'media' && (
                <div style={{ display: 'grid', gap: '0.75rem' }}>
                  <strong style={{ fontSize: '0.9rem' }}>Media Library</strong>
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
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    {allMedia.map((m, idx) => (
                      <div key={idx} style={{ background: 'var(--surface-solid)', border: '1px solid var(--border)', borderRadius: 10, padding: '0.4rem', display: 'grid', gap: '0.35rem' }}>
                        <img src={m.preview} alt={m.label} style={{ width: '100%', height: 68, objectFit: 'cover', borderRadius: 6 }} />
                        <div style={{ fontSize: '0.72rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.label}</div>
                        <button
                          className="btn btn-sm"
                          onClick={() => {
                            if (!selectedSec) return;
                            const p = { ...selectedSec.widget.props };
                            if ('posterUrl' in p) p.posterUrl = m.url;
                            else if ('imageUrl' in p) p.imageUrl = m.url;
                            else if ('backgroundUrl' in p) p.backgroundUrl = m.url;
                            else navigator.clipboard?.writeText(m.url);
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
              )}

              {leftTab === 'submissions' && (
                <div style={{ display: 'grid', gap: '0.65rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.88rem' }}>Form Submissions ({submissions.length})</strong>
                    <a className="btn btn-sm" href={`/api/stories/${story.id}/submissions.csv`} target="_blank" rel="noreferrer">CSV</a>
                  </div>
                  {submissions.length === 0 ? (
                    <p className="muted" style={{ fontSize: '0.8rem' }}>No submissions yet. Publish this story to accept form entries.</p>
                  ) : (
                    submissions.map((sub) => (
                      <div key={sub.id} style={{ background: '#ffffff', padding: '0.6rem', borderRadius: 10, border: '1px solid var(--border)', fontSize: '0.78rem' }}>
                        <strong>{sub.name}</strong> ({sub.email})
                        <div className="muted">{sub.message}</div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Bottom 4-button rail (matched to app.scrollytelling.ai) */}
            <div style={{ display: 'grid', gridTemplateColumns: hasFormSection ? 'repeat(5, 1fr)' : 'repeat(4, 1fr)', gap: '0.25rem', borderTop: '1px solid var(--border)', paddingTop: '0.65rem' }}>
              <button className={`btn btn-sm ${leftTab === 'sections' ? 'btn-primary' : ''}`} style={{ padding: '0.35rem 0.2rem', fontSize: '0.72rem' }} onClick={() => setLeftTab('sections')}>Sections</button>
              <button className={`btn btn-sm ${leftTab === 'styles' ? 'btn-primary' : ''}`} style={{ padding: '0.35rem 0.2rem', fontSize: '0.72rem' }} onClick={() => setLeftTab('styles')}>Styles</button>
              <button className={`btn btn-sm ${leftTab === 'chrome' ? 'btn-primary' : ''}`} style={{ padding: '0.35rem 0.2rem', fontSize: '0.72rem' }} onClick={() => setLeftTab('chrome')}>Header</button>
              <button className={`btn btn-sm ${leftTab === 'media' ? 'btn-primary' : ''}`} style={{ padding: '0.35rem 0.2rem', fontSize: '0.72rem' }} onClick={() => setLeftTab('media')}>Media</button>
              {hasFormSection && (
                <button className={`btn btn-sm ${leftTab === 'submissions' ? 'btn-primary' : ''}`} style={{ padding: '0.35rem 0.2rem', fontSize: '0.72rem' }} onClick={() => setLeftTab('submissions')}>Leads</button>
              )}
            </div>
          </aside>
        )}

        {/* Center: Live Canvas */}
        <section className="editor-canvas-wrap">
          {editorMode === 'edit' && selectedSec && typeof selectedSec.widget.props.heading === 'string' && (
            <div style={{ padding: '0.45rem 0.9rem', background: 'var(--bg-elev)', borderBottom: '1px solid var(--border)', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <span className="muted" style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>Inline Heading:</span>
              <input
                className="input"
                value={String(selectedSec.widget.props.heading)}
                onChange={(e) => {
                  const nextSecs = page.sections.map((s) =>
                    s.id === selectedSec.id ? { ...s, widget: { ...s.widget, props: { ...s.widget.props, heading: e.target.value } } } : s,
                  );
                  commitPage({ ...page, sections: nextSecs });
                }}
              />
            </div>
          )}
          <div className="editor-viewport">
            <iframe
              title="Story Canvas"
              srcDoc={previewHtml}
              style={{
                width: frameWidth,
                height: frameHeight,
                minHeight: 540,
                border: '1px solid var(--border)',
                borderRadius: 16,
                background: page.design.backgroundColor,
                boxShadow: 'var(--shadow-float)',
              }}
            />
          </div>
        </section>

        {/* Right: Schema-Driven Inspector, Section Theme Override, AI Prompt Bar & History */}
        {editorMode === 'edit' && (
          <aside className="editor-pane right">
            <div style={{ display: 'flex', gap: '0.35rem', marginBottom: '0.9rem' }}>
              <button className={`btn btn-sm ${rightTab === 'inspector' ? 'btn-primary' : ''}`} onClick={() => setRightTab('inspector')}>Inspector</button>
              <button className={`btn btn-sm ${rightTab === 'versions' ? 'btn-primary' : ''}`} onClick={() => setRightTab('versions')}>History ({story.versionHistory.length})</button>
            </div>

            {errorMsg && <div className="err-box" style={{ marginBottom: '0.8rem' }}>{errorMsg}</div>}

            {rightTab === 'inspector' && selectedSec && selectedDef && (
              <div style={{ display: 'grid', gap: '1rem' }}>
                <div style={{ background: 'var(--surface-solid)', padding: '0.75rem', borderRadius: 12, border: '1px solid var(--border)', display: 'grid', gap: '0.5rem' }}>
                  <div style={{ fontSize: '0.76rem', color: 'var(--muted)', fontWeight: 600 }}>
                    Tell AI how to change this {selectedDef.name} (4 cr)
                  </div>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <input
                      className="input"
                      placeholder="e.g. Make headline punchier..."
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
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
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
                        {act} (-4)
                      </button>
                    ))}
                  </div>
                </div>

                {/* Section-level Theme Override */}
                <details style={{ background: 'var(--surface-solid)', padding: '0.65rem 0.75rem', borderRadius: 12, border: '1px solid var(--border)' }}>
                  <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Section Theme Override</summary>
                  <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.6rem' }}>
                    <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
                      <label className="label" style={{ margin: 0, width: 65 }}>Accent</label>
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
                      <label className="label" style={{ margin: 0, width: 35 }}>Bg</label>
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
                    </div>
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        const nextSecs = page.sections.map((s) =>
                          s.id === selectedSec.id ? { ...s, widget: { ...s.widget, theme: undefined } } : s,
                        );
                        commitPage({ ...page, sections: nextSecs });
                      }}
                    >
                      Reset to Global Tokens
                    </button>
                  </div>
                </details>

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
              </div>
            )}

            {rightTab === 'versions' && (
              <div style={{ display: 'grid', gap: '0.75rem' }}>
                <button
                  className="btn btn-sm btn-primary"
                  onClick={async () => {
                    const res = await api.updateStory(story.id, page, `Checkpoint ${new Date().toLocaleTimeString()}`);
                    setStory(res.story);
                  }}
                >
                  Save Named Checkpoint
                </button>
                {story.versionHistory.map((chk) => (
                  <div key={chk.id} style={{ background: 'var(--surface-solid)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <strong style={{ fontSize: '0.82rem' }}>{chk.label}</strong>
                    <div className="muted" style={{ fontSize: '0.74rem' }}>{chk.createdAt}</div>
                    <button className="btn btn-sm" style={{ marginTop: '0.35rem' }} onClick={() => commitPage(chk.page)}>
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Add Element / Section Modal */}
      {showAddModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(2, 8, 8, 0.78)', backdropFilter: 'blur(6px)', zIndex: 80, display: 'grid', placeItems: 'center', padding: '1rem' }}>
          <div className="card" style={{ width: '100%', maxWidth: 840, maxHeight: '85vh', overflowY: 'auto', background: 'var(--surface-solid)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 style={{ margin: 0 }}>Add Element ({widgets.length} Widgets)</h2>
              <button className="btn btn-sm" onClick={() => setShowAddModal(false)}>Close</button>
            </div>
            <div className="grid-3">
              {widgets.map((w) => (
                <div key={w.type} style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 14, padding: '0.85rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.5rem' }}>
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

      {/* Publish & Embed Modal */}
      {showPublishModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(2, 8, 8, 0.78)', backdropFilter: 'blur(6px)', zIndex: 80, display: 'grid', placeItems: 'center', padding: '1rem' }}>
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
                {story.status === 'published' ? 'Push Live Changes' : 'Publish Story'}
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
              <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 12, padding: '0.75rem', display: 'grid', gap: '0.5rem', fontSize: '0.82rem' }}>
                <div><strong>Live URL:</strong> <a href={`/s/${story.slug}`} target="_blank" rel="noreferrer">/s/{story.slug}</a></div>
                <div><strong>WordPress Shortcode:</strong> <code>{`[scrollytelling url="${window.location.origin}/s/${story.slug}" mode="inline" height="720"]`}</code></div>
                <div><strong>oEmbed Discovery:</strong> <code>{`${window.location.origin}/oembed?url=${encodeURIComponent(`${window.location.origin}/s/${story.slug}`)}`}</code></div>
              </div>
            )}
          </div>
        </div>
      )}

      {showGenModal && renderGenerationModal()}
    </div>
  );
}
