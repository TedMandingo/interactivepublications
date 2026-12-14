import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.ts';
import type { Page, PartStyle, Section, Story, Template, WidgetDefinition, WidgetType } from '../../core/types.ts';
import { checkTokenContrast, SUPPORTED_FONTS } from '../../core/theme.ts';
import { CREDIT_COSTS } from '../../core/pricing.ts';
import type { ScenePlan } from '../../core/generation.ts';
import { SchemaForm } from '../components/SchemaForm.tsx';
import { UNSPLASH_ARCHITECTURE_PHOTOS } from '../../core/dummy-content.ts';
import {
  AI_IMAGE_MODELS,
  DEFAULT_AI_IMAGE_MODEL_ID,
  type WorkspaceMediaItem,
} from '../../core/media.ts';
import {
  applyCommittedChange,
  reorderSectionsRelative,
  stepRedoChange,
  stepUndoChange,
  type ChangeMeta,
  type HistoryEntry,
} from '../../core/editor-history.ts';
import {
  deleteArrayPart,
  findImageListProp,
  formatPartLabel,
  getParentPartPath,
  getPartValue,
  isImagePartPath,
  moveArrayPart,
  parsePartPath,
  reorderArrayPartRelative,
  setPartValue,
} from '../../core/subparts.ts';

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

