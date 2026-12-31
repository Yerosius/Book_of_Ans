export type PdfColorSpace = 'rgb' | 'cmyk';

export type ExportFormat = 'png' | 'jpg' | 'pdf-rgb' | 'pdf-cmyk';

export interface PdfImagePayload {
  width: number;
  height: number;
  pageWidthPt?: number;
  pageHeightPt?: number;
  colorSpace: PdfColorSpace;
  imageBytes: Uint8Array;
  filter?: 'DCTDecode' | 'FlateDecode';
}

const ASCII_ENCODER = new TextEncoder();

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) {
    total += chunk.byteLength;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function encodeAscii(text: string): Uint8Array {
  return ASCII_ENCODER.encode(text);
}

function padOffset(offset: number): string {
  return String(offset).padStart(10, '0');
}

function formatPt(value: number): string {
  return Number(value.toFixed(2)).toString();
}

/**
 * Converts RGBA pixel data into 4-channel DeviceCMYK ink bytes (0 = white/no ink, 255 = full ink).
 * Transparent pixels are composited cleanly over white paper.
 */
export function rgbToCmykBytes(rgba: Uint8ClampedArray | Uint8Array): Uint8Array {
  const pixelCount = Math.floor(rgba.length / 4);
  const cmyk = new Uint8Array(pixelCount * 4);

  for (let i = 0; i < pixelCount; i += 1) {
    const src = i * 4;
    const dst = i * 4;
    const a = rgba[src + 3] / 255;
    const r = (rgba[src] / 255) * a + (1 - a);
    const g = (rgba[src + 1] / 255) * a + (1 - a);
    const b = (rgba[src + 2] / 255) * a + (1 - a);

    const k = 1 - Math.max(r, g, b);
    if (k >= 0.9999) {
      cmyk[dst] = 0;
      cmyk[dst + 1] = 0;
      cmyk[dst + 2] = 0;
      cmyk[dst + 3] = 255;
      continue;
    }

    const inv = 1 / (1 - k);
    const c = (1 - r - k) * inv;
    const m = (1 - g - k) * inv;
    const y = (1 - b - k) * inv;

    cmyk[dst] = Math.round(Math.min(1, Math.max(0, c)) * 255);
    cmyk[dst + 1] = Math.round(Math.min(1, Math.max(0, m)) * 255);
    cmyk[dst + 2] = Math.round(Math.min(1, Math.max(0, y)) * 255);
    cmyk[dst + 3] = Math.round(Math.min(1, Math.max(0, k)) * 255);
  }

  return cmyk;
}

/**
 * Compresses bytes using zlib deflate (`CompressionStream('deflate')`) when available,
 * returning null so callers can fall back gracefully to uncompressed PDF streams.
 */
export async function deflateZlibOptional(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') {
    return null;
  }
  try {
    const cs = new CompressionStream('deflate');
    const writer = cs.writable.getWriter();
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    await writer.write(copy);
    await writer.close();
    const reader = cs.readable.getReader();
    const chunks: Uint8Array[] = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) chunks.push(value);
    }
    return concatBytes(chunks);
  } catch {
    return null;
  }
}

/**
 * Builds a valid single-page PDF 1.4 binary document embedding one RGB or CMYK image XObject.
 * Zero external dependencies and deterministic byte offsets.
 */
