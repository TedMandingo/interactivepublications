import { DEFAULT_DESIGN_TOKENS } from './theme.ts';
import { WIDGET_MAP } from './widgets-catalog.ts';
import type { Page } from './types.ts';

export type DummyAsset = {
  filename: string;
  title: string;
  kind: 'csv' | 'markdown' | 'json';
  mimeType: string;
  description: string;
  content: string;
};

export type UnsplashPhoto = {
  id: string;
  title: string;
  category: 'architecture' | 'interior';
  url: string;
};

/**
 * 12 real public architecture & interior photos collected from https://unsplash.com/t/architecture-interior
 */
export const UNSPLASH_ARCHITECTURE_PHOTOS: UnsplashPhoto[] = [
  {
    id: 'arch-01',
    title: 'Gray and black architectural handrails',
    category: 'architecture',
    url: 'https://images.unsplash.com/photo-1492943438905-0f575e7a748e?fm=jpg&q=60&w=3000&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D',
  },
  {
    id: 'arch-02',
    title: 'Curved glass block wall and office facade',
    category: 'architecture',
    url: 'https://images.unsplash.com/photo-1796322194698-d0957adcef8b?fm=jpg&q=60&w=3000&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D',
  },
  {
    id: 'arch-03',
    title: 'Modern glass skyscraper behind historic stone dome',
    category: 'architecture',
    url: 'https://images.unsplash.com/photo-1796601505582-b48740645074?fm=jpg&q=60&w=3000&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D',
  },
  {
    id: 'arch-04',
    title: 'Geometric shadows inside Harpa Concert Hall, Reykjavik',
    category: 'interior',
    url: 'https://images.unsplash.com/photo-1796116346146-8509638bc43a?fm=jpg&q=60&w=3000&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D',
  },
  {
    id: 'arch-05',
    title: 'Modern high-rise with tiered balconies at golden hour',
    category: 'architecture',
    url: 'https://images.unsplash.com/photo-1794796693672-79895d6bf8ea?fm=jpg&q=60&w=3000&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D',
  },
  {
    id: 'arch-06',
    title: 'Passenger jet above modern glass skyscraper',
    category: 'architecture',
    url: 'https://images.unsplash.com/photo-1795732765997-c03caa79449c?fm=jpg&q=60&w=3000&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D',
  },
  {
    id: 'arch-07',
    title: 'Curved concrete ceiling framing autumn trees',
    category: 'interior',
    url: 'https://images.unsplash.com/photo-1795760400811-39c230493a29?fm=jpg&q=60&w=3000&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D',
  },
  {
    id: 'arch-08',
    title: 'Textured ceramic planter on minimalist wooden side table',
    category: 'interior',
    url: 'https://images.unsplash.com/photo-1796152511343-a8b0ffafc80f?fm=jpg&q=60&w=3000&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D',
  },
  {
    id: 'arch-09',
    title: 'Yellow pyramid pendant lights above green corner bench',
    category: 'interior',
    url: 'https://images.unsplash.com/photo-1793337056519-f6c5ebb2269d?fm=jpg&q=60&w=3000&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D',
  },
  {
    id: 'arch-10',
    title: 'Concrete apartment facade with recessed balconies',
    category: 'architecture',
    url: 'https://images.unsplash.com/photo-1794778927712-f0fae74408ca?fm=jpg&q=60&w=3000&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D',
  },
  {
    id: 'arch-11',
    title: 'Grid facade with rhythmic window bays and balconies',
    category: 'architecture',
    url: 'https://images.unsplash.com/photo-1796460919691-268ce3ed57f3?fm=jpg&q=60&w=3000&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D',
  },
  {
    id: 'arch-12',
    title: 'Monochrome reflective geometric glass facade',
    category: 'architecture',
    url: 'https://images.unsplash.com/photo-1796601505575-88002b1e5ff7?fm=jpg&q=60&w=3000&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D',
  },
];

