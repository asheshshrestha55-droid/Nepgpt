import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../app/index.tsx', import.meta.url), 'utf8');
const config = JSON.parse(await readFile(new URL('../app.json', import.meta.url), 'utf8'));
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

assert.ok(pkg.dependencies['expo-image-picker'], 'Expo image picker must be installed');
assert.ok(pkg.dependencies['expo-image-manipulator'], 'image compression must be installed');
assert.ok(config.expo.plugins.some((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-image-picker'), 'camera and gallery permission plugin must be configured');
assert.ok(app.includes('launchCameraAsync'), 'users must be able to take a photo');
assert.ok(app.includes('launchImageLibraryAsync'), 'users must be able to choose a photo');
assert.ok(app.includes('ImageManipulator.manipulateAsync'), 'photos must be resized/compressed before upload');
assert.ok(app.includes('imageData: attachment.dataUrl'), 'selected photo must be sent with the chat request');
assert.ok(app.includes('Photo ready'), 'selected photo preview must be shown');
assert.ok(app.includes('item.imageUri'), 'uploaded photo should remain visible in the current conversation');
assert.ok(app.includes('setAttachment(null)'), 'users must be able to remove or clear the selected photo');

console.log('PASS mobile photo picker, compression, preview, and request wiring; no AI API calls made');
