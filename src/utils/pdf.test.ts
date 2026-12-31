import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSinglePagePdf, rgbToCmykBytes } from './pdf';

test('rgbToCmykBytes accurately converts primary, white, black, and translucent RGBA pixels', () => {
  const rgba = new Uint8ClampedArray([
    255, 255, 255, 255, // pure white -> 0,0,0,0
    0, 0, 0, 255,       // pure black -> 0,0,0,255
    255, 0, 0, 255,     // pure red   -> 0,255,255,0
    0, 0, 0, 0,         // transparent -> composited onto white -> 0,0,0,0
  ]);
  const cmyk = rgbToCmykBytes(rgba);
  assert.deepEqual(Array.from(cmyk), [
    0, 0, 0, 0,
    0, 0, 0, 255,
    0, 255, 255, 0,
    0, 0, 0, 0,
  ]);
});

test('buildSinglePagePdf produces valid PDF 1.4 structure with DeviceRGB and DCTDecode', () => {
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
  const pdf = buildSinglePagePdf({
    width: 720,
    height: 960,
    colorSpace: 'rgb',
    imageBytes: fakeJpeg,
    filter: 'DCTDecode',
  });
  const text = new TextDecoder('latin1').decode(pdf);
  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.includes('/ColorSpace /DeviceRGB'));
  assert.ok(text.includes('/Filter /DCTDecode'));
  assert.ok(text.includes('/Width 720 /Height 960'));
  assert.ok(text.includes('xref\n0 6\n'));
  assert.ok(text.includes('%%EOF'));

  // Verify xref startxref offset points exactly to "xref"
  const match = text.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(match);
  const xrefPos = Number(match[1]);
  assert.equal(text.slice(xrefPos, xrefPos + 4), 'xref');
});

test('buildSinglePagePdf produces valid DeviceCMYK PDF with FlateDecode or uncompressed stream', () => {
  const cmykBytes = new Uint8Array([0, 255, 255, 0, 0, 0, 0, 255]);
  const pdf = buildSinglePagePdf({
    width: 2,
    height: 1,
    colorSpace: 'cmyk',
    imageBytes: cmykBytes,
  });
  const text = new TextDecoder('latin1').decode(pdf);
  assert.ok(text.includes('/ColorSpace /DeviceCMYK'));
  assert.ok(!text.includes('/Filter /'));
  assert.ok(text.includes('/Length 8'));
  const match = text.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(match);
  assert.equal(text.slice(Number(match[1]), Number(match[1]) + 4), 'xref');
});
