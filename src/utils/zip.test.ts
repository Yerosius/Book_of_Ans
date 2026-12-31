import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32, createZipArchive, sanitizeArchiveFilename } from './zip';

test('crc32 matches standard IEEE 802.3 checksum for known ASCII vector', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc32(bytes), 0xcbf43926);
});

test('createZipArchive writes valid local headers, UTF-8 flag, central directory, and EOCD', () => {
  const fileA = new TextEncoder().encode('hello world');
  const fileB = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const zip = createZipArchive([
    { filename: '00-同问时间线.txt', data: fileA, modifiedAt: new Date(2026, 5, 1, 12, 0, 0) },
    { filename: '01-第007页.png', data: fileB, modifiedAt: new Date(2026, 5, 1, 12, 0, 0) },
  ]);

  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // Local header 1 signature PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // UTF-8 EFS flag bit 11 (0x0800)
  assert.equal(view.getUint16(6, true), 0x0800);
  // CRC32 of fileA
  assert.equal(view.getUint32(14, true), crc32(fileA));

  // End of Central Directory sits at zip.length - 22
  const eocdOffset = zip.length - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  assert.equal(view.getUint16(eocdOffset + 8, true), 2);
  assert.equal(view.getUint16(eocdOffset + 10, true), 2);

  // Central directory starts at recorded offset with PK\x01\x02
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  assert.equal(view.getUint32(cdOffset, true), 0x02014b50);

  // Filenames appear verbatim in UTF-8 inside the archive
  const decoded = new TextDecoder().decode(zip);
  assert.ok(decoded.includes('00-同问时间线.txt'));
  assert.ok(decoded.includes('01-第007页.png'));
});

test('sanitizeArchiveFilename strips invalid path characters and enforces length limit', () => {
  assert.equal(sanitizeArchiveFilename('  a/b:c?d*e<f>|g  '), 'a b c d e f g');
  assert.equal(sanitizeArchiveFilename('...   ...'), '书签页');
  assert.equal(Array.from(sanitizeArchiveFilename('问'.repeat(50), 16)).length, 16);
});