export function buildSinglePagePdf(payload: PdfImagePayload): Uint8Array {
  const safeW = Math.max(1, Math.floor(payload.width));
  const safeH = Math.max(1, Math.floor(payload.height));
  // Default print scale: 720 logical px wide -> ~360pt (5 in), or proportional height
  const maxDefaultWidthPt = 420;
  const pageWidthPt = payload.pageWidthPt ?? maxDefaultWidthPt;
  const pageHeightPt =
    payload.pageHeightPt ?? (pageWidthPt * safeH) / safeW;

  const colorSpaceToken =
    payload.colorSpace === 'cmyk' ? '/DeviceCMYK' : '/DeviceRGB';
  const filterEntry = payload.filter ? ` /Filter /${payload.filter}` : '';
  const contentStream = `q\n${formatPt(pageWidthPt)} 0 0 ${formatPt(pageHeightPt)} 0 0 cm\n/Im0 Do\nQ\n`;
  const contentBytes = encodeAscii(contentStream);

  const header = concatBytes([
    encodeAscii('%PDF-1.4\n%'),
    new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3]),
    encodeAscii('\n'),
  ]);

  const objects: Uint8Array[] = [
    encodeAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'),
    encodeAscii('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n'),
    encodeAscii(
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${formatPt(pageWidthPt)} ${formatPt(pageHeightPt)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
    ),
    concatBytes([
      encodeAscii(
        `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${safeW} /Height ${safeH} /ColorSpace ${colorSpaceToken} /BitsPerComponent 8${filterEntry} /Length ${payload.imageBytes.byteLength} >>\nstream\n`,
      ),
      payload.imageBytes,
      encodeAscii('\nendstream\nendobj\n'),
    ]),
    concatBytes([
      encodeAscii(`5 0 obj\n<< /Length ${contentBytes.byteLength} >>\nstream\n`),
      contentBytes,
      encodeAscii('endstream\nendobj\n'),
    ]),
  ];

  const offsets: number[] = [0];
  let cursor = header.byteLength;
  const bodyChunks: Uint8Array[] = [header];
  for (const obj of objects) {
    offsets.push(cursor);
    bodyChunks.push(obj);
    cursor += obj.byteLength;
  }

  const xrefOffset = cursor;
  const xrefLines = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.slice(1).map((off) => `${padOffset(off)} 00000 n `),
    'trailer',
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(xrefOffset),
    '%%EOF\n',
  ];
  bodyChunks.push(encodeAscii(xrefLines.join('\n')));

  return concatBytes(bodyChunks);
}

/**
 * Exports a Canvas element as JPEG bytes at the given quality (0.1..1.0).
 */
export async function canvasToJpegBytes(
  canvas: HTMLCanvasElement,
  jpegQuality: number,
): Promise<Uint8Array> {
  const clampedQ = Math.min(0.98, Math.max(0.4, jpegQuality));
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), 'image/jpeg', clampedQ),
    );
    if (blob) {
      return new Uint8Array(await blob.arrayBuffer());
    }
  }
  const dataUrl = canvas.toDataURL('image/jpeg', clampedQ);
  const base64 = dataUrl.split(',')[1] ?? '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Converts a Canvas element into a single-page PDF 1.4 in RGB (DCTDecode JPEG) or CMYK (FlateDecode/raw).
 * Caps ultra-tall CMYK bitmaps gracefully so client-side print export stays fast and memory-safe.
 */
export async function canvasToPdfBytes(
  canvas: HTMLCanvasElement,
  colorSpace: PdfColorSpace,
  jpegQuality: number = 0.92,
): Promise<Uint8Array> {
  if (colorSpace === 'rgb') {
    const jpegBytes = await canvasToJpegBytes(canvas, jpegQuality);
    return buildSinglePagePdf({
      width: canvas.width,
      height: canvas.height,
      colorSpace: 'rgb',
      imageBytes: jpegBytes,
      filter: 'DCTDecode',
    });
  }

  // Cap raw CMYK raster pixel budget (~6M pixels) for responsive client-side encoding
  const MAX_CMYK_PIXELS = 6_000_000;
  const totalPixels = canvas.width * canvas.height;
  let sourceCanvas = canvas;
  let tempCanvas: HTMLCanvasElement | null = null;

  if (totalPixels > MAX_CMYK_PIXELS && typeof document !== 'undefined') {
    const ratio = Math.sqrt(MAX_CMYK_PIXELS / totalPixels);
    tempCanvas = document.createElement('canvas');
    tempCanvas.width = Math.max(1, Math.floor(canvas.width * ratio));
    tempCanvas.height = Math.max(1, Math.floor(canvas.height * ratio));
    const tctx = tempCanvas.getContext('2d');
    if (tctx) {
      tctx.imageSmoothingEnabled = true;
      tctx.imageSmoothingQuality = 'high';
      tctx.drawImage(canvas, 0, 0, tempCanvas.width, tempCanvas.height);
      sourceCanvas = tempCanvas;
    }
  }

  const ctx = sourceCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to read canvas pixels for CMYK PDF export');
  }
  const imgData = ctx.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
  const cmykBytes = rgbToCmykBytes(imgData.data);
  const deflated = await deflateZlibOptional(cmykBytes);

  if (tempCanvas) {
    tempCanvas.width = 0;
    tempCanvas.height = 0;
  }

  return buildSinglePagePdf({
    width: sourceCanvas.width,
    height: sourceCanvas.height,
    colorSpace: 'cmyk',
    imageBytes: deflated ?? cmykBytes,
    filter: deflated ? 'FlateDecode' : undefined,
  });
}
