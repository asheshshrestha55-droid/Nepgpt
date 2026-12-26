import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as MediaLibrary from 'expo-media-library';

const HORDE_API = 'https://aihorde.net/api/v2';
const ANONYMOUS_API_KEY = '0000000000';
const CLIENT_AGENT = 'NepGPT:1.0.0';

export type ImageGenerationProgress = (message: string) => void;

function imageDataUri(value: string): string {
  if (value.startsWith('http://') || value.startsWith('https://') || value.startsWith('data:image/')) return value;
  const mime = value.startsWith('iVBORw0KGgo') ? 'image/png'
    : value.startsWith('/9j/') ? 'image/jpeg'
    : value.startsWith('R0lGOD') ? 'image/gif'
    : 'image/webp';
  return 'data:' + mime + ';base64,' + value;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  // Use AbortController instead of AbortSignal.timeout for older Android Hermes runtimes.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('The image service request timed out. Please try again.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function readJson(response: Response): Promise<any> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof body.message === 'string' ? body.message : 'HTTP ' + response.status;
    if (response.status === 429) throw new Error('The free community image queue is busy. Please wait and try again.');
    throw new Error('Image generation service: ' + detail);
  }
  return body;
}

export async function generateCommunityImage(
  prompt: string,
  onProgress: ImageGenerationProgress = () => {},
): Promise<string> {
  const cleanPrompt = prompt.trim();
  if (cleanPrompt.length < 3) throw new Error('Describe the image in a little more detail.');
  if (cleanPrompt.length > 1200) throw new Error('Image prompts must be 1,200 characters or fewer.');

  const headers = {
    'Content-Type': 'application/json',
    apikey: ANONYMOUS_API_KEY,
    'Client-Agent': CLIENT_AGENT,
  };
  const submitController = new AbortController();
  const submitTimer = setTimeout(() => submitController.abort(), 25_000);
  let requestId = '';
  try {
    onProgress('Sending your prompt to the community image service…');
    const submitted = await readJson(await fetch(HORDE_API + '/generate/async', {
      method: 'POST',
      headers,
      signal: submitController.signal,
      body: JSON.stringify({
        prompt: cleanPrompt,
        params: { width: 512, height: 512, steps: 20, cfg_scale: 7, n: 1 },
        nsfw: false,
        censor_nsfw: true,
      }),
    }));
    requestId = typeof submitted.id === 'string' ? submitted.id : '';
  } finally {
    clearTimeout(submitTimer);
  }
  if (!requestId) throw new Error('The image service did not return a generation request ID.');

  const startedAt = Date.now();
  while (Date.now() - startedAt < 5 * 60_000) {
    await new Promise(resolve => setTimeout(resolve, 4_000));
    const response = await fetchWithTimeout(HORDE_API + '/generate/check/' + encodeURIComponent(requestId), {
      headers: { 'Client-Agent': CLIENT_AGENT, apikey: ANONYMOUS_API_KEY },
    }, 20_000);
    const status = await readJson(response);
    if (status.faulted) throw new Error('The community image worker could not complete this request. Please try again.');
    if (status.is_possible === false) throw new Error('No available community worker can create this image right now. Try again later.');
    const queue = typeof status.queue_position === 'number' ? 'Queue position: ' + status.queue_position + '.' : 'Waiting for a volunteer image worker.';
    const eta = typeof status.wait_time === 'number' && status.wait_time > 0 ? ' Estimated wait: about ' + Math.ceil(status.wait_time / 60) + ' min.' : '';
    onProgress(queue + eta);
    if (status.done) {
      const completed = await readJson(await fetchWithTimeout(HORDE_API + '/generate/status/' + encodeURIComponent(requestId), {
        headers: { 'Client-Agent': CLIENT_AGENT, apikey: ANONYMOUS_API_KEY },
      }, 30_000));
      const generation = Array.isArray(completed.generations) ? completed.generations.find((item: any) => typeof item.img === 'string') : null;
      if (generation && generation.img) return imageDataUri(generation.img);
      throw new Error('The image request finished without returning an image.');
    }
  }
  throw new Error('Image generation is taking longer than expected. The community queue may be busy; try again later.');
}

function escapeHtml(value: string): string {
  return value.split('&').join('&amp;').split('<').join('&lt;').split('>').join('&gt;')
    .split('"').join('&quot;').split("'").join('&#39;');
}

function textToHtml(content: string): string {
  return content.split(String.fromCharCode(10)).map(line => {
    const safe = escapeHtml(line);
    if (line.startsWith('### ')) return '<h3>' + escapeHtml(line.slice(4)) + '</h3>';
    if (line.startsWith('## ')) return '<h2>' + escapeHtml(line.slice(3)) + '</h2>';
    if (line.startsWith('# ')) return '<h1>' + escapeHtml(line.slice(2)) + '</h1>';
    if (line.startsWith('- ') || line.startsWith('* ')) return '<p class="bullet">• ' + escapeHtml(line.slice(2)) + '</p>';
    return safe ? '<p>' + safe + '</p>' : '<div class="space"></div>';
  }).join('');
}

