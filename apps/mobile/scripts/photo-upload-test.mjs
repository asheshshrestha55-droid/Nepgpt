import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../app/index.tsx', import.meta.url), 'utf8');
const config = JSON.parse(await readFile(new URL('../app.json', import.meta.url), 'utf8'));
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

assert.ok(pkg.dependencies['expo-image-picker'], 'Expo image picker must be installed');
assert.ok(pkg.dependencies['expo-image-manipulator'], 'image preprocessing must be installed');
assert.ok(config.expo.plugins.some((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-image-picker'), 'camera and gallery permission plugin must be configured');
assert.ok(app.includes('launchCameraAsync'), 'users must be able to take a photo');
assert.ok(app.includes('launchImageLibraryAsync'), 'users must be able to choose a photo');
assert.ok(app.includes('ImageManipulator.manipulateAsync'), 'photos must be resized/compressed on-device');
assert.ok(app.includes('recognizePhotoOffline(attachment.uri)'), 'photos must be processed by local OCR');
assert.ok(app.includes('solveOfflinePhotoQuestion(recognizedText)'), 'recognized text must be handled by the offline solver');
assert.ok(app.includes('answerPhotoWithOfflineVision(attachment.uri, value)'), 'complex photos must use local vision model when installed');
assert.ok(app.includes('downloadOfflineVisionModel'), 'users must be able to install the optional offline vision model');
assert.ok(app.includes('offlineVisionReady'), 'offline model readiness must control local vision inference');
assert.ok(app.includes('no AI API credits are used'), 'photo solving must clearly disclose no AI API usage');
assert.ok(!app.includes('imageData'), 'photo bytes must not be sent to the chat API');
assert.ok(config.expo.plugins.some((plugin) => Array.isArray(plugin) && plugin[0] === 'rn-mlkit-ocr' && plugin[1].ocrUseBundled === true), 'offline OCR models must be bundled');
assert.ok(app.includes('Photo ready'), 'selected photo preview must be shown');
assert.ok(app.includes('item.imageUri'), 'selected photo should remain visible in the current conversation');
assert.ok(app.includes('setAttachment(null)'), 'users must be able to remove or clear the selected photo');

console.log('PASS mobile photo picker, local OCR, offline solver wiring, and no photo upload');
