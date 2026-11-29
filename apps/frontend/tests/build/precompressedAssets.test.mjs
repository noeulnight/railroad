import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

test('precompressed assets decode to the final files served by the web server', () => {
  const assets = new URL('../../dist/assets/', import.meta.url);
  const files = readdirSync(assets).filter(file => /\.(js|css)$/.test(file));
  assert(files.some(file => file.endsWith('.js')));
  assert(files.some(file => file.endsWith('.css')));
  for (const file of files) {
    const original = readFileSync(new URL(file, assets));
    for (const [extension, decode] of [['.gz', gunzipSync], ['.br', brotliDecompressSync]]) {
      const compressed = readFileSync(new URL(file + extension, assets));
      assert.deepEqual(decode(compressed), original, file + extension);
      assert(compressed.length < original.length, file + extension);
    }
  }
});
