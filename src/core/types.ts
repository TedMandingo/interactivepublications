/**
 * Prompt 01 — Core Data Model, Widget Schema & Design Tokens
 *
 * Single source of truth consumed by:
 *   1. Playground (/widgets/[slug]?wcfg=...)
 *   2. Visual Editor (schema-driven inspector + canvas)
 *   3. Story Render (renderStory)
 *   4. Embeds (iframe, oEmbed, WordPress [scrollytelling], Shopify app block)
 *   5. .zip Export
 *   6. MCP Server (search_widgets, get_widget, render_widget, render_story, create_story, update_story)
 */

export type PlanId = 'free' | 'pro_250' | 'pro_1000' | 'pro_3000';
export type BillingInterval = 'monthly' | 'yearly';
export type BillingChannel = 'stripe' | 'shopify';

export type WorkspaceRole = 'owner' | 'editor' | 'viewer';

export type User = {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  createdAt: string;
};

export type Workspace = {
  id: string;
  name: string;
  ownerId: string;
  planId: PlanId;
  billingInterval: BillingInterval;
  billingChannel: BillingChannel;
  shopifyShopDomain?: string;
  createdAt: string;
};

export type WorkspaceMember = {
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  joinedAt: string;
};

export type CreditReason =
  | 'signup_grant'
  | 'monthly_grant'
  | 'story_generation'
  | 'hero_video'
  | 'image'
  | 'depth_parallax_scene'
  | 'ai_rewrite'
  | 'ai_spotlight'
  | 'refund_unused'
  | 'refund_failed';

export type CreditLedgerEntry = {
  id: string;
  workspaceId: string;
  userId: string;
  storyId?: string;
  jobId?: string;
  idempotencyKey?: string;
  reason: CreditReason;
  amount: number; // positive = credit, negative = debit
  balanceAfter: number;
  metadata?: Record<string, unknown>;
  createdAt: string;
};

export type StoryStatus = 'draft' | 'generating' | 'published' | 'unpublished';
export type StoryOrigin = 'editor' | 'ai' | 'template' | 'mcp_create_story';

export type DesignTokens = {
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  headingFont: string;
  bodyFont: string;
};

export type WidgetGroup =
  | 'video'
  | 'pinned'
  | 'gallery'
  | 'narrative'
  | 'charts'
  | 'editor_only';

export type PublicWidgetType =
  // Video / motion hero (2)
  | 'scroll-video'
  | 'video-background'
  // Pinned & driven (10)
  | 'stacking-cards'
  | 'stacking-images'
  | 'split-scroll'
  | 'sticky-split'
  | 'step-wipe'
  | 'scroll-points'
  | 'timeline'
  | 'interactive-map'
  | 'horizontal-scroll'
  | 'depth-parallax'
  // Gallery & layout (6)
  | 'carousel'
  | 'slideshow'
  | 'bento-grid'
  | 'expanding-strip'
  | 'grid-chapters'
  | 'book-page'
  // Narrative text (6)
  | 'process'
  | 'process-rail'
  | 'focus-text'
  | 'word-roller'
  | 'faq-cards'
  | 'faq-accordion'
  // Charts (11)
  | 'bar-chart'
  | 'horizontal-bar-chart'
  | 'line-chart'
  | 'area-chart'
  | 'pie-chart'
  | 'donut-chart'
  | 'rose-chart'
  | 'bar-race'
  | 'bubble-timeline'
  | 'heatmap'
  | 'stacked-bar-chart';

export type EditorOnlyWidgetType =
  | 'form'
  | 'ai-spotlight'
  | 'custom'
  | 'shopify-buybox'
  | 'shopify-product-grid';

export type WidgetType = PublicWidgetType | EditorOnlyWidgetType;

export type SectionOrigin = 'ai' | 'template' | 'manual' | 'mcp';

/**
 * Current schema version per widget. Bump when prop shape changes and add a
 * deterministic migrator in `migrateWidgetInstance` so old snapshots remain
 * byte-identical under their recorded schemaVersion.
 */
export const CURRENT_WIDGET_SCHEMA_VERSION = 1;

