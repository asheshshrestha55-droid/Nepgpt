import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decodeImageDataUrl, MAX_IMAGE_BYTES } from '../lib/image-input.mjs';

const valid = decodeImageDataUrl('data:image/jpeg;base64,aGVsbG8=');
assert.ok(valid, 'valid JPEG data URL should decode');
assert.equal(valid.mimeType, 'image/jpeg');
assert.equal(Buffer.from(valid.bytes).toString('utf8'), 'hello');

assert.equal(decodeImageDataUrl('https://example.com/image.jpg'), null, 'remote URLs must not be accepted');
assert.equal(decodeImageDataUrl('data:text/plain;base64,aGVsbG8='), null, 'non-image MIME types must be rejected');
assert.equal(decodeImageDataUrl('data:image/svg+xml;base64,aGVsbG8='), null, 'SVG must be rejected');
assert.equal(decodeImageDataUrl('data:image/png;base64,%%%='), null, 'malformed base64 must be rejected');
const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 1).toString('base64');
assert.equal(decodeImageDataUrl(`data:image/png;base64,${oversized}`), null, 'oversized image must be rejected');

const route = await readFile(new URL('../app/api/chat/route.ts', import.meta.url), 'utf8');
assert.ok(route.includes("const VISION_MODEL_ID = 'qwen/qwen3.8-27b'"));
assert.ok(route.includes('decodeImageDataUrl(imageData)'));
assert.ok(route.includes('IMAGE TASKS'));
assert.ok(route.indexOf('decodeImageDataUrl(imageData)') < route.indexOf('consumeDailyMessage(account.id'), 'invalid photos must be rejected before consuming a daily message');
assert.ok(route.includes("{ type: 'image', image: decodedImage.bytes, mimeType: decodedImage.mimeType }"));
assert.ok(route.includes('groq(decodedImage ? VISION_MODEL_ID : MODEL_ID)'));
assert.ok(route.includes('[Image attached]'));

console.log('PASS image input validation and Groq vision route wiring; no AI API calls made');