const BUILTIN_MEDIA: Array<{ label: string; category: 'architecture' | 'interior' | 'samples'; url: string; preview: string }> = [
  ...UNSPLASH_ARCHITECTURE_PHOTOS.map((p) => ({ label: p.title, category: p.category, url: p.url, preview: p.url })),
  { label: 'Sample Plate 1', category: 'samples', url: 'https://images.scrollcraft.local/sample-1.svg', preview: '/app-assets/samples/sample-1.svg' },
  { label: 'Sample Plate 2', category: 'samples', url: 'https://images.scrollcraft.local/sample-2.svg', preview: '/app-assets/samples/sample-2.svg' },
  { label: 'Sample Plate 3', category: 'samples', url: 'https://images.scrollcraft.local/sample-3.svg', preview: '/app-assets/samples/sample-3.svg' },
  { label: 'Sample Plate 4', category: 'samples', url: 'https://images.scrollcraft.local/sample-4.svg', preview: '/app-assets/samples/sample-4.svg' },
  { label: 'Rocket Frame 01', category: 'samples', url: 'https://cdn.scrollcraft.local/app-assets/widgets/rocket-v2/frames/0001.jpg', preview: '/app-assets/widgets/rocket-v2/frames/0001.jpg' },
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

const SAFE_POS_CSS_RE = /^(?:auto|none|inherit|normal|0|\d{1,4}(?:\.\d+)?(?:px|rem|em|%|vw|vh|ch)?)$/i;
const SAFE_SIGNED_CSS_RE = /^(?:auto|none|inherit|normal|0|-?\d{1,4}(?:\.\d+)?(?:px|rem|em|%|vw|vh|ch)?)$/i;
const SAFE_COLOR_CSS_RE = /^(?:transparent|#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/;

function CssFieldInput({
  value,
  placeholder,
  title,
  style,
  validate,
  onCommit,
}: {
  value: string;
  placeholder?: string;
  title?: string;
  style?: React.CSSProperties;
  validate: (v: string) => boolean;
  onCommit: (val: string | undefined) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(value);
  }, [value, focused]);

  return (
    <input
      className="input"
      title={title}
      placeholder={placeholder}
      style={{ padding: '0.28rem 0.45rem', fontSize: '0.74rem', ...style }}
      value={focused ? draft : value}
      onFocus={() => {
        setDraft(value);
        setFocused(true);
      }}
      onBlur={() => {
        setFocused(false);
        const trimmed = draft.trim();
        if (!trimmed) {
          onCommit(undefined);
        } else if (validate(trimmed)) {
          onCommit(trimmed);
        } else {
          setDraft(value);
        }
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        const trimmed = next.trim();
        if (!trimmed) onCommit(undefined);
        else if (validate(trimmed)) onCommit(trimmed);
      }}
    />
  );
}

const EDITOR_COLOR_PALETTE = [
  '#ffffff',
  '#09090b',
  '#1c69d4',
  '#1e3a8a',
  '#3b82f6',
  '#ec0b0b',
  '#f97316',
  '#facc15',
  '#10b981',
  '#14b8a6',
  '#a855f7',
  '#a1a1aa',
] as const;

function ColorControlRow({
  label,
  explicitVal,
  renderedVal,
  fallbackHex,
  paletteColors,
  isOpen,
  onToggleOpen,
  onChange,
  onClear,
}: {
  label: string;
  explicitVal?: string;
  renderedVal?: string;
  fallbackHex: string;
  paletteColors: string[];
  isOpen: boolean;
  onToggleOpen: () => void;
  onChange: (hex: string | undefined) => void;
  onClear: () => void;
}) {
  const displayColor = explicitVal || renderedVal || fallbackHex;
  const spectrumVal = displayColor.startsWith('#') ? displayColor : fallbackHex;

  return (
    <div style={{ display: 'grid', gap: '0.35rem' }}>
      <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
        <label className="label" style={{ margin: 0, width: 66 }}>{label}</label>
        <button
          type="button"
          title={`Open ${label} color picker & palette`}
          aria-label={`Open ${label} color picker`}
          onClick={onToggleOpen}
          style={{
            width: 26,
            height: 26,
            borderRadius: 6,
            border: '1px solid var(--border-strong)',
            background: displayColor === 'transparent'
              ? 'repeating-conic-gradient(#3f3f46 0% 25%, #18181b 0% 50%) 50% / 10px 10px'
              : displayColor,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        />
        <CssFieldInput
          value={explicitVal || ''}
          placeholder={renderedVal || fallbackHex}
          title={`${label} color hex (e.g. #1C69D4)`}
          validate={(v) => SAFE_COLOR_CSS_RE.test(v)}
          onCommit={(v) => onChange(v)}
        />
        {(explicitVal || label === 'Background') && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '0.2rem 0.4rem' }}
            title={`Clear ${label.toLowerCase()} override`}
            onClick={onClear}
          >
            &times;
          </button>
        )}
      </div>

      {isOpen && (
        <div
          style={{
            background: 'var(--surface-solid)',
            border: '1px solid rgba(14, 165, 233, 0.45)',
            borderRadius: 12,
            padding: '0.55rem',
            boxShadow: 'var(--shadow-card)',
            display: 'grid',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.7rem' }}>
            <strong style={{ color: 'var(--text)' }}>{label} Picker</strong>
            <button type="button" className="btn btn-sm" style={{ padding: '0.1rem 0.4rem', fontSize: '0.68rem' }} onClick={onToggleOpen}>Done</button>
          </div>
          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
            <input
              type="color"
              aria-label={`${label} spectrum picker`}
              value={spectrumVal}
              onChange={(e) => onChange(e.target.value)}
              style={{ width: 38, height: 28, cursor: 'pointer', border: 0, background: 'transparent' }}
            />
            <span className="muted" style={{ fontSize: '0.68rem' }}>Hex:</span>
            <CssFieldInput
              value={explicitVal || renderedVal || ''}
              placeholder="#1C69D4"
              title="Paste exact hex code"
              validate={(v) => SAFE_COLOR_CSS_RE.test(v)}
              onCommit={(v) => onChange(v)}
            />
          </div>
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <span className="muted" style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase' }}>Palette</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '0.3rem' }}>
              {paletteColors.slice(0, 12).map((sw, idx) => (
                <button
                  key={`${sw}-${idx}`}
                  type="button"
                  title={sw}
                  aria-label={`Swatch ${sw}`}
                  onClick={() => onChange(sw)}
                  style={{
                    height: 22,
                    borderRadius: 6,
                    border: displayColor.toLowerCase() === sw.toLowerCase() ? '2px solid #0077ff' : '1px solid rgba(15,23,42,0.18)',
                    background: sw,
                    cursor: 'pointer',
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type ImageChooserPanelProps = {
  currentUrl: string;
  balance: number;
  storyId: string;
  accentColor: string;
  bgColor: string;
  onSetUrl: (nextUrl: string, metaLabel: string, detail?: string, kind?: ChangeMeta['kind']) => void;
  onUploadedItem: (item: WorkspaceMediaItem, fileName: string) => void;
  onGeneratedItem: (item: WorkspaceMediaItem, nextBalance: number, promptUsed: string, modelName: string) => void;
  onOpenLibrary: () => void;
  onError: (msg: string) => void;
};

function ImageChooserPanel({
  currentUrl,
  balance,
  storyId,
  accentColor,
  bgColor,
  onSetUrl,
  onUploadedItem,
  onGeneratedItem,
  onOpenLibrary,
  onError,
}: ImageChooserPanelProps) {
  const [chooserOpen, setChooserOpen] = useState(!currentUrl);
  const [aiExpanded, setAiExpanded] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [modelId, setModelId] = useState(DEFAULT_AI_IMAGE_MODEL_ID);
  const [busy, setBusy] = useState(false);
  const [showUrlRow, setShowUrlRow] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const selectedModel = AI_IMAGE_MODELS.find((m) => m.id === modelId) ?? AI_IMAGE_MODELS[0];
  const previewSrc = currentUrl.startsWith('https://images.scrollcraft.local/')
    ? `/app-assets/samples/${currentUrl.slice('https://images.scrollcraft.local/'.length)}`
    : currentUrl.startsWith('https://cdn.scrollcraft.local/app-assets/')
      ? `/app-assets/${currentUrl.slice('https://cdn.scrollcraft.local/app-assets/'.length)}`
      : currentUrl;

  const handleUploadFile = async (file: File) => {
    setBusy(true);
    try {
      const dataUri = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read selected image file'));
        reader.readAsDataURL(file);
      });
      const res = await api.uploadMedia({
        filename: file.name,
        mimeType: file.type || 'image/png',
        dataUri,
      });
      onUploadedItem(res.item, file.name);
      setChooserOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async () => {
    const clean = aiPrompt.trim();
    if (!clean) return;
    setBusy(true);
    try {
      const res = await api.generateMedia({
        prompt: clean,
        modelId,
        storyId,
        accent: accentColor,
        bg: bgColor,
      });
      onGeneratedItem(res.item, res.balance, clean, selectedModel.name);
      setChooserOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'AI image generation failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: '0.5rem' }}>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.currentTarget.value = '';
          if (f) void handleUploadFile(f);
        }}
      />

      {/* Preview box or empty state */}
      {previewSrc ? (
        <div style={{ position: 'relative', borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--bg)' }}>
          <img src={previewSrc} alt="Current image" style={{ width: '100%', height: 112, objectFit: 'cover', display: 'block' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', padding: '0.35rem 0.45rem', background: 'rgba(255,255,255,0.92)', borderTop: '1px solid var(--border)' }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setChooserOpen(!chooserOpen)}>
              {chooserOpen ? 'Hide options' : 'Change image'}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setShowUrlRow(!showUrlRow)} title="Paste or inspect URL">
              URL
            </button>
          </div>
        </div>
      ) : (
        <div
          style={{
            border: '1px dashed rgba(148,163,184,0.45)',
            borderRadius: 8,
            padding: '0.75rem',
            textAlign: 'center',
            display: 'grid',
            gap: '0.4rem',
            background: 'var(--bg)',
          }}
        >
          <div className="muted" style={{ fontSize: '0.76rem' }}>No image yet</div>
          <button type="button" className="btn btn-sm btn-primary" style={{ justifySelf: 'center' }} onClick={() => setChooserOpen(true)}>
            Change image
          </button>
        </div>
      )}

      {/* Three ways to set an image: AI generate · Upload image · Media library */}
      {(chooserOpen || !previewSrc) && (
        <div style={{ display: 'grid', gap: '0.45rem', background: 'var(--bg)', padding: '0.5rem', borderRadius: 8, border: '1px solid var(--border)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.3rem' }}>
            <button
              type="button"
              className={`btn btn-sm ${aiExpanded ? 'btn-primary' : ''}`}
              disabled={busy}
              title={`Generating a new image costs ${selectedModel.credits} credits. Your balance: ${balance} credits.`}
              style={{ fontSize: '0.7rem', padding: '0.35rem 0.25rem', display: 'grid', gap: '0.1rem', justifyItems: 'center' }}
              onClick={() => setAiExpanded(!aiExpanded)}
            >
              <span>AI generate</span>
              <span style={{ fontSize: '0.62rem', opacity: 0.85 }}>{selectedModel.credits} cr</span>
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              title="Use a file from your computer (Free · 0 credits)"
              style={{ fontSize: '0.7rem', padding: '0.35rem 0.25rem', display: 'grid', gap: '0.1rem', justifyItems: 'center' }}
              onClick={() => fileRef.current?.click()}
            >
              <span>Upload image</span>
              <span style={{ fontSize: '0.62rem', opacity: 0.72 }}>Free</span>
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              title="Reuse anything uploaded or generated across stories (Free · 0 credits)"
              style={{ fontSize: '0.7rem', padding: '0.35rem 0.25rem', display: 'grid', gap: '0.1rem', justifyItems: 'center' }}
              onClick={onOpenLibrary}
            >
              <span>Media library</span>
              <span style={{ fontSize: '0.62rem', opacity: 0.72 }}>Reuse</span>
            </button>
          </div>

          {aiExpanded && (
            <div style={{ display: 'grid', gap: '0.4rem', paddingTop: '0.2rem', borderTop: '1px solid var(--border)' }}>
              <div>
                <label className="label" style={{ fontSize: '0.64rem', textTransform: 'uppercase' }}>
                  Image model &middot; Credits per image
                </label>
                <select className="select" value={modelId} onChange={(e) => setModelId(e.target.value)} style={{ fontSize: '0.75rem' }}>
                  {AI_IMAGE_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.credits} cr){m.badge ? ` · ${m.badge}` : ''} — {m.description}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                className="textarea"
                rows={3}
                placeholder="Describe the image you want AI to generate, e.g. a barista pouring latte art, warm morning light, shallow depth of field..."
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                <span className="muted" style={{ fontSize: '0.7rem' }}>
                  {selectedModel.credits} credits &middot; you have {balance}
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={busy || !aiPrompt.trim() || balance < selectedModel.credits}
                  onClick={() => void handleGenerate()}
                >
                  {busy ? 'Generating...' : 'Generate'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {showUrlRow && (
        <div style={{ display: 'grid', gap: '0.25rem' }}>
          <label className="label" style={{ fontSize: '0.68rem' }}>Direct Image URL</label>
          <input
            className="input"
            value={currentUrl}
            placeholder="https://... or /app-assets/..."
            onChange={(e) => onSetUrl(e.target.value, 'Updated image URL', e.target.value.slice(0, 60), 'edit')}
          />
        </div>
      )}
    </div>
  );
}

export function EditorPage({ storyId, navigate, onBalanceChange, balance }: Props) {
  const [stories, setStories] = useState<Story[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [samples, setSamples] = useState<SampleItem[]>([]);
  const [story, setStory] = useState<Story | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const [undoStack, setUndoStack] = useState<Page[]>([]);
  const [redoStack, setRedoStack] = useState<Page[]>([]);
  const [chatHistory, setChatHistory] = useState<HistoryEntry[]>([]);
  const [redoHistory, setRedoHistory] = useState<HistoryEntry[]>([]);
  const [selectedSecId, setSelectedSecId] = useState<string>('');
  const [selectedSubPart, setSelectedSubPart] = useState<string | null>(null);
  const [confirmDeleteSecId, setConfirmDeleteSecId] = useState<string | null>(null);
  const [confirmDeletePart, setConfirmDeletePart] = useState<{ sectionId: string; partPath: string } | null>(null);
  const [dragImageIdx, setDragImageIdx] = useState<number | null>(null);
  const [computedStyles, setComputedStyles] = useState<Record<string, string> | null>(null);
  const [openColorKey, setOpenColorKey] = useState<'text' | 'background' | 'border' | null>(null);
  const contentInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [openHistoryMenuId, setOpenHistoryMenuId] = useState<string | null>(null);

  // Original 2-pane left sidebar state
  const [leftPanel, setLeftPanel] = useState<'sections' | 'add' | 'inspector' | 'chat' | 'styles' | 'header' | 'footer' | 'settings' | 'media'>('sections');
  const [addSearch, setAddSearch] = useState('');
  const [mediaDrawerSearch, setMediaDrawerSearch] = useState('');
  const [mediaDrawerFilter, setMediaDrawerFilter] = useState<'all' | 'workspace' | 'architecture' | 'interior' | 'samples'>('all');
  const [mediaLibraryTarget, setMediaLibraryTarget] = useState<{ label: string; returnPanel: 'inspector' | 'settings'; apply: (url: string, metaLabel: string) => void } | null>(null);
  const [expandedItemImgPath, setExpandedItemImgPath] = useState<string | null>(null);
  const [dragSecId, setDragSecId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ idx: number; position: 'before' | 'after' } | null>(null);
  const [editorNotice, setEditorNotice] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const canvasMsgHandlerRef = useRef<(ev: MessageEvent) => void>(() => {});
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
  const [workspaceMedia, setWorkspaceMedia] = useState<WorkspaceMediaItem[]>([]);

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
    api.listMedia().then((d) => setWorkspaceMedia(d.items)).catch(() => {});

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
        setChatHistory([]);
        setRedoHistory([]);
        setSelectedSubPart(null);
        setConfirmDeleteSecId(null);
        setConfirmDeletePart(null);
        setComputedStyles(null);
        setOpenColorKey(null);
        setOpenHistoryMenuId(null);
      })
      .catch((e) => setErrorMsg(e instanceof Error ? e.message : 'Failed to load story'));
    api.listSubmissions(storyId).then((r) => setSubmissions(r.submissions)).catch(() => {});
  }, [storyId]);

  useEffect(() => {
    if (!story || !page) return;
    const t = setTimeout(() => {
      api
        .renderStory(
          story.id,
          page,
          editorMode === 'edit' ? selectedSecId : undefined,
          editorMode === 'edit' && selectedSecId ? selectedSubPart || '' : undefined,
        )
        .then((r) => setPreviewHtml(r.html))
        .catch((e) => setErrorMsg(e instanceof Error ? e.message : 'Render error'));
    }, 180);
    return () => clearTimeout(t);
  }, [story?.id, page, editorMode, selectedSecId, selectedSubPart]);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => canvasMsgHandlerRef.current(ev);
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

  const commitPage = (nextPage: Page, meta?: ChangeMeta) => {
    setConfirmDeleteSecId(null);
    setOpenHistoryMenuId(null);
    if (page) {
      const res = applyCommittedChange(
        { currentPage: page, undoStack, redoStack, chatHistory, redoHistory },
        nextPage,
        meta ?? { label: 'Updated story', kind: 'edit' },
      );
      setUndoStack(res.undoStack);
      setRedoStack(res.redoStack);
      setChatHistory(res.chatHistory);
      setRedoHistory(res.redoHistory);
      setPage(res.page);
    } else {
      setPage(nextPage);
    }
    setSaveState('saving');
  };

  const undo = () => {
    if (!undoStack.length || !page) return;
    const res = stepUndoChange({
      currentPage: page,
      undoStack,
      redoStack,
      chatHistory,
      redoHistory,
    });
    if (!res) return;
    setUndoStack(res.undoStack);
    setRedoStack(res.redoStack);
    setChatHistory(res.chatHistory);
    setRedoHistory(res.redoHistory);
    setPage(res.page);
    setSaveState('saving');
    setOpenHistoryMenuId(null);
    setConfirmDeleteSecId(null);
    setSelectedSubPart(null);
    if (res.undoneEntry?.sectionId && res.page.sections.some((s) => s.id === res.undoneEntry?.sectionId)) {
      setSelectedSecId(res.undoneEntry.sectionId);
    } else if (selectedSecId && !res.page.sections.some((s) => s.id === selectedSecId)) {
      setSelectedSecId('');
      if (leftPanel === 'inspector') setLeftPanel('sections');
    }
  };

  const redo = () => {
    if (!redoStack.length || !page) return;
    const res = stepRedoChange({
      currentPage: page,
      undoStack,
      redoStack,
      chatHistory,
      redoHistory,
    });
    if (!res) return;
    setUndoStack(res.undoStack);
    setRedoStack(res.redoStack);
    setChatHistory(res.chatHistory);
    setRedoHistory(res.redoHistory);
    setPage(res.page);
    setSaveState('saving');
    setOpenHistoryMenuId(null);
    setConfirmDeleteSecId(null);
  };

  const clearSelection = (nextPanel?: 'sections' | 'add' | 'inspector' | 'chat' | 'styles' | 'header' | 'footer' | 'settings') => {
    setSelectedSecId('');
    setSelectedSubPart(null);
    setConfirmDeleteSecId(null);
    setConfirmDeletePart(null);
    setComputedStyles(null);
    setOpenColorKey(null);
    iframeRef.current?.contentWindow?.postMessage({ type: 'sc:set-selection', sectionId: '', partPath: '' }, '*');
    if (nextPanel) setLeftPanel(nextPanel);
    else if (leftPanel === 'inspector') setLeftPanel('sections');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showTour) setShowTour(false);
        else if (confirmDeletePart) setConfirmDeletePart(null);
        else if (confirmDeleteSecId) setConfirmDeleteSecId(null);
        else if (openHistoryMenuId) setOpenHistoryMenuId(null);
        else if (showAddModal) setShowAddModal(false);
        else if (editorMode === 'preview') setEditorMode('edit');
        else if (leftPanel === 'add') setLeftPanel('sections');
        else if (selectedSubPart) {
          const parentPart = getParentPartPath(selectedSubPart);
          setSelectedSubPart(parentPart);
          iframeRef.current?.contentWindow?.postMessage({ type: 'sc:clear-subpart', partPath: parentPart || '' }, '*');
        } else if (selectedSecId) {
          clearSelection();
        }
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
  }, [editorMode, leftPanel, showTour, showAddModal, confirmDeletePart, confirmDeleteSecId, openHistoryMenuId, selectedSubPart, selectedSecId, undoStack, redoStack, chatHistory, redoHistory, page]);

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
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.52)', backdropFilter: 'blur(6px)', zIndex: 80, display: 'grid', placeItems: 'center', padding: '1rem' }}>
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

  const getWidgetLabel = (sec?: Section): string => {
    if (!sec) return 'Section';
    if (sec.widget.type === 'custom' && sec.widget.props.displayMode === 'image') return 'Image';
    return widgets.find((w) => w.type === sec.widget.type)?.name || sec.widget.type;
  };

  const insertWidgetAt = (widgetType: WidgetType, afterIndex?: number | null, customProps?: Record<string, unknown>, customLabel?: string) => {
    if (!page) return;
    const def = widgets.find((w) => w.type === widgetType);
    if (!def) return;
    const activeIdx = page.sections.findIndex((s) => s.id === selectedSecId);
    const targetIdx = afterIndex !== undefined && afterIndex !== null ? afterIndex : activeIdx >= 0 ? activeIdx : page.sections.length - 1;
    const targetSec = page.sections[Math.max(0, targetIdx)];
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
    next.splice(Math.max(0, targetIdx + 1), 0, newSec);
    commitPage(
      { ...page, sections: next },
      { label: `Added ${customLabel || def.name}`, kind: 'add', sectionId: newSec.id },
    );
    setSelectedSecId(newSec.id);
    setSelectedSubPart(customProps?.displayMode === 'image' ? 'imageUrl' : null);
    setLeftPanel('inspector');
    setEditorNotice(
      `Placed ${customLabel || def.name} in a new section below (one widget per section${targetSec?.layout ? ', matching background' : ''}).`,
    );
  };

  const moveSectionById = (sectionId: string, direction: -1 | 1) => {
    if (!page) return;
    const idx = page.sections.findIndex((s) => s.id === sectionId);
    const nextIdx = idx + direction;
    if (idx === -1 || nextIdx < 0 || nextIdx >= page.sections.length) return;
    const copy = [...page.sections];
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    const label = getWidgetLabel(page.sections[idx]);
    commitPage(
      { ...page, sections: copy },
      { label: `Moved ${label} ${direction < 0 ? 'up' : 'down'}`, kind: 'move', sectionId },
    );
  };

  const reorderSectionByTarget = (fromId: string, targetId: string, position: 'before' | 'after') => {
    if (!page) return;
    const nextSecs = reorderSectionsRelative(page.sections, fromId, targetId, position);
    if (!nextSecs) return;
    const movedSec = page.sections.find((s) => s.id === fromId);
    const targetSec = page.sections.find((s) => s.id === targetId);
    commitPage(
      { ...page, sections: nextSecs },
      {
        label: `Moved ${getWidgetLabel(movedSec)} ${position === 'before' ? 'above' : 'below'} ${getWidgetLabel(targetSec)}`,
        kind: 'move',
        sectionId: fromId,
      },
    );
    setSelectedSecId(fromId);
    setSelectedSubPart(null);
  };

  const deleteSectionConfirmed = (sectionId: string) => {
    if (!page) return;
    if (page.sections.length <= 1) {
      setConfirmDeleteSecId(null);
      setEditorNotice('A story requires at least one section.');
      return;
    }
    const sec = page.sections.find((s) => s.id === sectionId);
    const label = getWidgetLabel(sec);
    const remaining = page.sections.filter((s) => s.id !== sectionId);
    setConfirmDeleteSecId(null);
    commitPage(
      { ...page, sections: remaining },
      { label: `Deleted ${label}`, kind: 'delete', sectionId },
    );
    if (selectedSecId === sectionId) {
      setSelectedSecId('');
      setSelectedSubPart(null);
      if (leftPanel === 'inspector') setLeftPanel('sections');
    }
    setEditorNotice(`Deleted ${label}.`);
  };

  const moveSubPartByPath = (sectionId: string, partPath: string, direction: -1 | 1) => {
    if (!page) return;
    const sec = page.sections.find((s) => s.id === sectionId);
    if (!sec) return;
    const res = moveArrayPart(sec.widget, partPath, direction);
    if (!res) return;
    commitPage(
      { ...page, sections: page.sections.map((s) => (s.id === sectionId ? { ...s, widget: res.instance } : s)) },
      { label: `Moved ${formatPartLabel(partPath)} ${direction < 0 ? 'up' : 'down'}`, kind: 'move', sectionId },
    );
    setSelectedSubPart(res.nextPartPath);
  };

  const reorderSubPartByTarget = (sectionId: string, fromPart: string, targetPart: string, position: 'before' | 'after') => {
    if (!page) return;
    const sec = page.sections.find((s) => s.id === sectionId);
    if (!sec) return;
    const res = reorderArrayPartRelative(sec.widget, fromPart, targetPart, position);
    if (!res) return;
    commitPage(
      { ...page, sections: page.sections.map((s) => (s.id === sectionId ? { ...s, widget: res.instance } : s)) },
      { label: `Reordered ${formatPartLabel(fromPart)}`, kind: 'move', sectionId },
    );
    setSelectedSubPart(res.nextPartPath);
  };

  const deleteSubPartConfirmed = (sectionId: string, partPath: string) => {
    if (!page) return;
    const sec = page.sections.find((s) => s.id === sectionId);
    const def = sec ? widgets.find((w) => w.type === sec.widget.type) : undefined;
    if (!sec || !def) return;
    const res = deleteArrayPart(sec.widget, def.schema, partPath);
    setConfirmDeletePart(null);
    if (res.error || !res.instance) {
      setEditorNotice(res.error || 'Could not remove item.');
      return;
    }
    const label = formatPartLabel(partPath);
    commitPage(
      { ...page, sections: page.sections.map((s) => (s.id === sectionId ? { ...s, widget: res.instance! } : s)) },
      { label: `Removed ${label}`, kind: 'delete', sectionId },
    );
    setSelectedSubPart(null);
    setEditorNotice(`Removed ${label}.`);
  };

  const updateSectionPartText = (sectionId: string, partPath: string, nextText: string) => {
    if (!page) return;
    const sec = page.sections.find((s) => s.id === sectionId);
    if (!sec) return;
    const nextProps = setPartValue(sec.widget.props, partPath, nextText);
    if (!nextProps) return;
    commitPage(
      {
        ...page,
        sections: page.sections.map((s) => (s.id === sectionId ? { ...s, widget: { ...s.widget, props: nextProps } } : s)),
      },
      {
        label: `Edited ${formatPartLabel(partPath)}`,
        detail: nextText.slice(0, 60),
        kind: 'edit',
        sectionId,
        controlKey: `sec:${sectionId}:part:${partPath}:text`,
      },
    );
  };

  const updatePartStyle = (sectionId: string, partPath: string, patch: Partial<PartStyle>, styleLabel: string) => {
    if (!page) return;
    const sec = page.sections.find((s) => s.id === sectionId);
    if (!sec) return;
    const cur = sec.widget.partStyles?.[partPath] ?? {};
    const merged: PartStyle = { ...cur, ...patch };
    for (const k of Object.keys(merged) as Array<keyof PartStyle>) {
      if (merged[k] === undefined) delete merged[k];
    }
    const nextPartStyles = { ...(sec.widget.partStyles ?? {}) };
    if (Object.keys(merged).length) nextPartStyles[partPath] = merged;
    else delete nextPartStyles[partPath];
    const targetName = partPath === '__root__' ? getWidgetLabel(sec) : formatPartLabel(partPath);
    const customColorMsg = patch.color !== undefined
      ? `Set ${targetName} text color to ${patch.color || 'default'}`
      : patch.backgroundColor !== undefined
        ? `Set ${targetName} background to ${patch.backgroundColor || 'transparent'}`
        : patch.borderColor !== undefined
          ? `Set ${targetName} border color to ${patch.borderColor || 'none'}`
          : null;
    commitPage(
      {
        ...page,
        sections: page.sections.map((s) =>
          s.id === sectionId
            ? { ...s, widget: { ...s.widget, partStyles: Object.keys(nextPartStyles).length ? nextPartStyles : undefined } }
            : s,
        ),
      },
      {
        label: customColorMsg || `Styled ${targetName}`,
        detail: customColorMsg ? undefined : styleLabel,
        kind: 'style',
        sectionId,
        controlKey: `sec:${sectionId}:part:${partPath}:style:${styleLabel}`,
      },
    );
  };

  const resetTargetStyles = (sectionId: string, targetKey: string) => {
    if (!page) return;
    const sec = page.sections.find((s) => s.id === sectionId);
    if (!sec || !sec.widget.partStyles?.[targetKey]) return;
    const nextPartStyles = { ...sec.widget.partStyles };
    delete nextPartStyles[targetKey];
    commitPage(
      {
        ...page,
        sections: page.sections.map((s) =>
          s.id === sectionId
            ? { ...s, widget: { ...s.widget, partStyles: Object.keys(nextPartStyles).length ? nextPartStyles : undefined } }
            : s,
        ),
      },
      {
        label: `Reset ${targetKey === '__root__' ? getWidgetLabel(sec) : formatPartLabel(targetKey)} to defaults`,
        kind: 'style',
        sectionId,
      },
    );
  };

  canvasMsgHandlerRef.current = (ev: MessageEvent) => {
    if (!ev.data || typeof ev.data !== 'object') return;
    const msg = ev.data as {
      type?: string;
      sectionId?: string;
      partPath?: string | null;
      styles?: Record<string, string>;
      text?: string;
      direction?: number;
      fromSectionId?: string;
      targetSectionId?: string;
      fromPart?: string;
      targetPart?: string;
      position?: 'before' | 'after';
    };
    if (msg.type === 'sc:computed-styles' && msg.styles && typeof msg.styles === 'object') {
      if (msg.sectionId === selectedSecId) {
        setComputedStyles(msg.styles);
      }
    } else if (msg.type === 'sc:select-section' && typeof msg.sectionId === 'string') {
      setSelectedSecId(msg.sectionId);
      setSelectedSubPart(typeof msg.partPath === 'string' && msg.partPath ? msg.partPath : null);
      setConfirmDeleteSecId(null);
      setConfirmDeletePart(null);
      setInspectorMode('widget');
      if (leftPanel !== 'chat') setLeftPanel('inspector');
    } else if (msg.type === 'sc:select-parent-widget') {
      setSelectedSubPart(null);
      setConfirmDeletePart(null);
      if (leftPanel !== 'chat') setLeftPanel('inspector');
    } else if (msg.type === 'sc:clear-selection') {
      clearSelection(leftPanel === 'inspector' ? 'sections' : undefined);
    } else if (msg.type === 'sc:move-section' && typeof msg.sectionId === 'string') {
      moveSectionById(msg.sectionId, msg.direction === -1 ? -1 : 1);
    } else if (msg.type === 'sc:move-part' && typeof msg.sectionId === 'string' && typeof msg.partPath === 'string') {
      moveSubPartByPath(msg.sectionId, msg.partPath, msg.direction === -1 ? -1 : 1);
    } else if (
      msg.type === 'sc:reorder-part' &&
      typeof msg.sectionId === 'string' &&
      typeof msg.fromPart === 'string' &&
      typeof msg.targetPart === 'string' &&
      (msg.position === 'before' || msg.position === 'after')
    ) {
      reorderSubPartByTarget(msg.sectionId, msg.fromPart, msg.targetPart, msg.position);
    } else if (
      msg.type === 'sc:edit-part-text' &&
      typeof msg.sectionId === 'string' &&
      typeof msg.partPath === 'string' &&
      typeof msg.text === 'string'
    ) {
      updateSectionPartText(msg.sectionId, msg.partPath, msg.text);
    } else if (msg.type === 'sc:request-delete-section' && typeof msg.sectionId === 'string') {
      setSelectedSecId(msg.sectionId);
      setConfirmDeleteSecId(msg.sectionId);
    } else if (msg.type === 'sc:request-delete-part' && typeof msg.sectionId === 'string' && typeof msg.partPath === 'string') {
      setSelectedSecId(msg.sectionId);
      setConfirmDeletePart({ sectionId: msg.sectionId, partPath: msg.partPath });
    } else if (
      msg.type === 'sc:reorder-section' &&
      typeof msg.fromSectionId === 'string' &&
      typeof msg.targetSectionId === 'string' &&
      (msg.position === 'before' || msg.position === 'after')
    ) {
      reorderSectionByTarget(msg.fromSectionId, msg.targetSectionId, msg.position);
    }
  };

  // ── 2-PANE EDITOR (matched 100% to app.scrollytelling.ai/edit/...) ──────────
  const selectedIdx = selectedSecId ? page.sections.findIndex((s) => s.id === selectedSecId) : -1;
  const selectedSec = selectedIdx >= 0 ? page.sections[selectedIdx] : undefined;
  const selectedDef = selectedSec ? widgets.find((w) => w.type === selectedSec.widget.type) : undefined;
  const contrast = checkTokenContrast(page.design);
  const allMedia = [
    ...workspaceMedia.map((m) => ({
      id: m.id,
      label: m.title,
      category: 'workspace' as const,
      source: m.source,
      url: m.url,
      preview: m.url,
    })),
    ...BUILTIN_MEDIA.map((b, idx) => ({
      id: `builtin-${idx}`,
      label: b.label,
      category: b.category,
      source: 'library' as const,
      url: b.url,
      preview: b.preview,
    })),
  ];

  const handleUploadedAsset = (
    item: WorkspaceMediaItem,
    fileName: string,
    applyFn: (url: string, label: string, detail?: string, kind?: ChangeMeta['kind']) => void,
  ) => {
    setWorkspaceMedia((prev) => [item, ...prev.filter((x) => x.id !== item.id)]);
    applyFn(item.url, 'Uploaded image', fileName, 'edit');
  };

  const handleGeneratedAsset = (
    item: WorkspaceMediaItem,
    nextBalance: number,
    promptUsed: string,
    modelName: string,
    applyFn: (url: string, label: string, detail?: string, kind?: ChangeMeta['kind']) => void,
  ) => {
    setWorkspaceMedia((prev) => [item, ...prev.filter((x) => x.id !== item.id)]);
    onBalanceChange(nextBalance);
    applyFn(item.url, `Generated image with AI (${modelName})`, promptUsed.slice(0, 70), 'ai');
  };

  const renderImageChooser = (
    currentUrl: string,
    targetLabel: string,
    applyUrlFn: (url: string, metaLabel: string, detail?: string, kind?: ChangeMeta['kind']) => void,
    libraryActionLabel = 'Applied image from Media library',
    libraryKind: ChangeMeta['kind'] = 'edit',
  ) => {
    if (!story || !page) return null;
    return (
      <ImageChooserPanel
        currentUrl={currentUrl}
        balance={balance}
        storyId={story.id}
        accentColor={page.design.accentColor}
        bgColor={page.design.backgroundColor}
        onSetUrl={applyUrlFn}
        onUploadedItem={(item, fileName) => handleUploadedAsset(item, fileName, applyUrlFn)}
        onGeneratedItem={(item, nextBalance, promptUsed, modelName) =>
          handleGeneratedAsset(item, nextBalance, promptUsed, modelName, applyUrlFn)
        }
        onOpenLibrary={() => {
          setMediaLibraryTarget({
            label: targetLabel,
            returnPanel: 'inspector',
            apply: (url: string, metaLabel: string) => applyUrlFn(url, libraryActionLabel, metaLabel, libraryKind),
          });
          setLeftPanel('media');
        }}
        onError={(msg) => setErrorMsg(msg)}
      />
    );
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  };

  const renderSelectedToolbar = () => {
    if (!selectedSec || !selectedDef) return null;
    const parsedPart = selectedSubPart ? parsePartPath(selectedSubPart) : null;
    const parentItemPath = getParentPartPath(selectedSubPart);
    const partIsItem = parsedPart?.kind === 'item';
    const itemArrayLength =
      partIsItem && parsedPart
        ? (Array.isArray(selectedSec.widget.props[parsedPart.arrayKey])
            ? (selectedSec.widget.props[parsedPart.arrayKey] as unknown[]).length
            : 0)
        : 0;

    return (
      <div style={{ background: 'var(--surface)', border: '1px solid #3b82f688', borderRadius: 10, padding: '0.5rem 0.65rem', display: 'grid', gap: '0.45rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.28rem', fontSize: '0.75rem', flexWrap: 'wrap' }}>
            <button
              className="btn btn-sm"
              style={{ padding: '0.12rem 0.4rem', fontSize: '0.68rem' }}
              title="Select parent SECTION"
              onClick={() => {
                setSelectedSubPart(null);
                setInspectorMode('section');
                iframeRef.current?.contentWindow?.postMessage({ type: 'sc:clear-subpart', partPath: '' }, '*');
              }}
            >
              SECTION
            </button>
            <span className="muted">&#8250;</span>
            <button
              className="btn btn-sm"
              style={{
                padding: '0.12rem 0.45rem',
                fontSize: '0.7rem',
                background: !selectedSubPart ? 'var(--grad-cta)' : 'rgba(14, 165, 233, 0.1)',
                color: !selectedSubPart ? '#ffffff' : '#0369a1',
                borderColor: !selectedSubPart ? 'transparent' : 'rgba(14, 165, 233, 0.35)',
              }}
              title="Select whole widget"
              onClick={() => {
                setSelectedSubPart(null);
                setInspectorMode('widget');
                iframeRef.current?.contentWindow?.postMessage({ type: 'sc:clear-subpart', partPath: '' }, '*');
              }}
            >
              {getWidgetLabel(selectedSec)}
            </button>
            {selectedSubPart && parentItemPath && (
              <>
                <span className="muted">&#8250;</span>
                <button
                  className="btn btn-sm"
                  style={{ padding: '0.12rem 0.42rem', fontSize: '0.68rem', color: '#0369a1' }}
                  onClick={() => {
                    setSelectedSubPart(parentItemPath);
                    iframeRef.current?.contentWindow?.postMessage({ type: 'sc:clear-subpart', partPath: parentItemPath }, '*');
                  }}
                >
                  {formatPartLabel(parentItemPath)}
                </button>
              </>
            )}
            {selectedSubPart && (
              <>
                <span className="muted">&#8250;</span>
                <span className="pill" style={{ fontSize: '0.68rem', borderColor: '#0ea5e9', color: '#0369a1' }}>
                  {formatPartLabel(selectedSubPart)}
                </span>
              </>
            )}
          </div>
          <button
            className="btn btn-sm"
            style={{ padding: '0.12rem 0.42rem', fontSize: '0.7rem' }}
            title={`How to use ${getWidgetLabel(selectedSec)}`}
            onClick={() => window.open(selectedSec.widget.type === 'custom' && selectedSec.widget.props.displayMode === 'image' ? '/help/working-with-media/three-ways-to-set-image' : `/help/elements/${selectedSec.widget.type}`, '_blank')}
          >
            ?
          </button>
        </div>

        {/* Part of ... strip with Select widget button */}
        {selectedSubPart && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.12), rgba(196, 181, 253, 0.16))', border: '1px solid rgba(14, 165, 233, 0.3)', borderRadius: 8, padding: '0.3rem 0.5rem', fontSize: '0.72rem' }}>
            <span style={{ color: '#0369a1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              Part of <strong>{selectedDef.name}</strong>
            </span>
            <button
              className="btn btn-sm btn-primary"
              style={{ padding: '0.12rem 0.5rem', fontSize: '0.69rem' }}
              onClick={() => {
                setSelectedSubPart(null);
                setInspectorMode('widget');
                iframeRef.current?.contentWindow?.postMessage({ type: 'sc:clear-subpart', partPath: '' }, '*');
              }}
            >
              Select widget
            </button>
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.25rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            className="btn btn-sm"
            disabled={partIsItem && parsedPart ? parsedPart.index <= 0 : selectedIdx <= 0}
            title={partIsItem ? 'Move item up' : 'Move element up'}
            onClick={() => {
              if (partIsItem && selectedSubPart) moveSubPartByPath(selectedSec.id, selectedSubPart, -1);
              else moveSectionById(selectedSec.id, -1);
            }}
          >
            &#8593;
          </button>
          <button
            className="btn btn-sm"
            disabled={partIsItem && parsedPart ? parsedPart.index >= itemArrayLength - 1 : selectedIdx >= page.sections.length - 1}
            title={partIsItem ? 'Move item down' : 'Move element down'}
            onClick={() => {
              if (partIsItem && selectedSubPart) moveSubPartByPath(selectedSec.id, selectedSubPart, 1);
              else moveSectionById(selectedSec.id, 1);
            }}
          >
            &#8595;
          </button>
          <button
            className="btn btn-sm btn-danger"
            disabled={partIsItem ? itemArrayLength <= 1 : page.sections.length <= 1}
            title={partIsItem ? 'Delete item' : 'Delete element'}
            onClick={() => {
              if (partIsItem && selectedSubPart) setConfirmDeletePart({ sectionId: selectedSec.id, partPath: selectedSubPart });
              else setConfirmDeleteSecId(selectedSec.id);
            }}
          >
            Delete
          </button>
          <button
            className="btn btn-sm"
            style={{ marginLeft: 'auto' }}
            title="Clear selection (Esc)"
            onClick={() => clearSelection()}
          >
            Clear
          </button>
        </div>
      </div>
    );
  };

  const renderHistoryRow = (entry: HistoryEntry, isLatest: boolean) => (
    <div
      key={entry.id}
      style={{
        position: 'relative',
        background: isLatest ? 'rgba(59, 130, 246, 0.08)' : 'var(--surface)',
        border: `1px solid ${isLatest ? 'rgba(59, 130, 246, 0.45)' : 'var(--border)'}`,
        borderRadius: 9,
        padding: '0.5rem 0.65rem',
        display: 'grid',
        gap: '0.2rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', minWidth: 0 }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {entry.label}
          </span>
          {entry.tweakCount > 1 && (
            <span className="pill" style={{ fontSize: '0.65rem', padding: '0.05rem 0.35rem' }} title="Collapsed repeated tweaks into one undo step">
              &times;{entry.tweakCount}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
          <span className="muted" style={{ fontSize: '0.68rem' }}>{entry.timeLabel}</span>
          {isLatest && (
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Latest change actions"
              title="Latest change menu"
              style={{ padding: '0.08rem 0.4rem', fontSize: '0.78rem' }}
              onClick={(e) => {
                e.stopPropagation();
                setOpenHistoryMenuId(openHistoryMenuId === entry.id ? null : entry.id);
              }}
            >
              &#8942;
            </button>
          )}
        </div>
      </div>
      {entry.detail && <div className="muted" style={{ fontSize: '0.7rem' }}>{entry.detail}</div>}
      {isLatest && openHistoryMenuId === entry.id && (
        <div
          className="card"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            right: 4,
            zIndex: 40,
            padding: '0.35rem',
            width: 160,
            display: 'grid',
            gap: '0.2rem',
          }}
        >
          <button
            type="button"
            className="nav-btn"
            style={{ fontSize: '0.78rem', padding: '0.35rem 0.5rem' }}
            onClick={() => undo()}
          >
            Undo this change
          </button>
          {entry.sectionId && page.sections.some((s) => s.id === entry.sectionId) && (
            <button
              type="button"
              className="nav-btn"
              style={{ fontSize: '0.78rem', padding: '0.35rem 0.5rem' }}
              onClick={() => {
                setSelectedSecId(entry.sectionId!);
                setOpenHistoryMenuId(null);
                setLeftPanel('inspector');
              }}
            >
              Select element
            </button>
          )}
        </div>
      )}
    </div>
  );

  const renderAiComposer = () => {
    const heroSec = page.sections[0];
    const heroDef = heroSec ? widgets.find((w) => w.type === heroSec.widget.type) : undefined;
    const activeSec = selectedSec ?? heroSec;
    const activeDef = selectedDef ?? heroDef;

    if (!selectedSec || !selectedDef) {
      return (
        <div style={{ display: 'grid', gap: '0.55rem' }}>
          <div style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)', display: 'grid', gap: '0.45rem' }}>
            <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>
              Story-wide controls (nothing selected):
            </div>
            <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
              <button className="btn btn-sm" onClick={() => setLeftPanel('styles')}>Styles</button>
              <button className="btn btn-sm" onClick={() => setLeftPanel('header')}>Header</button>
              <button className="btn btn-sm" onClick={() => setLeftPanel('footer')}>Footer</button>
              <button className="btn btn-sm" onClick={() => setLeftPanel('settings')}>Settings</button>
            </div>
          </div>
          {activeSec && activeDef && (
            <div style={{ background: 'var(--surface)', padding: '0.7rem', borderRadius: 10, border: '1px solid var(--border)', display: 'grid', gap: '0.45rem' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>
                Ask AI across story ({CREDIT_COSTS.aiRewrite} cr)
              </div>
              <div style={{ display: 'flex', gap: '0.35rem' }}>
                <input
                  className="input"
                  placeholder="Ask anything... e.g. make this headline navy"
                  value={aiPromptText}
                  onChange={(e) => setAiPromptText(e.target.value)}
                />
                <button
                  className="btn btn-sm btn-primary"
                  disabled={balance < CREDIT_COSTS.aiRewrite || !aiPromptText.trim()}
                  onClick={async () => {
                    const promptUsed = aiPromptText;
                    const res = await api.aiAction(story.id, activeSec.id, 'custom_prompt', { prompt: promptUsed });
                    onBalanceChange(res.balance);
                    setStory(res.story);
                    const targetLabel = res.modifiedPartPath ? formatPartLabel(res.modifiedPartPath) : activeDef.name;
                    commitPage(res.story.page, {
                      label: `AI updated ${targetLabel}`,
                      detail: promptUsed.slice(0, 70),
                      kind: 'ai',
                      sectionId: activeSec.id,
                    });
                    if (res.modifiedPartPath) {
                      setSelectedSecId(activeSec.id);
                      setSelectedSubPart(res.modifiedPartPath);
                    }
                    setAiPromptText('');
                  }}
                >
                  Send
                </button>
              </div>
            </div>
          )}
        </div>
      );
    }

    const targetName = inspectorMode === 'section'
      ? 'Section'
      : selectedSubPart
        ? formatPartLabel(selectedSubPart)
        : selectedDef.name;

    const runAiPrompt = async (promptText: string) => {
      const scopedPart = inspectorMode === 'widget' && selectedSubPart ? selectedSubPart : undefined;
      const res = await api.aiAction(story.id, selectedSec.id, 'custom_prompt', {
        prompt: promptText,
        ...(scopedPart ? { partPath: scopedPart } : {}),
      });
      onBalanceChange(res.balance);
      setStory(res.story);
      if (res.generatedItem) {
        const gen = res.generatedItem;
        setWorkspaceMedia((prev) => [gen, ...prev.filter((x) => x.id !== gen.id)]);
      }
      const changedLabel = res.modifiedPartPath ? formatPartLabel(res.modifiedPartPath) : targetName;
      commitPage(res.story.page, {
        label: res.generatedItem ? `Generated ${changedLabel} with AI` : `AI updated ${changedLabel}`,
        detail: promptText.slice(0, 70),
        kind: 'ai',
        sectionId: selectedSec.id,
      });
      if (res.modifiedPartPath && !selectedSubPart) {
        setSelectedSubPart(res.modifiedPartPath);
      }
      setAiPromptText('');
    };

    const isImgTarget = isImagePartPath(selectedSubPart) || (selectedSec.widget.type === 'custom' && selectedSec.widget.props.displayMode === 'image');

    return (
      <div style={{ background: 'var(--surface)', padding: '0.75rem', borderRadius: 10, border: '1px solid var(--border)', display: 'grid', gap: '0.5rem' }}>
        <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
          Tell AI how to change this {targetName} ({CREDIT_COSTS.aiRewrite} cr)
        </div>
        <div style={{ display: 'flex', gap: '0.35rem' }}>
          <input
            className="input"
            placeholder={isImgTarget ? 'e.g. barista pouring latte art, warm morning light...' : 'Make this headline navy or #1C69D4...'}
            value={aiPromptText}
            onChange={(e) => setAiPromptText(e.target.value)}
          />
          <button
            className="btn btn-sm btn-primary"
            disabled={balance < CREDIT_COSTS.aiRewrite || !aiPromptText.trim()}
            onClick={() => runAiPrompt(aiPromptText)}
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
                const scopedPart = inspectorMode === 'widget' && selectedSubPart ? selectedSubPart : undefined;
                const res = await api.aiAction(story.id, selectedSec.id, act, scopedPart ? { partPath: scopedPart } : undefined);
                onBalanceChange(res.balance);
                setStory(res.story);
                commitPage(res.story.page, {
                  label: `AI ${act}: ${targetName}`,
                  kind: 'ai',
                  sectionId: selectedSec.id,
                });
              }}
            >
              {act}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-sm"
            disabled={balance < CREDIT_COSTS.aiRewrite}
            title="Ask AI to set headline navy"
            onClick={() => runAiPrompt('make this headline navy')}
          >
            Navy
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={balance < CREDIT_COSTS.aiRewrite}
            title="Ask AI to apply brand blue #1C69D4"
            onClick={() => runAiPrompt('use our brand blue #1C69D4')}
          >
            #1C69D4
          </button>
        </div>
      </div>
    );
  };

  const renderUniversalStyleSections = (targetKey: string, opts: { compactRoot?: boolean } = {}) => {
    if (!selectedSec || !selectedDef) return null;
    const st: PartStyle = selectedSec.widget.partStyles?.[targetKey] ?? {};
    const cs = computedStyles ?? {};
    const curFont = st.fontFamily || SUPPORTED_FONTS.find((f) => (cs.fontFamily || '').toLowerCase().includes(f.toLowerCase())) || 'inherit';
    const curBorderColor = st.borderColor || (cs.borderColor && cs.borderColor.startsWith('#') ? cs.borderColor : '#3b82f6');
    const curWeight = st.fontWeight || (['400', '500', '600', '700', '800'].includes(cs.fontWeight || '') ? (cs.fontWeight as PartStyle['fontWeight']) : '600');
    const curAlign = st.textAlign || (['left', 'center', 'right', 'justify'].includes(cs.textAlign || '') ? (cs.textAlign as PartStyle['textAlign']) : 'left');
    const curTransform = st.textTransform || (['none', 'capitalize', 'uppercase', 'lowercase'].includes(cs.textTransform || '') ? (cs.textTransform as PartStyle['textTransform']) : 'none');
    const curDecoration = st.textDecoration || (['none', 'underline', 'line-through', 'overline'].includes(cs.textDecoration || '') ? (cs.textDecoration as PartStyle['textDecoration']) : 'none');
    const curItalic = (st.fontStyle ?? cs.fontStyle) === 'italic';

    const setStyle = (patch: Partial<PartStyle>, label: string) => updatePartStyle(selectedSec.id, targetKey, patch, label);

    return (
      <div style={{ display: 'grid', gap: '0.6rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem' }}>
          <span className="pill" style={{ background: 'rgba(16, 185, 129, 0.12)', borderColor: 'rgba(5, 150, 105, 0.32)', color: '#047857' }}>Free · 0 credits</span>
          {computedStyles && (
            <span className="muted" style={{ fontSize: '0.68rem' }} title="Live computed values from rendered canvas">
              Live rendered values
            </span>
          )}
        </div>

        {/* TYPOGRAPHY */}
        <details open={!opts.compactRoot} style={{ background: 'var(--surface)', padding: '0.6rem 0.7rem', borderRadius: 10, border: '1px solid var(--border)' }}>
          <summary style={{ cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>TYPOGRAPHY</span>
            <a href="/help/customizing/text-styling" target="_blank" rel="noreferrer" className="muted" style={{ fontSize: '0.7rem' }} onClick={(e) => e.stopPropagation()} title="Text styling guide">?</a>
          </summary>
          <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.55rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px', gap: '0.4rem' }}>
              <div>
                <label className="label">Font</label>
                <select className="select" value={curFont} onChange={(e) => setStyle({ fontFamily: e.target.value }, 'fontFamily')}>
                  <option value="inherit">Inherit ({page.design.headingFont})</option>
                  {SUPPORTED_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Size</label>
                <CssFieldInput
                  value={st.fontSize !== undefined ? String(st.fontSize) : ''}
                  placeholder={cs.fontSize || '20px'}
                  title="Font size (e.g. 5rem, 32px)"
                  validate={(v) => SAFE_POS_CSS_RE.test(v)}
                  onCommit={(v) => setStyle({ fontSize: v }, 'fontSize')}
                />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.35rem' }}>
              <div>
                <label className="label">Weight</label>
                <select className="select" value={curWeight} onChange={(e) => setStyle({ fontWeight: e.target.value as PartStyle['fontWeight'] }, 'fontWeight')}>
                  <option value="400">Regular</option>
                  <option value="500">Medium</option>
                  <option value="600">Semibold</option>
                  <option value="700">Bold</option>
                  <option value="800">Extra</option>
                </select>
              </div>
              <div>
                <label className="label">Line height</label>
                <CssFieldInput
                  value={st.lineHeight || ''}
                  placeholder={cs.lineHeight || '1.3'}
                  title="Line height (e.g. 1.05 or 32px)"
                  validate={(v) => SAFE_POS_CSS_RE.test(v)}
                  onCommit={(v) => setStyle({ lineHeight: v }, 'lineHeight')}
                />
              </div>
              <div>
                <label className="label">Spacing</label>
                <CssFieldInput
                  value={st.letterSpacing || ''}
                  placeholder={cs.letterSpacing || '0em'}
                  title="Letter spacing (e.g. 0.02em)"
                  validate={(v) => SAFE_SIGNED_CSS_RE.test(v)}
                  onCommit={(v) => setStyle({ letterSpacing: v }, 'letterSpacing')}
                />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
              <span className="label" style={{ margin: 0 }}>Style</span>
              <div style={{ display: 'inline-flex', background: 'var(--bg)', padding: 2, borderRadius: 7, border: '1px solid var(--border)' }}>
                <button type="button" className={`btn btn-sm ${!curItalic ? 'btn-primary' : ''}`} style={{ border: 0, padding: '0.18rem 0.5rem', fontSize: '0.7rem' }} onClick={() => setStyle({ fontStyle: 'normal' }, 'fontStyle')}>Normal</button>
                <button type="button" className={`btn btn-sm ${curItalic ? 'btn-primary' : ''}`} style={{ border: 0, padding: '0.18rem 0.5rem', fontSize: '0.7rem', fontStyle: 'italic' }} onClick={() => setStyle({ fontStyle: 'italic' }, 'fontStyle')}>Italic</button>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.25rem' }}>
              {([
                ['left', 'Left'],
                ['center', 'Center'],
                ['right', 'Right'],
                ['justify', 'Justify'],
              ] as const).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  className={`btn btn-sm ${curAlign === val ? 'btn-primary' : ''}`}
                  style={{ fontSize: '0.68rem', padding: '0.22rem 0.2rem' }}
                  onClick={() => setStyle({ textAlign: val }, 'textAlign')}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.25rem' }}>
              {([
                ['none', '—', 'Default case'],
                ['capitalize', 'Aa', 'Title Case'],
                ['uppercase', 'AA', 'UPPERCASE'],
                ['lowercase', 'aa', 'lowercase'],
              ] as const).map(([val, lbl, tip]) => (
                <button
                  key={val}
                  type="button"
                  title={tip}
                  className={`btn btn-sm ${curTransform === val ? 'btn-primary' : ''}`}
                  style={{ fontSize: '0.7rem', padding: '0.22rem 0.2rem' }}
                  onClick={() => setStyle({ textTransform: val }, 'textTransform')}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.25rem' }}>
              {([
                ['none', '—', 'None'],
                ['underline', 'U', 'Underline'],
                ['line-through', 'S', 'Strikethrough'],
                ['overline', 'Ō', 'Overline'],
              ] as const).map(([val, lbl, tip]) => (
                <button
                  key={val}
                  type="button"
                  title={tip}
                  className={`btn btn-sm ${curDecoration === val ? 'btn-primary' : ''}`}
                  style={{ fontSize: '0.7rem', padding: '0.22rem 0.2rem', textDecoration: val === 'none' ? undefined : val }}
                  onClick={() => setStyle({ textDecoration: val }, 'textDecoration')}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </details>

        {/* COLORS */}
        <details open={!opts.compactRoot} style={{ background: 'var(--surface)', padding: '0.6rem 0.7rem', borderRadius: 10, border: '1px solid var(--border)' }}>
          <summary style={{ cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>COLORS</span>
            <a href="/help/customizing/colors-borders-radius" target="_blank" rel="noreferrer" className="muted" style={{ fontSize: '0.7rem' }} onClick={(e) => e.stopPropagation()} title="Colors guide">?</a>
          </summary>
          <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.5rem' }}>
            {(() => {
              const paletteSwatches = Array.from(new Set([
                page.design.accentColor,
                page.design.textColor,
                page.design.backgroundColor,
                ...EDITOR_COLOR_PALETTE,
              ])).slice(0, 12);
              return (
                <>
                  <ColorControlRow
                    label="Text"
                    explicitVal={st.color}
                    renderedVal={cs.color}
                    fallbackHex={page.design.textColor}
                    paletteColors={paletteSwatches}
                    isOpen={openColorKey === 'text'}
                    onToggleOpen={() => setOpenColorKey(openColorKey === 'text' ? null : 'text')}
                    onChange={(v) => setStyle({ color: v }, 'color')}
                    onClear={() => setStyle({ color: undefined }, 'color')}
                  />
                  <ColorControlRow
                    label="Background"
                    explicitVal={st.backgroundColor}
                    renderedVal={cs.backgroundColor}
                    fallbackHex={page.design.backgroundColor}
                    paletteColors={paletteSwatches}
                    isOpen={openColorKey === 'background'}
                    onToggleOpen={() => setOpenColorKey(openColorKey === 'background' ? null : 'background')}
                    onChange={(v) => setStyle({ backgroundColor: v }, 'backgroundColor')}
                    onClear={() => setStyle({ backgroundColor: undefined }, 'backgroundColor')}
                  />
                </>
              );
            })()}
          </div>
        </details>

        {/* SPACING: Padding vs Margin per side (T, R, B, L) */}
        <details open={!opts.compactRoot} style={{ background: 'var(--surface)', padding: '0.6rem 0.7rem', borderRadius: 10, border: '1px solid var(--border)' }}>
          <summary style={{ cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>SPACING</span>
            <a href="/help/customizing/spacing-padding-margin" target="_blank" rel="noreferrer" className="muted" style={{ fontSize: '0.7rem' }} onClick={(e) => e.stopPropagation()} title="Spacing guide">?</a>
          </summary>
          <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.5rem' }}>
            <div>
              <label className="label" style={{ marginBottom: '0.25rem' }}>Padding (inside)</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.3rem' }}>
                {([
                  ['paddingTop', 'T', 'Padding T'],
                  ['paddingRight', 'R', 'Padding R'],
                  ['paddingBottom', 'B', 'Padding B'],
                  ['paddingLeft', 'L', 'Padding L'],
                ] as const).map(([key, letter, tip]) => (
                  <CssFieldInput
                    key={key}
                    value={st[key] || ''}
                    placeholder={cs[key] || letter}
                    title={tip}
                    validate={(v) => SAFE_POS_CSS_RE.test(v)}
                    onCommit={(v) => setStyle({ [key]: v }, key)}
                  />
                ))}
              </div>
            </div>
            <div>
              <label className="label" style={{ marginBottom: '0.25rem' }}>Margin (outside)</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.3rem' }}>
                {([
                  ['marginTop', 'T', 'Margin T'],
                  ['marginRight', 'R', 'Margin R'],
                  ['marginBottom', 'B', 'Margin B'],
                  ['marginLeft', 'L', 'Margin L'],
                ] as const).map(([key, letter, tip]) => (
                  <CssFieldInput
                    key={key}
                    value={st[key] || ''}
                    placeholder={cs[key] || letter}
                    title={tip}
                    validate={(v) => SAFE_SIGNED_CSS_RE.test(v)}
                    onCommit={(v) => setStyle({ [key]: v }, key)}
                  />
                ))}
              </div>
            </div>
          </div>
        </details>

        {/* SIZE */}
        <details style={{ background: 'var(--surface)', padding: '0.6rem 0.7rem', borderRadius: 10, border: '1px solid var(--border)' }}>
          <summary style={{ cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600 }}>SIZE</summary>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.35rem', marginTop: '0.5rem' }}>
            <div>
              <label className="label">Width</label>
              <CssFieldInput
                value={st.width || ''}
                placeholder={cs.width || 'auto'}
                title="Width (e.g. auto, 100%, 320px)"
                validate={(v) => SAFE_POS_CSS_RE.test(v)}
                onCommit={(v) => setStyle({ width: v }, 'width')}
              />
            </div>
            <div>
              <label className="label">Max-w</label>
              <CssFieldInput
                value={st.maxWidth || ''}
                placeholder={cs.maxWidth || 'none'}
                title="Max-width (e.g. 32rem, 680px)"
                validate={(v) => SAFE_POS_CSS_RE.test(v)}
                onCommit={(v) => setStyle({ maxWidth: v }, 'maxWidth')}
              />
            </div>
            <div>
              <label className="label">Height</label>
              <CssFieldInput
                value={st.height || ''}
                placeholder={cs.height || 'auto'}
                title="Height (e.g. auto, 240px)"
                validate={(v) => SAFE_POS_CSS_RE.test(v)}
                onCommit={(v) => setStyle({ height: v }, 'height')}
              />
            </div>
          </div>
        </details>

        {/* BORDER & RADIUS */}
        <details style={{ background: 'var(--surface)', padding: '0.6rem 0.7rem', borderRadius: 10, border: '1px solid var(--border)' }}>
          <summary style={{ cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>BORDER</span>
            <a href="/help/customizing/colors-borders-radius" target="_blank" rel="noreferrer" className="muted" style={{ fontSize: '0.7rem' }} onClick={(e) => e.stopPropagation()} title="Border & radius guide">?</a>
          </summary>
          <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.5rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem' }}>
              <div>
                <label className="label">Width</label>
                <CssFieldInput
                  value={st.borderWidth !== undefined ? String(st.borderWidth) : ''}
                  placeholder={cs.borderWidth || '0px'}
                  title="Border width (e.g. 0, 5px)"
                  validate={(v) => SAFE_POS_CSS_RE.test(v)}
                  onCommit={(v) => setStyle({ borderWidth: v, ...(v && !st.borderColor ? { borderColor: curBorderColor } : {}) }, 'borderWidth')}
                />
              </div>
              <div>
                <label className="label">Radius</label>
                <CssFieldInput
                  value={st.borderRadius !== undefined ? String(st.borderRadius) : ''}
                  placeholder={cs.borderRadius || '0px'}
                  title="Border radius (e.g. 0, 30)"
                  validate={(v) => SAFE_POS_CSS_RE.test(v)}
                  onCommit={(v) => setStyle({ borderRadius: v }, 'borderRadius')}
                />
              </div>
            </div>
            <ColorControlRow
              label="Color"
              explicitVal={st.borderColor}
              renderedVal={cs.borderColor}
              fallbackHex="#3b82f6"
              paletteColors={Array.from(new Set([page.design.accentColor, page.design.textColor, page.design.backgroundColor, ...EDITOR_COLOR_PALETTE])).slice(0, 12)}
              isOpen={openColorKey === 'border'}
              onToggleOpen={() => setOpenColorKey(openColorKey === 'border' ? null : 'border')}
              onChange={(v) => setStyle({ borderColor: v, ...(v && st.borderWidth === undefined ? { borderWidth: '1px' } : {}) }, 'borderColor')}
              onClear={() => setStyle({ borderWidth: undefined, borderRadius: undefined, borderColor: undefined }, 'clearBorder')}
            />
          </div>
        </details>

        <button
          type="button"
          className="btn btn-sm"
          disabled={!selectedSec.widget.partStyles?.[targetKey]}
          onClick={() => resetTargetStyles(selectedSec.id, targetKey)}
        >
          Reset to defaults
        </button>
      </div>
    );
  };

  const renderPartCustomizePanel = (partPathOverride?: string) => {
    const activePartPath = partPathOverride || selectedSubPart;
    if (!selectedSec || !selectedDef || !activePartPath) return null;
    const partValue = getPartValue(selectedSec.widget.props, activePartPath);
    const curStyle = selectedSec.widget.partStyles?.[activePartPath] ?? {};
    const parsed = parsePartPath(activePartPath);
    const isImageKey = isImagePartPath(activePartPath);
    const objItem = partValue && typeof partValue === 'object' && !Array.isArray(partValue) ? (partValue as Record<string, unknown>) : null;

    const applyListWrap = (prefixMode: 'bullet' | 'number') => {
      if (typeof partValue !== 'string') return;
      const el = contentInputRef.current;
      const start = el?.selectionStart ?? 0;
      const end = el?.selectionEnd ?? partValue.length;
      const before = partValue.slice(0, start);
      const selected = partValue.slice(start, end) || partValue;
      const after = partValue.slice(end);
      const formatted = selected
        .split(/\r?\n/)
        .map((line, i) => (prefixMode === 'bullet' ? `• ${line.replace(/^•\s*/, '')}` : `${i + 1}. ${line.replace(/^\d+\.\s*/, '')}`))
        .join('\n');
      const nextVal = el && start < end ? `${before}${formatted}${after}` : formatted;
      updateSectionPartText(selectedSec.id, activePartPath, nextVal);
    };

    return (
      <div style={{ display: 'grid', gap: '0.65rem' }}>
        {typeof partValue === 'string' && !isImageKey && (
          <details open style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
            <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>CONTENT</summary>
            <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.5rem' }}>
              <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${curStyle.fontWeight === '700' || curStyle.fontWeight === '800' ? 'btn-primary' : ''}`}
                  style={{ padding: '0.15rem 0.42rem', fontSize: '0.7rem', fontWeight: 800 }}
                  title="Toggle Bold"
                  onClick={() => updatePartStyle(selectedSec.id, activePartPath, { fontWeight: curStyle.fontWeight === '700' || curStyle.fontWeight === '800' ? '400' : '700' }, 'fontWeight')}
                >B</button>
                <button
                  type="button"
                  className={`btn btn-sm ${curStyle.fontStyle === 'italic' ? 'btn-primary' : ''}`}
                  style={{ padding: '0.15rem 0.45rem', fontSize: '0.7rem', fontStyle: 'italic' }}
                  title="Toggle Italic"
                  onClick={() => updatePartStyle(selectedSec.id, activePartPath, { fontStyle: curStyle.fontStyle === 'italic' ? 'normal' : 'italic' }, 'fontStyle')}
                >I</button>
                <button
                  type="button"
                  className={`btn btn-sm ${curStyle.textDecoration === 'underline' ? 'btn-primary' : ''}`}
                  style={{ padding: '0.15rem 0.42rem', fontSize: '0.7rem', textDecoration: 'underline' }}
                  title="Toggle Underline"
                  onClick={() => updatePartStyle(selectedSec.id, activePartPath, { textDecoration: curStyle.textDecoration === 'underline' ? 'none' : 'underline' }, 'textDecoration')}
                >U</button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '0.15rem 0.42rem', fontSize: '0.7rem' }}
                  title="Bulleted list"
                  onClick={() => applyListWrap('bullet')}
                >&bull; List</button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '0.15rem 0.42rem', fontSize: '0.7rem' }}
                  title="Numbered list"
                  onClick={() => applyListWrap('number')}
                >1. List</button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ marginLeft: 'auto', padding: '0.15rem 0.45rem', fontSize: '0.68rem', color: 'var(--warn)' }}
                  disabled={balance < CREDIT_COSTS.aiRewrite}
                  title={`Rewrite this part with AI (${CREDIT_COSTS.aiRewrite} cr)`}
                  onClick={async () => {
                    const res = await api.aiAction(story.id, selectedSec.id, 'rewrite', { partPath: activePartPath });
                    onBalanceChange(res.balance);
                    setStory(res.story);
                    commitPage(res.story.page, {
                      label: `AI rewrite: ${formatPartLabel(activePartPath)}`,
                      kind: 'ai',
                      sectionId: selectedSec.id,
                    });
                  }}
                >
                  &#10024; Rewrite ({CREDIT_COSTS.aiRewrite} cr)
                </button>
              </div>
              <textarea
                ref={contentInputRef}
                className="textarea"
                rows={partValue.length > 75 ? 4 : 2}
                value={partValue}
                onChange={(e) => updateSectionPartText(selectedSec.id, activePartPath, e.target.value)}
              />
              <span className="muted" style={{ fontSize: '0.7rem' }}>Edits update the canvas live. Double-click text on canvas to edit inline.</span>
            </div>
          </details>
        )}

        {isImageKey && (typeof partValue === 'string' || partValue === undefined) && (() => {
          const applyPartImage = (nextUrl: string, metaLabel: string, detail?: string, kind: ChangeMeta['kind'] = 'edit') => {
            const nextProps = setPartValue(selectedSec.widget.props, activePartPath, nextUrl);
            if (!nextProps) return;
            commitPage(
              { ...page, sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, widget: { ...s.widget, props: nextProps } } : s)) },
              { label: metaLabel, detail, kind, sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:part:${activePartPath}:image` },
            );
          };
          const isStandalone = selectedSec.widget.type === 'custom' && selectedSec.widget.props.displayMode === 'image';
          return (
            <>
              <details open style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>IMAGE</span>
                  <a href="/help/working-with-media/three-ways-to-set-image" target="_blank" rel="noreferrer" className="muted" style={{ fontSize: '0.7rem' }} onClick={(e) => e.stopPropagation()} title="Three ways to set an image guide">?</a>
                </summary>
                <div style={{ marginTop: '0.5rem' }}>
                  {renderImageChooser(
                    typeof partValue === 'string' ? partValue : '',
                    formatPartLabel(activePartPath),
                    applyPartImage,
                  )}
                </div>
              </details>

              {isStandalone && (
                <details style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                  <summary style={{ cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600 }}>LINK &amp; ALT TEXT</summary>
                  <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.5rem' }}>
                    <div>
                      <label className="label">URL</label>
                      <input
                        className="input"
                        placeholder="https://example.com"
                        value={String(selectedSec.widget.props.imageLinkUrl || '')}
                        onChange={(e) => updateSectionPartText(selectedSec.id, 'imageLinkUrl', e.target.value)}
                      />
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.76rem' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(selectedSec.widget.props.imageLinkNewTab)}
                        onChange={(e) => {
                          const nextProps = setPartValue(selectedSec.widget.props, 'imageLinkNewTab', e.target.checked);
                          if (!nextProps) return;
                          commitPage(
                            { ...page, sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, widget: { ...s.widget, props: nextProps } } : s)) },
                            { label: 'Updated image link target', kind: 'edit', sectionId: selectedSec.id },
                          );
                        }}
                      />
                      Open in new tab
                    </label>
                    <div className="muted" style={{ fontSize: '0.7rem' }}>
                      The published image becomes a link &mdash; clear the URL to remove it.
                    </div>
                    <div>
                      <label className="label">Alt text</label>
                      <input
                        className="input"
                        placeholder="Describe image for accessibility"
                        value={String(selectedSec.widget.props.altText || '')}
                        onChange={(e) => updateSectionPartText(selectedSec.id, 'altText', e.target.value)}
                      />
                    </div>
                  </div>
                </details>
              )}
            </>
          );
        })()}

        {objItem && parsed?.kind === 'item' && (
          <details open style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
            <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Item Content</summary>
            <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.5rem' }}>
              {Object.entries(objItem)
                .filter(([, val]) => typeof val === 'string')
                .map(([fk, fv]) => {
                  const childPath = `${parsed.arrayKey}[${parsed.index}].${fk}`;
                  const isImgField = isImagePartPath(fk);
                  const applyItemImg = (nextUrl: string, metaLabel: string, detail?: string, kind: ChangeMeta['kind'] = 'edit') => {
                    const nextProps = setPartValue(selectedSec.widget.props, childPath, nextUrl);
                    if (!nextProps) return;
                    commitPage(
                      { ...page, sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, widget: { ...s.widget, props: nextProps } } : s)) },
                      { label: metaLabel, detail, kind, sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:part:${childPath}:image` },
                    );
                  };
                  return (
                    <div key={fk} style={{ display: 'grid', gap: '0.2rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <label className="label" style={{ margin: 0 }}>{fk}</label>
                        {isImgField ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            style={{ padding: '0.08rem 0.4rem', fontSize: '0.66rem' }}
                            onClick={() => setExpandedItemImgPath(expandedItemImgPath === childPath ? null : childPath)}
                          >
                            {expandedItemImgPath === childPath ? 'Hide chooser' : 'Change image'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '0.08rem 0.35rem', fontSize: '0.66rem' }}
                            onClick={() => {
                              setSelectedSubPart(childPath);
                              iframeRef.current?.contentWindow?.postMessage({ type: 'sc:set-selection', sectionId: selectedSec.id, partPath: childPath }, '*');
                            }}
                          >
                            Focus part
                          </button>
                        )}
                      </div>
                      {isImgField && expandedItemImgPath === childPath ? (
                        renderImageChooser(String(fv), formatPartLabel(childPath), applyItemImg)
                      ) : String(fv).length > 75 && !isImgField ? (
                        <textarea
                          className="textarea"
                          rows={2}
                          value={String(fv)}
                          onChange={(e) => updateSectionPartText(selectedSec.id, childPath, e.target.value)}
                        />
                      ) : (
                        <input
                          className="input"
                          value={String(fv)}
                          onChange={(e) => updateSectionPartText(selectedSec.id, childPath, e.target.value)}
                        />
                      )}
                    </div>
                  );
                })}
            </div>
          </details>
        )}

        {renderUniversalStyleSections(activePartPath)}
      </div>
    );
  };

  const renderImagesListCard = () => {
    if (!selectedSec || !selectedDef) return null;
    const imgInfo = findImageListProp(selectedDef.schema);
    if (!imgInfo) return null;
    const rawList = Array.isArray(selectedSec.widget.props[imgInfo.arrayKey])
      ? (selectedSec.widget.props[imgInfo.arrayKey] as Array<Record<string, unknown>>)
      : [];

    return (
      <details open style={{ background: 'var(--surface)', padding: '0.6rem 0.75rem', borderRadius: 10, border: '1px solid var(--border)' }}>
        <summary style={{ cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600 }}>Images ({rawList.length}/{imgInfo.maxItems})</summary>
        <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.55rem' }}>
          {rawList.map((it, idx) => {
            const itemPath = `${imgInfo.arrayKey}[${idx}]`;
            const thumb = typeof it.imageUrl === 'string' && it.imageUrl ? it.imageUrl : allMedia[idx % allMedia.length]?.preview;
            return (
              <div
                key={idx}
                draggable
                onDragStart={() => setDragImageIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragImageIdx !== null && dragImageIdx !== idx) {
                    const pos = dragImageIdx < idx ? 'after' : 'before';
                    reorderSubPartByTarget(selectedSec.id, `${imgInfo.arrayKey}[${dragImageIdx}]`, itemPath, pos);
                  }
                  setDragImageIdx(null);
                }}
                onClick={() => {
                  setSelectedSubPart(itemPath);
                  iframeRef.current?.contentWindow?.postMessage({ type: 'sc:set-selection', sectionId: selectedSec.id, partPath: itemPath }, '*');
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.35rem',
                  borderRadius: 8,
                  border: `1px solid ${selectedSubPart === itemPath ? '#3b82f6' : 'var(--border)'}`,
                  background: 'var(--bg)',
                  cursor: 'pointer',
                }}
              >
                <span className="muted" style={{ cursor: 'grab', fontSize: '0.78rem' }} title="Drag thumbnail">&#8942;&#8942;</span>
                {thumb && <img src={thumb} alt={String(it.title || `Image ${idx + 1}`)} style={{ width: 42, height: 34, objectFit: 'cover', borderRadius: 5, flexShrink: 0 }} />}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {String(it.title || it.caption || `Image #${idx + 1}`)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.2rem' }} onClick={(e) => e.stopPropagation()}>
                  <button className="btn btn-sm" style={{ padding: '0.1rem 0.3rem' }} disabled={idx === 0} onClick={() => moveSubPartByPath(selectedSec.id, itemPath, -1)}>&#8593;</button>
                  <button className="btn btn-sm" style={{ padding: '0.1rem 0.3rem' }} disabled={idx >= rawList.length - 1} onClick={() => moveSubPartByPath(selectedSec.id, itemPath, 1)}>&#8595;</button>
                  <button
                    className="btn btn-sm btn-danger"
                    style={{ padding: '0.1rem 0.35rem' }}
                    disabled={rawList.length <= imgInfo.minItems}
                    onClick={() => setConfirmDeletePart({ sectionId: selectedSec.id, partPath: itemPath })}
                  >
                    &times;
                  </button>
                </div>
              </div>
            );
          })}
          <button
            type="button"
            className="btn btn-sm"
            disabled={rawList.length >= imgInfo.maxItems}
            onClick={() => {
              const newItem: Record<string, unknown> = {};
              const sampleImg = allMedia[rawList.length % allMedia.length]?.url || 'https://images.scrollcraft.local/sample-1.svg';
              for (const [fk, fs] of Object.entries(imgInfo.itemFields)) {
                if (fk === 'imageUrl') newItem[fk] = sampleImg;
                else if (fk === 'title') newItem[fk] = `Scene ${rawList.length + 1}`;
                else if (fk === 'body') newItem[fk] = 'Add editorial caption copy.';
                else if (fk === 'caption') newItem[fk] = `Plate ${rawList.length + 1}`;
                else if (fk === 'date') newItem[fk] = '2026';
                else if (fk === 'handle') newItem[fk] = `product-${rawList.length + 1}`;
                else if (fk === 'price') newItem[fk] = '$49';
                else if (fs.format === 'uri') newItem[fk] = sampleImg;
                else newItem[fk] = 'Highlight';
              }
              const nextArr = [...rawList, newItem];
              const nextSecs = page.sections.map((s) =>
                s.id === selectedSec.id ? { ...s, widget: { ...s.widget, props: { ...s.widget.props, [imgInfo.arrayKey]: nextArr } } } : s,
              );
              const addedPath = `${imgInfo.arrayKey}[${rawList.length}]`;
              commitPage(
                { ...page, sections: nextSecs },
                { label: `Added ${formatPartLabel(addedPath)}`, kind: 'add', sectionId: selectedSec.id },
              );
              setSelectedSubPart(addedPath);
            }}
          >
            + Add image
          </button>
        </div>
      </details>
    );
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
              {confirmDeleteSecId && (() => {
                const target = page.sections.find((s) => s.id === confirmDeleteSecId);
                return (
                  <div className="err-box" style={{ marginBottom: '0.75rem', display: 'grid', gap: '0.45rem' }}>
                    <span>Delete <strong>{getWidgetLabel(target)}</strong>?</span>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <button className="btn btn-sm btn-danger" onClick={() => deleteSectionConfirmed(confirmDeleteSecId)}>Confirm Delete</button>
                      <button className="btn btn-sm" onClick={() => setConfirmDeleteSecId(null)}>Cancel</button>
                    </div>
                  </div>
                );
              })()}
              {confirmDeletePart && (
                <div className="err-box" style={{ marginBottom: '0.75rem', display: 'grid', gap: '0.45rem' }}>
                  <span>Remove <strong>{formatPartLabel(confirmDeletePart.partPath)}</strong>?</span>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <button className="btn btn-sm btn-danger" onClick={() => deleteSubPartConfirmed(confirmDeletePart.sectionId, confirmDeletePart.partPath)}>Confirm Remove</button>
                    <button className="btn btn-sm" onClick={() => setConfirmDeletePart(null)}>Cancel</button>
                  </div>
                </div>
              )}

              {/* Sidebar primary mode bar: Sections · Customize · Chat */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.25rem', marginBottom: '0.75rem', background: 'var(--surface)', padding: 3, borderRadius: 9, border: '1px solid var(--border)' }}>
                <button className={`btn btn-sm ${leftPanel === 'sections' ? 'btn-primary' : ''}`} style={{ border: 0, fontSize: '0.74rem' }} onClick={() => setLeftPanel('sections')}>
                  Sections ({page.sections.length})
                </button>
                <button className={`btn btn-sm ${leftPanel === 'inspector' ? 'btn-primary' : ''}`} style={{ border: 0, fontSize: '0.74rem' }} onClick={() => setLeftPanel('inspector')}>
                  Customize
                </button>
                <button className={`btn btn-sm ${leftPanel === 'chat' ? 'btn-primary' : ''}`} style={{ border: 0, fontSize: '0.74rem' }} onClick={() => setLeftPanel('chat')}>
                  Chat ({chatHistory.length})
                </button>
              </div>

              {/* PANEL 0: ADD ELEMENT PALETTE (Basic + Widgets, live themed previews, drag-to-place & ? guides) */}
              {leftPanel === 'add' && (() => {
                const q = addSearch.trim().toLowerCase();
                const BASIC_ITEMS: Array<{ label: string; type: WidgetType; helpSlug: string; helpPath?: string; props: Record<string, unknown> }> = [
                  { label: 'Heading', type: 'focus-text', helpSlug: 'focus-text', props: { kicker: 'Section Heading', sentence: 'Lead with one crisp visual thesis.' } },
                  { label: 'Paragraph', type: 'book-page', helpSlug: 'book-page', props: { heading: 'Narrative Passage', byline: 'Section copy', paragraphs: ['Write clear editorial paragraphs that reveal smoothly as readers scroll.', 'Keep one clear idea per section for maximum retention.'] } },
                  { label: 'Image', type: 'custom', helpSlug: 'custom', helpPath: '/help/working-with-media/three-ways-to-set-image', props: { displayMode: 'image', heading: 'Image', body: 'Standalone image element', ctaLabel: '', ctaUrl: '', imageUrl: '' } },
                  { label: 'Video', type: 'video-background', helpSlug: 'video-background', props: { heading: 'Ambient Video Section' } },
                  { label: 'Button', type: 'custom', helpSlug: 'custom', props: { displayMode: 'editorial', heading: 'Ready to explore?', body: 'Follow up with a clear call to action.', ctaLabel: 'Learn more', ctaUrl: 'https://example.com' } },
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
                                e.dataTransfer.setData('application/x-scrollcraft-props', JSON.stringify(b.props));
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
                                    window.open(b.helpPath || `/help/elements/${b.helpSlug}`, '_blank');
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
                    const dropBefore = dropTarget?.idx === idx && dropTarget.position === 'before';
                    const dropAfter = dropTarget?.idx === idx && dropTarget.position === 'after';
                    return (
                      <div
                        key={sec.id}
                        draggable
                        onDragStart={(e) => {
                          setDragSecId(sec.id);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('application/x-scrollcraft-section', sec.id);
                        }}
                        onDragEnd={() => {
                          setDragSecId(null);
                          setDropTarget(null);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          const rect = e.currentTarget.getBoundingClientRect();
                          const position = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                          setDropTarget({ idx, position });
                        }}
                        onDragLeave={() => setDropTarget(null)}
                        onDrop={(e) => {
                          e.preventDefault();
                          const rect = e.currentTarget.getBoundingClientRect();
                          const position = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                          setDropTarget(null);
                          const movedSecId = e.dataTransfer.getData('application/x-scrollcraft-section') || dragSecId;
                          if (movedSecId) {
                            reorderSectionByTarget(movedSecId, sec.id, position);
                            setDragSecId(null);
                            return;
                          }
                          const droppedType = e.dataTransfer.getData('application/x-scrollcraft-widget') as WidgetType;
                          const droppedLabel = e.dataTransfer.getData('application/x-scrollcraft-label');
                          const rawProps = e.dataTransfer.getData('application/x-scrollcraft-props');
                          const droppedProps = rawProps ? (JSON.parse(rawProps) as Record<string, unknown>) : undefined;
                          if (droppedType) {
                            insertWidgetAt(droppedType, position === 'before' ? idx - 1 : idx, droppedProps, droppedLabel);
                          }
                        }}
                        onClick={() => {
                          setSelectedSecId(sec.id);
                          setSelectedSubPart(sec.widget.type === 'custom' && sec.widget.props.displayMode === 'image' ? 'imageUrl' : null);
                          setLeftPanel('inspector');
                        }}
                        style={{
                          padding: '0.7rem',
                          borderRadius: 10,
                          border: `1px solid ${active ? '#3b82f6' : 'var(--border)'}`,
                          borderTop: dropBefore ? '3px solid #3b82f6' : undefined,
                          borderBottom: dropAfter ? '3px solid #3b82f6' : undefined,
                          background: active ? 'rgba(59, 130, 246, 0.12)' : 'var(--surface)',
                          cursor: 'grab',
                          opacity: sec.hidden ? 0.5 : 1,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.3rem' }}>
                          <strong style={{ fontSize: '0.82rem' }}>{idx + 1}. {getWidgetLabel(sec)}</strong>
                          <span className="pill" style={{ fontSize: '0.65rem' }}>{def?.editorOnly ? 'Editor-only' : def?.group}</span>
                        </div>
                        <div className="muted" style={{ fontSize: '0.74rem', marginTop: '0.2rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {String(sec.widget.props.heading || sec.widget.props.sentence || sec.widget.props.productTitle || sec.id)}
                        </div>
                        <div style={{ display: 'flex', gap: '0.25rem', marginTop: '0.5rem', flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
                          <button className="btn btn-sm" onClick={() => { setSelectedSecId(sec.id); setSelectedSubPart(sec.widget.type === 'custom' && sec.widget.props.displayMode === 'image' ? 'imageUrl' : null); setLeftPanel('inspector'); }}>Edit</button>
                          <button
                            className="btn btn-sm"
                            disabled={idx === 0}
                            onClick={() => moveSectionById(sec.id, -1)}
                          >&#8593;</button>
                          <button
                            className="btn btn-sm"
                            disabled={idx === page.sections.length - 1}
                            onClick={() => moveSectionById(sec.id, 1)}
                          >&#8595;</button>
                          <button
                            className="btn btn-sm"
                            onClick={() => {
                              const dupSec: Section = { ...structuredClone(sec), id: `sec-${Date.now().toString(36)}` };
                              const copy = [...page.sections];
                              copy.splice(idx + 1, 0, dupSec);
                              commitPage(
                                { ...page, sections: copy },
                                { label: `Duplicated ${def?.name || sec.widget.type}`, kind: 'add', sectionId: dupSec.id },
                              );
                            }}
                          >Dup</button>
                          <button
                            className="btn btn-sm"
                            onClick={() => { setInsertAfterIndex(idx); setLeftPanel('add'); }}
                          >+</button>
                          <button
                            className="btn btn-sm btn-danger"
                            disabled={page.sections.length <= 1}
                            onClick={() => setConfirmDeleteSecId(sec.id)}
                          >x</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* PANEL 2: CONTEXTUAL SECTION & WIDGET INSPECTOR (Customize) */}
              {leftPanel === 'inspector' && (!selectedSec || !selectedDef) && (
                <div style={{ display: 'grid', gap: '0.75rem' }}>
                  <div className="muted" style={{ fontSize: '0.8rem', background: 'var(--surface)', padding: '0.75rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    No element selected. Click any element directly on the canvas to select and customize it.
                  </div>
                  {renderAiComposer()}
                </div>
              )}
              {leftPanel === 'inspector' && selectedSec && selectedDef && (
                <div style={{ display: 'grid', gap: '0.85rem' }}>
                  {renderSelectedToolbar()}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                    <strong style={{ fontSize: '0.8rem' }}>Customize</strong>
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
                              commitPage(
                                {
                                  ...page,
                                  sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, backgroundMode: mode } } : s)),
                                },
                                { label: `Updated ${selectedDef.name} background`, detail: mode, kind: 'style', sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:layout:bgMode` },
                              );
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
                                commitPage(
                                  {
                                    ...page,
                                    sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, backgroundColor: e.target.value } } : s)),
                                  },
                                  { label: `Updated ${selectedDef.name} background color`, detail: e.target.value, kind: 'style', sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:layout:bgColor` },
                                )
                              }
                            />
                          )}
                          {selectedSec.layout?.backgroundMode === 'gradient' && (
                            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                              <input
                                type="color"
                                value={selectedSec.layout.gradientFrom || '#0b0b10'}
                                onChange={(e) =>
                                  commitPage(
                                    {
                                      ...page,
                                      sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, gradientFrom: e.target.value } } : s)),
                                    },
                                    { label: `Updated ${selectedDef.name} gradient start`, detail: e.target.value, kind: 'style', sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:layout:gradFrom` },
                                  )
                                }
                              />
                              <span>&rarr;</span>
                              <input
                                type="color"
                                value={selectedSec.layout.gradientTo || page.design.accentColor}
                                onChange={(e) =>
                                  commitPage(
                                    {
                                      ...page,
                                      sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, gradientTo: e.target.value } } : s)),
                                    },
                                    { label: `Updated ${selectedDef.name} gradient end`, detail: e.target.value, kind: 'style', sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:layout:gradTo` },
                                  )
                                }
                              />
                            </div>
                          )}
                          {selectedSec.layout?.backgroundMode === 'image' && (() => {
                            const applyBgImage = (nextUrl: string, metaLabel: string, detail?: string, kind: ChangeMeta['kind'] = 'style') => {
                              commitPage(
                                {
                                  ...page,
                                  sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, backgroundImageUrl: nextUrl } } : s)),
                                },
                                { label: metaLabel, detail, kind, sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:layout:bgImg` },
                              );
                            };
                            return renderImageChooser(
                              selectedSec.layout.backgroundImageUrl || '',
                              `${getWidgetLabel(selectedSec)} Background`,
                              applyBgImage,
                              'Applied background image from Media library',
                              'style',
                            );
                          })()}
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
                            commitPage(
                              {
                                ...page,
                                sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, heightPercent: Number(e.target.value) } } : s)),
                              },
                              { label: `Adjusted ${selectedDef.name} height`, detail: `${e.target.value}%`, kind: 'style', sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:layout:height` },
                            )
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
                              commitPage(
                                {
                                  ...page,
                                  sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, verticalAlign: e.target.value as 'top' | 'middle' | 'bottom' } } : s)),
                                },
                                { label: `Updated ${selectedDef.name} vertical align`, detail: e.target.value, kind: 'style', sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:layout:vAlign` },
                              )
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
                              commitPage(
                                {
                                  ...page,
                                  sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, horizontalAlign: e.target.value as 'left' | 'center' | 'right' } } : s)),
                                },
                                { label: `Updated ${selectedDef.name} horizontal align`, detail: e.target.value, kind: 'style', sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:layout:hAlign` },
                              )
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
                            commitPage(
                              {
                                ...page,
                                sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, scrollTransition: e.target.value as NonNullable<Section['layout']>['scrollTransition'] } } : s)),
                              },
                              { label: `Updated ${selectedDef.name} transition`, detail: e.target.value, kind: 'style', sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:layout:transition` },
                            )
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
                              commitPage(
                                {
                                  ...page,
                                  sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, paddingV: Number(e.target.value) } } : s)),
                                },
                                { label: `Adjusted ${selectedDef.name} vertical padding`, detail: `${e.target.value}px`, kind: 'style', sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:layout:paddingV` },
                              )
                            }
                          />
                          <label className="label" style={{ margin: 0 }}>Horizontal padding ({selectedSec.layout?.paddingH ?? 24}px)</label>
                          <input
                            type="range"
                            min={0}
                            max={120}
                            value={selectedSec.layout?.paddingH ?? 24}
                            onChange={(e) =>
                              commitPage(
                                {
                                  ...page,
                                  sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, layout: { ...s.layout, paddingH: Number(e.target.value) } } : s)),
                                },
                                { label: `Adjusted ${selectedDef.name} horizontal padding`, detail: `${e.target.value}px`, kind: 'style', sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:layout:paddingH` },
                              )
                            }
                          />
                        </div>
                      </details>
                    </div>
                  ) : selectedSubPart || (selectedSec.widget.type === 'custom' && selectedSec.widget.props.displayMode === 'image') ? (
                    renderPartCustomizePanel(selectedSubPart || 'imageUrl')
                  ) : (
                    <>
                      {renderImagesListCard()}
                      {(['imageUrl', 'posterUrl', 'backgroundUrl'] as const).map((imgPropKey) => {
                        if (!(imgPropKey in selectedDef.schema.properties)) return null;
                        const curImgVal = typeof selectedSec.widget.props[imgPropKey] === 'string' ? String(selectedSec.widget.props[imgPropKey]) : '';
                        const applySingleImg = (nextUrl: string, metaLabel: string, detail?: string, kind: ChangeMeta['kind'] = 'edit') => {
                          const nextProps = setPartValue(selectedSec.widget.props, imgPropKey, nextUrl);
                          if (!nextProps) return;
                          commitPage(
                            { ...page, sections: page.sections.map((s) => (s.id === selectedSec.id ? { ...s, widget: { ...s.widget, props: nextProps } } : s)) },
                            { label: metaLabel, detail, kind, sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:prop:${imgPropKey}:image` },
                          );
                        };
                        return (
                          <details key={imgPropKey} style={{ background: 'var(--surface)', padding: '0.6rem 0.75rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                            <summary style={{ cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600 }}>
                              {formatPartLabel(imgPropKey)} (Change image)
                            </summary>
                            <div style={{ marginTop: '0.5rem' }}>
                              {renderImageChooser(
                                curImgVal,
                                `${getWidgetLabel(selectedSec)} · ${formatPartLabel(imgPropKey)}`,
                                applySingleImg,
                              )}
                            </div>
                          </details>
                        );
                      })}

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
                              commitPage(
                                { ...page, sections: nextSecs },
                                { label: `Updated ${selectedDef.name} accent color`, detail: e.target.value, kind: 'style', sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:theme:accent` },
                              );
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
                              commitPage(
                                { ...page, sections: nextSecs },
                                { label: `Updated ${selectedDef.name} color`, detail: e.target.value, kind: 'style', sectionId: selectedSec.id, controlKey: `sec:${selectedSec.id}:theme:bg` },
                              );
                            }}
                          />
                          <button
                            className="btn btn-sm"
                            onClick={() => {
                              const nextSecs = page.sections.map((s) => (s.id === selectedSec.id ? { ...s, widget: { ...s.widget, theme: undefined } } : s));
                              commitPage(
                                { ...page, sections: nextSecs },
                                { label: `Reset ${selectedDef.name} colors`, kind: 'style', sectionId: selectedSec.id },
                              );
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
                                commitPage(
                                  { ...page, sections: nextSecs },
                                  { label: `Imported spreadsheet rows (${rows.length})`, kind: 'edit', sectionId: selectedSec.id },
                                );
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
                        onChange={(nextProps, fieldKey, fieldTitle) => {
                          const nextSecs = page.sections.map((s) =>
                            s.id === selectedSec.id ? { ...s, widget: { ...s.widget, props: nextProps } } : s,
                          );
                          commitPage(
                            { ...page, sections: nextSecs },
                            {
                              label: `Updated ${selectedDef.name}`,
                              detail: fieldTitle || fieldKey,
                              kind: 'edit',
                              sectionId: selectedSec.id,
                              controlKey: fieldKey ? `sec:${selectedSec.id}:prop:${fieldKey}` : undefined,
                            },
                          );
                        }}
                      />

                      {renderUniversalStyleSections('__root__', { compactRoot: true })}
                    </>
                  )}

                  {chatHistory.length > 0 && (
                    <div style={{ display: 'grid', gap: '0.35rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="muted" style={{ fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 700 }}>Latest in chat</span>
                        <button className="btn btn-sm" style={{ padding: '0.1rem 0.45rem', fontSize: '0.7rem' }} onClick={() => setLeftPanel('chat')}>View all ({chatHistory.length})</button>
                      </div>
                      {renderHistoryRow(chatHistory[chatHistory.length - 1], true)}
                    </div>
                  )}

                  {renderAiComposer()}
                </div>
              )}

              {/* PANEL 2B: CHAT & CHANGE HISTORY FEED */}
              {leftPanel === 'chat' && (
                <div style={{ display: 'grid', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.86rem' }}>Chat &amp; History ({chatHistory.length})</strong>
                    {selectedSec && (
                      <button className="btn btn-sm" onClick={() => setLeftPanel('inspector')}>Customize</button>
                    )}
                  </div>
                  <div className="muted" style={{ fontSize: '0.72rem' }}>
                    Changes autosave as you edit. The latest change has a &#8942; menu to undo; repeated tweaks to the same control collapse automatically.
                  </div>
                  {chatHistory.length === 0 ? (
                    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '0.75rem', fontSize: '0.78rem' }} className="muted">
                      No changes yet in this session. Select any element on the canvas to edit, drag to reorder, delete, or ask AI.
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gap: '0.45rem' }}>
                      {chatHistory.map((entry, idx) => renderHistoryRow(entry, idx === chatHistory.length - 1))}
                    </div>
                  )}
                  {renderSelectedToolbar()}
                  {renderAiComposer()}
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
                          <input type="color" value={page.design[key]} onChange={(e) => commitPage({ ...page, design: { ...page.design, [key]: e.target.value } }, { label: `Updated story ${lbl.toLowerCase()} color`, detail: e.target.value, kind: 'style', controlKey: `story:design:${key}` })} />
                          <input className="input" style={{ padding: '0.3rem 0.5rem' }} value={page.design[key]} onChange={(e) => commitPage({ ...page, design: { ...page.design, [key]: e.target.value } }, { label: `Updated story ${lbl.toLowerCase()} color`, detail: e.target.value, kind: 'style', controlKey: `story:design:${key}` })} />
                        </div>
                      ))}
                    </div>
                  </details>

                  <details open style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Typography</summary>
                    <div style={{ display: 'grid', gap: '0.55rem', marginTop: '0.55rem' }}>
                      <div>
                        <label className="label">Heading</label>
                        <select className="select" value={page.design.headingFont} onChange={(e) => commitPage({ ...page, design: { ...page.design, headingFont: e.target.value } }, { label: 'Updated heading font', detail: e.target.value, kind: 'style', controlKey: 'story:design:headingFont' })}>
                          {SUPPORTED_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="label">Body</label>
                        <select className="select" value={page.design.bodyFont} onChange={(e) => commitPage({ ...page, design: { ...page.design, bodyFont: e.target.value } }, { label: 'Updated body font', detail: e.target.value, kind: 'style', controlKey: 'story:design:bodyFont' })}>
                          {SUPPORTED_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="label">Custom heading font</label>
                        <input
                          className="input"
                          placeholder="e.g. DM Sans"
                          value={page.styles?.customHeadingFont || ''}
                          onChange={(e) => commitPage({ ...page, styles: { ...page.styles, customHeadingFont: e.target.value } }, { label: 'Updated custom heading font', kind: 'style', controlKey: 'story:styles:customHeadingFont' })}
                        />
                      </div>
                      <div>
                        <label className="label">Custom body font</label>
                        <input
                          className="input"
                          placeholder="e.g. DM Sans"
                          value={page.styles?.customBodyFont || ''}
                          onChange={(e) => commitPage({ ...page, styles: { ...page.styles, customBodyFont: e.target.value } }, { label: 'Updated custom body font', kind: 'style', controlKey: 'story:styles:customBodyFont' })}
                        />
                      </div>
                    </div>
                  </details>

                  <details style={{ background: 'var(--surface)', padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Default spacing &amp; Layout</summary>
                    <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.5rem' }}>
                      <div>
                        <label className="label">Padding</label>
                        <input className="input" placeholder="20px" value={page.styles?.defaultPadding || '20px'} onChange={(e) => commitPage({ ...page, styles: { ...page.styles, defaultPadding: e.target.value } }, { label: 'Updated default padding', kind: 'style', controlKey: 'story:styles:defaultPadding' })} />
                      </div>
                      <div>
                        <label className="label">Margin</label>
                        <input className="input" placeholder="0" value={page.styles?.defaultMargin || '0'} onChange={(e) => commitPage({ ...page, styles: { ...page.styles, defaultMargin: e.target.value } }, { label: 'Updated default margin', kind: 'style', controlKey: 'story:styles:defaultMargin' })} />
                      </div>
                      <div>
                        <label className="label">Content width</label>
                        <input className="input" placeholder="100%" value={page.styles?.contentWidth || '100%'} onChange={(e) => commitPage({ ...page, styles: { ...page.styles, contentWidth: e.target.value } }, { label: 'Updated content width', kind: 'style', controlKey: 'story:styles:contentWidth' })} />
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
                          onChange={(e) => commitPage({ ...page, header: { ...page.header, show: e.target.checked } }, { label: `${e.target.checked ? 'Shown' : 'Hidden'} story header`, kind: 'style' })}
                        />
                        Show header
                      </label>
                      <div>
                        <label className="label">Style</label>
                        <select
                          className="select"
                          value={page.header?.style || 'classic'}
                          onChange={(e) => commitPage({ ...page, header: { ...page.header, style: e.target.value as 'classic' | 'glass' } }, { label: 'Updated header style', detail: e.target.value, kind: 'style', controlKey: 'story:header:style' })}
                        >
                          <option value="classic">Classic (traditional bar)</option>
                          <option value="glass">Glass (floating over hero)</option>
                        </select>
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(page.header?.sticky)}
                          onChange={(e) => commitPage({ ...page, header: { ...page.header, sticky: e.target.checked } }, { label: 'Toggled sticky header', kind: 'style' })}
                        />
                        Sticky (stays at top while scrolling)
                      </label>
                      <div>
                        <label className="label">Logo text</label>
                        <input className="input" value={page.header?.logoText ?? page.title} onChange={(e) => commitPage({ ...page, header: { ...page.header, logoText: e.target.value } }, { label: 'Updated header logo text', kind: 'edit', controlKey: 'story:header:logoText' })} />
                      </div>
                      <div>
                        <label className="label">Logo image URL (optional)</label>
                        <input className="input" value={page.headerLogoUrl || ''} onChange={(e) => commitPage({ ...page, headerLogoUrl: e.target.value || undefined }, { label: 'Updated header logo URL', kind: 'style', controlKey: 'story:header:logoUrl' })} placeholder="https://..." />
                      </div>
                      <div>
                        <label className="label">CTA Button Label</label>
                        <input className="input" value={page.ctaLabel || ''} onChange={(e) => commitPage({ ...page, ctaLabel: e.target.value || undefined }, { label: 'Updated header CTA label', kind: 'edit', controlKey: 'story:header:ctaLabel' })} placeholder="Get started" />
                      </div>
                      <div>
                        <label className="label">CTA URL</label>
                        <input className="input" value={page.ctaUrl || ''} onChange={(e) => commitPage({ ...page, ctaUrl: e.target.value || undefined }, { label: 'Updated header CTA URL', kind: 'edit', controlKey: 'story:header:ctaUrl' })} placeholder="https://..." />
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
                          onChange={(e) => commitPage({ ...page, footer: { ...page.footer, show: e.target.checked } }, { label: `${e.target.checked ? 'Shown' : 'Hidden'} story footer`, kind: 'style' })}
                        />
                        Show footer
                      </label>
                      <div>
                        <label className="label">Footer Text</label>
                        <input className="input" value={page.footer?.text ?? page.footerText ?? ''} onChange={(e) => commitPage({ ...page, footerText: e.target.value || undefined, footer: { ...page.footer, text: e.target.value } }, { label: 'Updated footer text', kind: 'edit', controlKey: 'story:footer:text' })} placeholder="© 2026 Editorial Team" />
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
                          e.currentTarget.value = '';
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = async () => {
                            try {
                              const uri = String(reader.result || '');
                              const res = await api.uploadMedia({ filename: file.name, mimeType: file.type || 'image/png', dataUri: uri });
                              setWorkspaceMedia(res.items);
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : 'Upload failed');
                            }
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                        {allMedia.slice(0, 8).map((m, idx) => (
                          <div key={m.id || idx} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '0.35rem', display: 'grid', gap: '0.25rem' }}>
                            <img src={m.preview} alt={m.label} style={{ width: '100%', height: 54, objectFit: 'cover', borderRadius: 5 }} />
                            <button
                              className="btn btn-sm"
                              style={{ fontSize: '0.7rem', padding: '0.2rem 0.4rem' }}
                              onClick={() => {
                                if (!selectedSec) return;
                                const p = { ...selectedSec.widget.props };
                                if ('imageUrl' in p) p.imageUrl = m.url;
                                else if ('posterUrl' in p) p.posterUrl = m.url;
                                else if ('backgroundUrl' in p) p.backgroundUrl = m.url;
                                const nextSecs = page.sections.map((s) => (s.id === selectedSec.id ? { ...s, widget: { ...s.widget, props: p } } : s));
                                commitPage({ ...page, sections: nextSecs }, { label: `Applied media to ${getWidgetLabel(selectedSec)}`, detail: m.label, kind: 'style', sectionId: selectedSec.id });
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
                          <button className="btn btn-sm" onClick={() => commitPage(chk.page, { label: `Restored "${chk.label}"`, kind: 'edit' })}>Restore</button>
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

              {/* PANEL 8: MEDIA LIBRARY (IMAGES) DRAWER */}
              {leftPanel === 'media' && (() => {
                const mq = mediaDrawerSearch.trim().toLowerCase();
                const filtered = allMedia.filter((m) => {
                  if (mediaDrawerFilter !== 'all' && m.category !== mediaDrawerFilter) return false;
                  if (mq && !m.label.toLowerCase().includes(mq)) return false;
                  return true;
                });
                const closeDrawer = () => setLeftPanel(mediaLibraryTarget?.returnPanel || 'inspector');
                return (
                  <div style={{ display: 'grid', gap: '0.7rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                      <div>
                        <strong style={{ fontSize: '0.88rem' }}>Media library</strong>
                        <div className="muted" style={{ fontSize: '0.68rem', textTransform: 'uppercase' }}>
                          Images {mediaLibraryTarget ? `· For ${mediaLibraryTarget.label}` : ''}
                        </div>
                      </div>
                      <button type="button" className="btn btn-sm" onClick={closeDrawer} title="Close Media library">&times;</button>
                    </div>

                    <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                      <input
                        className="input"
                        placeholder="Search images..."
                        value={mediaDrawerSearch}
                        onChange={(e) => setMediaDrawerSearch(e.target.value)}
                      />
                      <label className="btn btn-sm btn-primary" style={{ cursor: 'pointer', flexShrink: 0 }} title="Upload to workspace library">
                        Upload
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
                                setWorkspaceMedia(res.items);
                                if (mediaLibraryTarget) {
                                  mediaLibraryTarget.apply(res.item.url, file.name);
                                  closeDrawer();
                                }
                              } catch (err) {
                                setErrorMsg(err instanceof Error ? err.message : 'Upload failed');
                              }
                            };
                            reader.readAsDataURL(file);
                          }}
                        />
                      </label>
                    </div>

                    <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                      {([
                        ['all', 'All'],
                        ['workspace', `My library (${workspaceMedia.length})`],
                        ['architecture', 'Architecture'],
                        ['interior', 'Interior'],
                        ['samples', 'Samples'],
                      ] as const).map(([key, lbl]) => (
                        <button
                          key={key}
                          type="button"
                          className={`btn btn-sm ${mediaDrawerFilter === key ? 'btn-primary' : ''}`}
                          style={{ fontSize: '0.68rem', padding: '0.16rem 0.42rem' }}
                          onClick={() => setMediaDrawerFilter(key)}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    {filtered.length === 0 ? (
                      <div className="muted" style={{ fontSize: '0.76rem', padding: '1rem', textAlign: 'center', background: 'var(--surface)', borderRadius: 8, border: '1px solid var(--border)' }}>
                        No images match yet. Upload or AI-generate an image and it will appear here across all stories.
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                        {filtered.map((m, idx) => (
                          <button
                            key={m.id || idx}
                            type="button"
                            onClick={() => {
                              if (mediaLibraryTarget) {
                                mediaLibraryTarget.apply(m.url, m.label);
                                closeDrawer();
                              }
                            }}
                            style={{
                              textAlign: 'left',
                              padding: '0.3rem',
                              borderRadius: 8,
                              border: '1px solid var(--border)',
                              background: 'var(--surface)',
                              color: 'var(--text)',
                              cursor: 'pointer',
                              display: 'grid',
                              gap: '0.25rem',
                            }}
                            title={`Use ${m.label} (Free)`}
                          >
                            <img src={m.preview} alt={m.label} style={{ width: '100%', height: 68, objectFit: 'cover', borderRadius: 5, display: 'block' }} />
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.2rem' }}>
                              <span style={{ fontSize: '0.68rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.label}</span>
                              {m.source !== 'library' && (
                                <span className="pill" style={{ fontSize: '0.58rem', padding: '0.02rem 0.25rem' }}>{m.source === 'ai' ? 'AI' : 'Up'}</span>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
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
            const rawProps = e.dataTransfer.getData('application/x-scrollcraft-props');
            const droppedProps = rawProps ? (JSON.parse(rawProps) as Record<string, unknown>) : undefined;
            if (droppedType) insertWidgetAt(droppedType, null, droppedProps, droppedLabel);
          }}
        >
          <div
            className="editor-viewport"
            onClick={(e) => {
              if (editorMode === 'edit' && e.target === e.currentTarget) {
                clearSelection();
              }
            }}
          >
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
                ref={iframeRef}
                data-sc-canvas="true"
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
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.52)', backdropFilter: 'blur(6px)', zIndex: 80, display: 'grid', placeItems: 'center', padding: '1rem' }}>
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
                      commitPage({ ...page, sections: next }, { label: `Added ${w.name}`, kind: 'add', sectionId: newSec.id });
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
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.52)', backdropFilter: 'blur(6px)', zIndex: 80, display: 'grid', placeItems: 'center', padding: '1rem' }}>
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