export type PartStyle = {
  color?: string;
  backgroundColor?: string;
  fontFamily?: string;
  fontSize?: number | string;
  fontWeight?: '400' | '500' | '600' | '700' | '800';
  lineHeight?: string;
  letterSpacing?: string;
  fontStyle?: 'normal' | 'italic';
  textAlign?: 'left' | 'center' | 'right' | 'justify';
  textTransform?: 'none' | 'capitalize' | 'uppercase' | 'lowercase';
  textDecoration?: 'none' | 'underline' | 'line-through' | 'overline';
  padding?: number;
  paddingTop?: string;
  paddingRight?: string;
  paddingBottom?: string;
  paddingLeft?: string;
  marginTop?: string;
  marginRight?: string;
  marginBottom?: string;
  marginLeft?: string;
  width?: string;
  maxWidth?: string;
  height?: string;
  borderRadius?: number | string;
  borderColor?: string;
  borderWidth?: number | string;
};

export type WidgetInstance = {
  schemaVersion?: number;
  type: WidgetType;
  props: Record<string, unknown>;
  theme?: Partial<DesignTokens>;
  partStyles?: Record<string, PartStyle>;
};

export type SectionLayout = {
  heightPercent?: number;
  verticalAlign?: 'top' | 'middle' | 'bottom';
  horizontalAlign?: 'left' | 'center' | 'right';
  scrollTransition?: 'default' | 'expand' | 'fade_up' | 'slide_in' | 'zoom_out' | 'wipe' | 'tilt';
  paddingV?: number;
  paddingH?: number;
  backgroundMode?: 'none' | 'color' | 'gradient' | 'image';
  backgroundColor?: string;
  gradientFrom?: string;
  gradientTo?: string;
  gradientAngle?: number;
  backgroundImageUrl?: string;
};

export type Section = {
  id: string;
  hidden?: boolean;
  locked?: boolean;
  origin: SectionOrigin;
  /** True only if created via MCP `create_story` / `update_story`. */
  mcpCreated?: boolean;
  sourceBlockIds?: string[];
  layout?: SectionLayout;
  widget: WidgetInstance;
};

export type PageHeaderConfig = {
  show?: boolean;
  style?: 'classic' | 'glass';
  navMode?: 'bar' | 'menu';
  layout?: 'left' | 'nav_center' | 'logo_center' | 'together' | 'all_center';
  logoType?: 'text' | 'image' | 'none';
  logoText?: string;
  backgroundColor?: string;
  transparent?: boolean;
  textColor?: string;
  sticky?: boolean;
  overlay?: boolean;
  links?: Array<{ label: string; href: string }>;
};

export type PageFooterConfig = {
  show?: boolean;
  text?: string;
  backgroundColor?: string;
  textColor?: string;
  links?: Array<{ label: string; href: string }>;
};

export type PageStylesConfig = {
  defaultPadding?: string;
  defaultMargin?: string;
  contentWidth?: string;
  customHeadingFont?: string;
  customBodyFont?: string;
};

export type PageSettingsConfig = {
  allowIndexing?: boolean;
  canonicalUrl?: string;
  ogImageUrl?: string;
  passwordProtected?: boolean;
  removeWatermark?: boolean;
  soundtrackLabel?: string;
  gdprConsent?: {
    enabled: boolean;
    message: string;
    acceptLabel: string;
    declineLabel?: string;
    position: 'bottom_bar' | 'bottom_left' | 'bottom_right';
  };
};

export type Page = {
  title: string;
  description?: string;
  headerLogoUrl?: string;
  footerText?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  header?: PageHeaderConfig;
  footer?: PageFooterConfig;
  styles?: PageStylesConfig;
  settings?: PageSettingsConfig;
  heroVideo?: {
    framesPath?: string;
    framesCount?: number;
    framesExtension?: 'jpg' | 'webp' | 'png';
    videoUrl?: string;
    posterUrl?: string;
  };
  sections: Section[];
  design: DesignTokens;
};

export type PublishedSnapshot = {
  version: number;
  publishedAt: string;
  slug: string;
  pageTitle: string;
  pageDescription: string;
  html: string;
  assetManifest: AssetManifestEntry[];
  pageSnapshot: Page;
};

export type AssetManifestEntry = {
  id: string;
  url: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
};