export const ARCHITECTURE_SHOWCASE_PAGE: Page = {
  title: 'Nordic Concrete & Light — Architecture Portfolio',
  description: 'Scroll-driven architectural monograph featuring real Unsplash architecture and interior photography.',
  footerText: 'Photography via Unsplash Architecture & Interior · Built with ScrollCraft',
  design: {
    accentColor: '#6ee79b',
    backgroundColor: '#040d0d',
    textColor: '#ecfdf5',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
  },
  sections: [
    {
      id: 'sec-hero',
      origin: 'template',
      widget: {
        schemaVersion: 1,
        type: 'video-background',
        props: {
          heading: 'Nordic Concrete & Light',
          subheading: 'How civic halls, curved glass, and warm timber interiors shape modern urban calm.',
          posterUrl: UNSPLASH_ARCHITECTURE_PHOTOS[3].url,
          videoUrl: '',
          portraitVideoUrl: '',
          ctaLabel: 'Explore the Monograph',
          ctaUrl: '#sec-split',
        },
      },
    },
    {
      id: 'sec-split',
      origin: 'template',
      widget: {
        schemaVersion: 1,
        type: 'split-scroll',
        props: {
          heading: 'Three Material Studies',
          mediaPosition: 'right',
          steps: [
            {
              title: '01 · Cast Concrete & Daylight',
              body: 'Geometric shadows across interior concrete walls turn changing northern light into a living clock.',
              imageUrl: UNSPLASH_ARCHITECTURE_PHOTOS[3].url,
              caption: 'Harpa Concert Hall, Reykjavik',
            },
            {
              title: '02 · Historic Stone Meets Glass',
              body: 'Stepped glass towers frame heritage stone domes without erasing neighborhood street scale.',
              imageUrl: UNSPLASH_ARCHITECTURE_PHOTOS[2].url,
              caption: 'Civic Core Contrast',
            },
            {
              title: '03 · Warm Interior Accents',
              body: 'Pyramid pendant lighting and natural timber seating soften acoustic concrete volumes.',
              imageUrl: UNSPLASH_ARCHITECTURE_PHOTOS[8].url,
              caption: 'Studio Lounge Interior',
            },
          ],
        },
      },
    },
    {
      id: 'sec-strip',
      origin: 'template',
      widget: {
        schemaVersion: 1,
        type: 'expanding-strip',
        props: {
          heading: 'Selected Facades & Interiors',
          panels: [
            { title: 'Tiered Balconies', body: 'Golden hour shadows across stepped terraces.', imageUrl: UNSPLASH_ARCHITECTURE_PHOTOS[4].url },
            { title: 'Curved Canopy', body: 'Concrete ceiling framing autumn foliage.', imageUrl: UNSPLASH_ARCHITECTURE_PHOTOS[6].url },
            { title: 'Minimalist Ceramic', body: 'Quiet materiality on natural timber.', imageUrl: UNSPLASH_ARCHITECTURE_PHOTOS[7].url },
            { title: 'Reflective Grid', body: 'Monochrome glass facade geometry.', imageUrl: UNSPLASH_ARCHITECTURE_PHOTOS[11].url },
          ],
        },
      },
    },
    {
      id: 'sec-bento',
      origin: 'template',
      widget: {
        schemaVersion: 1,
        type: 'bento-grid',
        props: {
          heading: 'Studio Archive Plates',
          tiles: [
            { title: 'Curved Glass Block', caption: 'Diffused street-level daylighting', imageUrl: UNSPLASH_ARCHITECTURE_PHOTOS[1].url, href: '#sec-hero' },
            { title: 'Handrail Geometry', caption: 'Brushed steel circulation', imageUrl: UNSPLASH_ARCHITECTURE_PHOTOS[0].url, href: '#sec-split' },
            { title: 'Recessed Balconies', caption: 'Polychrome concrete bays', imageUrl: UNSPLASH_ARCHITECTURE_PHOTOS[9].url, href: '#sec-strip' },
            { title: 'Modular Grid', caption: 'Rhythmic residential bays', imageUrl: UNSPLASH_ARCHITECTURE_PHOTOS[10].url, href: '#sec-hero' },
          ],
        },
      },
    },
    {
      id: 'sec-faq',
      origin: 'template',
      widget: {
        schemaVersion: 1,
        type: 'faq-accordion',
        props: WIDGET_MAP['faq-accordion'].defaultProps,
      },
    },
  ],
};