export async function shareGeneratedText(content: string, filename = 'nepgpt-document.txt', mimeType = 'text/plain'): Promise<void> {
  if (!content.trim()) throw new Error('There is no generated content to export.');
  const directory = FileSystem.cacheDirectory;
  if (!directory) throw new Error('File storage is not available on this device.');
  const safeName = filename.split('/').join('_').split(String.fromCharCode(92)).join('_').slice(0, 80);
  const uri = directory + safeName;
  await FileSystem.writeAsStringAsync(uri, content, { encoding: FileSystem.EncodingType.UTF8 });
  if (!(await Sharing.isAvailableAsync())) throw new Error('File sharing is not available on this device.');
  await Sharing.shareAsync(uri, { mimeType, dialogTitle: 'Share from NepGPT' });
}

export async function shareGeneratedImage(imageUri: string): Promise<void> {
  if (!imageUri) throw new Error('There is no generated image to export.');
  const directory = FileSystem.cacheDirectory;
  if (!directory) throw new Error('File storage is not available on this device.');

  let sourceUri = imageUri;
  if (imageUri.startsWith('data:image/')) {
    const comma = imageUri.indexOf(',');
    if (comma < 0) throw new Error('The generated image data is invalid.');
    const mimeType = imageUri.slice(5, imageUri.indexOf(';'));
    const extension = mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/png' ? 'png' : 'img';
    sourceUri = directory + 'nepgpt-generated-source.' + extension;
    await FileSystem.writeAsStringAsync(sourceUri, imageUri.slice(comma + 1), {
      encoding: FileSystem.EncodingType.Base64,
    });
  } else if (imageUri.startsWith('http://') || imageUri.startsWith('https://')) {
    sourceUri = directory + 'nepgpt-generated-source.img';
    await FileSystem.downloadAsync(imageUri, sourceUri);
  }

  // Always re-encode the generated image; changing a filename alone does not make it JPEG.
  const converted = await ImageManipulator.manipulateAsync(sourceUri, [], {
    compress: 0.92,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  const jpegUri = directory + 'nepgpt-generated-image-' + Date.now() + '.jpg';
  await FileSystem.copyAsync({ from: converted.uri, to: jpegUri });

  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (!permission.granted) {
    throw new Error('Photo library permission is needed to save the JPEG. Enable photo access in Android settings and try again.');
  }
  await MediaLibrary.createAssetAsync(jpegUri);
}

export async function shareGeneratedPdf(title: string, content: string): Promise<void> {
  if (!content.trim()) throw new Error('There is no generated content to export.');
  const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>' +
    'body{font-family:Arial,sans-serif;color:#202124;padding:28px;line-height:1.55;font-size:12pt}' +
    'h1{font-size:22pt;margin:0 0 22px}h2{font-size:16pt;margin-top:20px}h3{font-size:13pt;margin-top:16px}' +
    'p{margin:0 0 9px;white-space:pre-wrap}.bullet{padding-left:12px}.space{height:8px}@page{margin:22mm}' +
    '</style></head><body><h1>' + escapeHtml(title) + '</h1>' + textToHtml(content) + '</body></html>';
  const result = await Print.printToFileAsync({ html });
  if (!(await Sharing.isAvailableAsync())) throw new Error('PDF sharing is not available on this device.');
  await Sharing.shareAsync(result.uri, { mimeType: 'application/pdf', dialogTitle: 'Share NepGPT PDF' });
}

export type OfficeExportFormat = 'docx' | 'pptx' | 'xlsx';

export async function exportGeneratedOfficeFile(
  apiUrl: string,
  accessToken: string,
  format: OfficeExportFormat,
  title: string,
  content: string,
): Promise<void> {
  if (!accessToken) throw new Error('Sign in again before exporting this file.');
  const response = await fetch(apiUrl.replace(/\/$/, '') + '/api/export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + accessToken },
    body: JSON.stringify({ format, title, content }),
  });
  const result = await response.json().catch(() => ({})) as { filename?: string; mimeType?: string; base64?: string; error?: string };
  if (!response.ok || !result.base64 || !result.filename || !result.mimeType) {
    throw new Error(result.error || 'NepGPT could not create this export. Please try again.');
  }
  const directory = FileSystem.cacheDirectory;
  if (!directory) throw new Error('File storage is not available on this device.');
  const uri = directory + result.filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  await FileSystem.writeAsStringAsync(uri, result.base64, { encoding: FileSystem.EncodingType.Base64 });
  if (!(await Sharing.isAvailableAsync())) throw new Error('File sharing is not available on this device.');
  await Sharing.shareAsync(uri, { mimeType: result.mimeType, dialogTitle: 'Share NepGPT ' + format.toUpperCase() + ' file' });
}