export type Story = {
  id: string;
  workspaceId: string;
  createdByUserId: string;
  origin: StoryOrigin;
  status: StoryStatus;
  slug?: string;
  customDomain?: string;
  page: Page;
  publishedSnapshot?: PublishedSnapshot;
  versionHistory: StoryCheckpoint[];
  createdAt: string;
  updatedAt: string;
};

export type StoryCheckpoint = {
  id: string;
  label: string;
  createdAt: string;
  createdByUserId: string;
  page: Page;
};

export type Template = {
  id: string;
  category: string;
  categorySlug: string;
  variantIndex: number; // 0 = flagship, 1..4 = variants
  isFlagship: boolean;
  title: string;
  summary: string;
  estimatedReadMinutes: number;
  page: Page;
};

export type Asset = {
  id: string;
  workspaceId: string;
  kind: 'image' | 'video' | 'frameset' | 'document';
  filename: string;
  mimeType: string;
  url: string;
  byteSize: number;
  width?: number;
  height?: number;
  framesCount?: number;
  createdAt: string;
};

export type DomainVerificationStatus = 'pending' | 'verified' | 'failed';

export type Domain = {
  id: string;
  workspaceId: string;
  storyId?: string;
  hostname: string;
  cnameTarget: string;
  txtRecordName: string;
  txtRecordValue: string;
  status: DomainVerificationStatus;
  tlsProvisioned: boolean;
  lastCheckedAt?: string;
  createdAt: string;
};

export type SiteSlug = {
  slug: string;
  storyId: string;
  workspaceId: string;
  reserved: boolean;
  updatedAt: string;
};

export type ApiKeyScope = 'read' | 'stories:write';

export type ApiKey = {
  id: string;
  workspaceId: string;
  userId: string;
  name: string;
  prefix: string; // e.g. stl_live_ab12...
  keyHash: string;
  scopes: ApiKeyScope[];
  lastUsedAt?: string;
  revokedAt?: string;
  createdAt: string;
};

export type OAuthClient = {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  scopes: ApiKeyScope[];
  createdAt: string;
};

export type McpConnection = {
  id: string;
  workspaceId: string;
  userId: string;
  clientId: string;
  clientName: string;
  scopes: ApiKeyScope[];
  lastUsedAt?: string;
  revokedAt?: string;
  createdAt: string;
};

export type JsonSchemaProperty = {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
  title: string;
  description: string;
  default?: unknown;
  enum?: string[];
  format?: 'uri' | 'color' | 'decimal-degree-lat' | 'decimal-degree-lng';
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  maxLength?: number;
  items?: JsonSchemaProperty | {
    type: 'object';
    required: string[];
    properties: Record<string, JsonSchemaProperty>;
  };
  properties?: Record<string, JsonSchemaProperty>;
  required?: string[];
};

export type WidgetJsonSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema';
  type: 'object';
  required: string[];
  additionalProperties: false;
  properties: Record<string, JsonSchemaProperty>;
};

export type WidgetDefinition = {
  type: WidgetType;
  name: string;
  group: WidgetGroup;
  summary: string;
  purpose: string;
  editorOnly: boolean;
  mcpRenderable: boolean;
  isPinned: boolean;
  creditNote?: string;
  schemaVersion: number;
  defaultProps: Record<string, unknown>;
  defaultTheme?: Partial<DesignTokens>;
  schema: WidgetJsonSchema;
};

export type PlaygroundWcfg = {
  type: WidgetType;
  theme?: {
    accent?: string;
    bg?: string;
    text?: string;
    headingFont?: string;
    bodyFont?: string;
  };
  [propKey: string]: unknown;
};

export type AuditLogEntry = {
  id: string;
  workspaceId: string;
  actorUserId: string;
  actorVia: 'web' | 'api_key' | 'mcp_oauth';
  action:
    | 'story.publish'
    | 'story.unpublish'
    | 'domain.add'
    | 'domain.verify'
    | 'domain.remove'
    | 'member.add'
    | 'member.remove'
    | 'member.role_change'
    | 'api_key.create'
    | 'api_key.revoke'
    | 'mcp.connect'
    | 'mcp.revoke';
  targetId: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
};