export const SAMPLE_STORY_PAGE: Page = {
  title: 'Global Clean Grid 2026 (Sample)',
  description: 'A ready-to-edit sample scroll story with scrub hero, split narrative, bar race, and interactive map.',
  footerText: 'Sample Story · ScrollCraft Dummy Content',
  design: { ...DEFAULT_DESIGN_TOKENS },
  sections: [
    {
      id: 'sec-hero',
      origin: 'template',
      widget: {
        schemaVersion: 1,
        type: 'scroll-video',
        props: {
          ...WIDGET_MAP['scroll-video'].defaultProps,
          heading: 'Global Clean Grid 2026',
          subheading: 'Scroll to scrub 230 frames while exploring how storage and renewables reshaped power.',
        },
      },
    },
    {
      id: 'sec-focus',
      origin: 'template',
      widget: {
        schemaVersion: 1,
        type: 'focus-text',
        props: {
          kicker: 'Core Finding',
          sentence: 'Battery storage crossed cost parity in 2024 and unlocked 24-hour clean baseload.',
        },
      },
    },
    {
      id: 'sec-split',
      origin: 'template',
      widget: {
        schemaVersion: 1,
        type: 'split-scroll',
        props: WIDGET_MAP['split-scroll'].defaultProps,
      },
    },
    {
      id: 'sec-race',
      origin: 'template',
      widget: {
        schemaVersion: 1,
        type: 'bar-race',
        props: WIDGET_MAP['bar-race'].defaultProps,
      },
    },
    {
      id: 'sec-map',
      origin: 'template',
      widget: {
        schemaVersion: 1,
        type: 'interactive-map',
        props: WIDGET_MAP['interactive-map'].defaultProps,
      },
    },
    {
      id: 'sec-faq',
      origin: 'template',
      widget: {
        schemaVersion: 1,
        type: 'faq-accordion',
        props: WIDGET_MAP['faq-accordion'].defaultProps,
      },
    },
  ],
};

export const DUMMY_ASSETS: DummyAsset[] = [
  {
    filename: 'architecture-interior-showcase.json',
    title: 'Architecture & Interior Monograph (Unsplash Photos)',
    kind: 'json',
    mimeType: 'application/json; charset=utf-8',
    description: 'Ready-to-open 5-section visual story populated with 8 real Unsplash architecture & interior photos.',
    content: JSON.stringify(ARCHITECTURE_SHOWCASE_PAGE, null, 2),
  },
  {
    filename: 'energy-transition-2026.csv',
    title: 'Energy Transition 2026 Dataset (CSV)',
    kind: 'csv',
    mimeType: 'text/csv; charset=utf-8',
    description: 'Clean energy capacity & storage figures across 6 regions — ideal for testing CSV upload & charts.',
    content: [
      'Region,Solar_GW,Wind_GW,Storage_GWh,YoY_Growth_Pct',
      'North America,185,142,68,24',
      'Europe,210,195,54,29',
      'East Asia,420,310,140,34',
      'Latin America,76,58,19,21',
      'Middle East & Africa,64,32,16,38',
      'Oceania,48,29,22,27',
    ].join('\n'),
  },
  {
    filename: 'urban-mobility-report.md',
    title: 'Urban Mobility & Night Rail Brief (Markdown)',
    kind: 'markdown',
    mimeType: 'text/markdown; charset=utf-8',
    description: 'Multi-city narrative with dates (2018-2026) and places (Rotterdam, Singapore, Tokyo, London) for map + timeline generation.',
    content: [
      '# The Quiet Return of Night Rail & Clean Ports (2018-2026)',
      '',
      'Between 2018 and 2026, transit authorities in London, Rotterdam, Singapore, and Tokyo invested heavily in electrified corridors.',
      '',
      '## Key Metrics',
      '- Ridership growth: 44 %',
      '- Shore power adoption: 78 %',
      '- Average delay reduction: 31 %',
      '',
      '## Regional Highlights',
      'Rotterdam deployed zero-emission shore power across 18 berths. Singapore scaled green methanol bunkering. Tokyo upgraded high-speed signaling.',
    ].join('\n'),
  },
  {
    filename: 'sample-story-config.json',
    title: 'Global Clean Grid Story Config (JSON)',
    kind: 'json',
    mimeType: 'application/json; charset=utf-8',
    description: 'Complete Page JSON schema with 6 sections (scroll-video, focus-text, split-scroll, bar-race, interactive-map, faq-accordion).',
    content: JSON.stringify(SAMPLE_STORY_PAGE, null, 2),
  },
];

export function getDummyAsset(filename: string): DummyAsset | undefined {
  return DUMMY_ASSETS.find((a) => a.filename === filename);
}
