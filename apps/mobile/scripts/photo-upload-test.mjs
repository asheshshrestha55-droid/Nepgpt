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
const vision = await readFile(new URL('../src/offlineVision.ts', import.meta.url), 'utf8');
assert.ok(vision.includes("from 'llama.rn'"), 'on-device llama.cpp runtime must be used');
assert.ok(vision.includes('Qwen3VL-2B-Instruct-Q4_K_M.gguf'), 'a quantized Qwen vision model must be configured');
assert.ok(vision.includes('mmproj-Qwen3VL-2B-Instruct-Q8_0.gguf'), 'the matching vision projector must be configured');
assert.ok(vision.includes('initMultimodal'), 'the vision projector must be initialized locally');
assert.ok(vision.includes('createDownloadResumable'), 'the model must support a one-time download');
assert.ok(vision.includes('context.completion'), 'image questions must be answered by local model inference');
assert.ok(!vision.includes('nepgpt.onrender.com'), 'local image inference must not call the backend');
assert.ok(!app.includes('imageData'), 'photo bytes must not be sent to the chat API');
assert.ok(config.expo.plugins.some((plugin) => Array.isArray(plugin) && plugin[0] === 'rn-mlkit-ocr' && plugin[1].ocrUseBundled === true), 'offline OCR models must be bundled');
assert.ok(app.includes('Photo ready'), 'selected photo preview must be shown');
assert.ok(app.includes('item.imageUri'), 'selected photo should remain visible in the current conversation');
assert.ok(app.includes('setAttachment(null)'), 'users must be able to remove or clear the selected photo');

console.log('PASS mobile photo picker, local OCR, offline arithmetic and vision-model wiring, and no photo upload');
