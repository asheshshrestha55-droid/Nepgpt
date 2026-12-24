import { initLlama } from 'llama.rn';
import * as FileSystem from 'expo-file-system';

const MODEL_DIRECTORY = `${FileSystem.documentDirectory}offline-models/qwen3-vl-2b/`;
const MODEL_FILE = 'Qwen3VL-2B-Instruct-Q4_K_M.gguf';
const PROJECTOR_FILE = 'mmproj-Qwen3VL-2B-Instruct-Q8_0.gguf';
const MODEL_URL = 'https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF/resolve/main/Qwen3VL-2B-Instruct-Q4_K_M.gguf?download=true';
const PROJECTOR_URL = 'https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF/resolve/main/mmproj-Qwen3VL-2B-Instruct-Q8_0.gguf?download=true';
const MODEL_MIN_BYTES = 1_000_000_000;
const PROJECTOR_MIN_BYTES = 400_000_000;
const TOTAL_ESTIMATED_BYTES = 1_550_000_000;

type ProgressCallback = (progress: number) => void;
type LocalLlamaContext = Awaited<ReturnType<typeof initLlama>>;

let activeContext: LocalLlamaContext | null = null;
let multimodalReady = false;
let contextInitialization: Promise<LocalLlamaContext> | null = null;

function paths() {
  return { model: `${MODEL_DIRECTORY}${MODEL_FILE}`, projector: `${MODEL_DIRECTORY}${PROJECTOR_FILE}` };
}

export async function getOfflineVisionModelStatus(): Promise<{ ready: boolean; downloadedBytes: number }> {
  const files = paths();
  const [model, projector] = await Promise.all([FileSystem.getInfoAsync(files.model), FileSystem.getInfoAsync(files.projector)]);
  const modelSize = model.exists && 'size' in model && typeof model.size === 'number' ? model.size : 0;
  const projectorSize = projector.exists && 'size' in projector && typeof projector.size === 'number' ? projector.size : 0;
  return { ready: modelSize >= MODEL_MIN_BYTES && projectorSize >= PROJECTOR_MIN_BYTES, downloadedBytes: modelSize + projectorSize };
}

async function downloadModelPart(url: string, destination: string, minimumBytes: number, alreadyDownloaded: number, onProgress: ProgressCallback): Promise<void> {
  const existing = await FileSystem.getInfoAsync(destination);
  if (existing.exists && 'size' in existing && typeof existing.size === 'number' && existing.size >= minimumBytes) {
    onProgress(alreadyDownloaded + existing.size);
    return;
  }
  if (existing.exists) await FileSystem.deleteAsync(destination, { idempotent: true });
  const temporaryPath = `${destination}.partial`;
  await FileSystem.deleteAsync(temporaryPath, { idempotent: true });
  const task = FileSystem.createDownloadResumable(url, temporaryPath, {}, (event) => onProgress(alreadyDownloaded + event.totalBytesWritten));
  try {
    const result = await task.downloadAsync();
    if (!result || result.status < 200 || result.status >= 300) throw new Error('The model download did not complete successfully.');
    const info = await FileSystem.getInfoAsync(temporaryPath);
    if (!info.exists || !('size' in info) || typeof info.size !== 'number' || info.size < minimumBytes) {
      throw new Error('The downloaded model file is incomplete. Please retry the download.');
    }
    await FileSystem.moveAsync({ from: temporaryPath, to: destination });
  } catch (error) {
    await FileSystem.deleteAsync(temporaryPath, { idempotent: true }).catch(() => {});
    throw error;
  }
}

