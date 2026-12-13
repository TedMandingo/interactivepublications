import { deflateRawSync } from 'node:zlib';
import type { Page } from './types.ts';
import { renderStory } from './render/engine.ts';
import { buildDeterministicInlineImageUri, buildRocketFrameSvg } from './render/assets.ts';

export type ZipFileEntry = {
  path: string;
  content: Buffer;
};

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Pure Node deterministic ZIP builder (Deflate level 6).
 */
export function buildZipArchive(entries: ZipFileEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.path, 'utf8');
    const raw = entry.content;
    const compressed = deflateRawSync(raw, { level: 6 });
    const crc = crc32(raw);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10); // mod time (fixed for determinism)
    localHeader.writeUInt16LE(0x5421, 12); // mod date (fixed 2022-01-01)
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

export function exportStoryToZip(
  slug: string,
  page: Page,
  opts: { includeFrames?: boolean; hostedUrl?: string; assetMap?: Record<string, string> } = {},
): {
  zipBuffer: Buffer;
  files: string[];
  hasScrollVideo: boolean;
  framesBundled: boolean;
  warning?: string;
} {
  const safeSlug = slug.replace(/[^a-z0-9-]/gi, '-').toLowerCase() || 'story';
  const scrollVideoSec = page.sections.find((s) => s.widget.type === 'scroll-video');
  const hasScrollVideo = Boolean(scrollVideoSec);
  const includeFrames = Boolean(opts.includeFrames);

  // Clone page cleanly and prepare offline-safe relative assets
  const exportPage: Page = structuredClone(page);
  const entries: ZipFileEntry[] = [];

  if (scrollVideoSec && !includeFrames) {
    // Documented trade-off: replace massive frame set with poster + optional hosted link
    const target = exportPage.sections.find((s) => s.id === scrollVideoSec.id);
    if (target) {
      target.widget.props = {
        ...target.widget.props,
        framesPath: '',
        subheading: `${String(target.widget.props.subheading || '')}${opts.hostedUrl ? ` (Interactive frame scrub hosted at ${opts.hostedUrl})` : ''}`.trim(),
      };
    }
  } else if (scrollVideoSec && includeFrames) {
    const count = Math.min(350, Number(scrollVideoSec.widget.props.framesCount ?? 230));
    const ext = String(scrollVideoSec.widget.props.framesExtension ?? 'jpg');
    for (let i = 0; i < count; i++) {
      const fname = `${String(i + 1).padStart(4, '0')}.${ext}`;
      entries.push({
        path: `${safeSlug}/frames/${fname}`,
        content: Buffer.from(
          buildRocketFrameSvg(i, count, page.design.accentColor, page.design.backgroundColor),
          'utf8',
        ),
      });
    }
  }

  // Bundle deterministic sample poster asset in /assets/
  const posterSvg = Buffer.from(
    decodeURIComponent(
      buildDeterministicInlineImageUri(
        'https://images.scrollcraft.local/sample-1.svg',
        page.design.accentColor,
        page.design.backgroundColor,
        page.title,
      ).replace(/^data:image\/svg\+xml;base64,/, ''),
    ),
    'base64',
  );
  entries.push({
    path: `${safeSlug}/assets/poster.svg`,
    content: posterSvg,
  });

  const html = renderStory(exportPage, {
    inlineImages: true,
    watermark: false,
    ...(opts.assetMap ? { assetMap: opts.assetMap } : {}),
    ...(scrollVideoSec && includeFrames ? { framesPathOverride: './frames/' } : {}),
  });

  entries.unshift({
    path: `${safeSlug}/index.html`,
    content: Buffer.from(html, 'utf8'),
  });

  entries.push({
    path: `${safeSlug}/README.txt`,
    content: Buffer.from(
      `ScrollCraft Standalone Export (${safeSlug})\nOpen index.html on any static web server.\n${
        hasScrollVideo && !includeFrames
          ? 'Note: Scroll-video frame sets are omitted from default .zip exports to keep bundle size small. Re-export with includeFrames=true to bundle all frames.\n'
          : ''
      }`,
      'utf8',
    ),
  });

  return {
    zipBuffer: buildZipArchive(entries),
    files: entries.map((e) => e.path),
    hasScrollVideo,
    framesBundled: hasScrollVideo && includeFrames,
    warning:
      hasScrollVideo && !includeFrames
        ? 'Scroll-video frame sequences run dozens of MB; exported with poster fallback by default. Enable "Bundle video frames" to include all frames.'
        : undefined,
  };
}