export async function downloadOfflineVisionModel(onProgress: ProgressCallback): Promise<void> {
  const available = await FileSystem.getFreeDiskStorageAsync();
  if (available < 2_000_000_000) throw new Error('Please free at least 2 GB of phone storage before downloading the offline vision model.');
  await FileSystem.makeDirectoryAsync(MODEL_DIRECTORY, { intermediates: true });
  const files = paths();
  await downloadModelPart(MODEL_URL, files.model, MODEL_MIN_BYTES, 0, onProgress);
  const modelInfo = await FileSystem.getInfoAsync(files.model);
  const modelBytes = modelInfo.exists && 'size' in modelInfo ? Number(modelInfo.size || 0) : 0;
  await downloadModelPart(PROJECTOR_URL, files.projector, PROJECTOR_MIN_BYTES, modelBytes, onProgress);
  const finalStatus = await getOfflineVisionModelStatus();
  if (!finalStatus.ready) throw new Error('Offline vision model verification failed. Please retry the download.');
  onProgress(TOTAL_ESTIMATED_BYTES);
}

async function getVisionContext(): Promise<LocalLlamaContext> {
  if (activeContext && multimodalReady) return activeContext;
  if (contextInitialization) return contextInitialization;

  contextInitialization = (async () => {
    const files = paths();
    if (!(await getOfflineVisionModelStatus()).ready) {
      throw new Error('Download the advanced offline vision model first.');
    }

    let context: LocalLlamaContext | null = null;
    try {
      // Keep CPU memory use bounded for a mobile device.
      context = await initLlama({
        model: files.model,
        n_ctx: 2048,
        n_batch: 128,
        n_gpu_layers: 0,
        ctx_shift: false,
      });
      const initialized = await context.initMultimodal({ path: files.projector, use_gpu: false });
      if (!initialized || !(await context.isMultimodalEnabled())) {
        throw new Error('The native runtime could not initialize the image projector.');
      }
      const support = await context.getMultimodalSupport();
      if (!support.vision) {
        throw new Error('The installed model does not expose image understanding on this device.');
      }

      activeContext = context;
      multimodalReady = true;
      return context;
    } catch (error) {
      // A failed projector setup must not leave a half-initialized native context
      // allocated; otherwise the next attempt can fail from memory pressure.
      if (context) await context.release().catch(() => {});
      const detail = error instanceof Error ? error.message : 'unknown native runtime error';
      throw new Error(`Advanced offline AI could not start on this phone: ${detail}`);
    }
  })();

  try {
    return await contextInitialization;
  } finally {
    contextInitialization = null;
  }
}

export async function answerPhotoWithOfflineVision(imageUri: string, question: string): Promise<string> {
  const context = await getVisionContext();
  const prompt = question.trim() || 'Please solve or explain the task shown in this photo.';
  const result = await context.completion({
    messages: [
      { role: 'system', content: 'You are NepGPT, an accurate educational assistant running fully offline on the user’s phone. Inspect the image carefully. Solve the actual question, not a guessed question. For maths and science, explain the method step by step and check the result. For diagrams, charts and tables, describe the relevant visual evidence before reasoning. If any text or visual detail is unreadable, say exactly what is unclear and ask for a clearer crop instead of inventing it. Answer in the same language as the question when possible, preserving Nepali, Hindi, English and Japanese scripts.' },
      { role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: imageUri } }] },
    ],
    n_predict: 768,
    temperature: 0.2,
    top_p: 0.85,
  });
  const answer = result.text?.trim();
  if (!answer) throw new Error('The offline vision model did not return an answer. Try a clearer photo or a shorter question.');
  return `${answer}\n\n— Answered locally on this device; no AI API credits used.`;
}


export async function answerTextWithOfflineVision(question: string): Promise<string> {
  const context = await getVisionContext();
  const result = await context.completion({
    messages: [
      { role: 'system', content: 'You are NepGPT, an accurate assistant running fully offline on the user’s phone. Answer clearly and carefully. For maths and science, show the steps and check the result. If uncertain, say so. Answer in the same language as the user when possible, preserving Nepali, Hindi, English and Japanese scripts.' },
      { role: 'user', content: question.trim() },
    ],
    n_predict: 768,
    temperature: 0.2,
    top_p: 0.85,
  });
  const answer = result.text?.trim();
  if (!answer) throw new Error('The offline model did not return an answer. Try a shorter question.');
  return `${answer}\n\n— Answered locally on this device; no AI API credits used.`;
}

export const OFFLINE_VISION_MODEL_SIZE_LABEL = 'about 1.6 GB';
