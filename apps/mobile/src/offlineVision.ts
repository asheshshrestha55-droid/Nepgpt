import { initLlama } from 'llama.rn';
import * as FileSystem from 'expo-file-system';
import { formatOfflineKnowledgeContext } from './offlineKnowledge';

const MODEL_DIRECTORY = `${FileSystem.documentDirectory}offline-models/qwen3-vl-2b/`;
const MODEL_FILE = 'Qwen3VL-2B-Instruct-Q4_K_M.gguf';
const PROJECTOR_FILE = 'mmproj-Qwen3VL-2B-Instruct-Q8_0.gguf';
const MODEL_URL = 'https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF/resolve/main/Qwen3VL-2B-Instruct-Q4_K_M.gguf?download=true';
const PROJECTOR_URL = 'https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF/resolve/main/mmproj-Qwen3VL-2B-Instruct-Q8_0.gguf?download=true';
const MODEL_MIN_BYTES = 1_000_000_000;
const PROJECTOR_MIN_BYTES = 400_000_000;
const TOTAL_ESTIMATED_BYTES = 1_550_000_000;
const DOWNLOAD_TIMEOUT_MS = 20 * 60 * 1000;
const INITIALIZATION_TIMEOUT_MS = 120_000;
const GENERATION_TIMEOUT_MS = 180_000;

type ProgressCallback = (progress: number) => void;
type GenerationProgress = (generatedTokens: number) => void;
export type OfflineHistoryMessage = { role: 'user' | 'assistant'; content: string };
type LocalLlamaContext = Awaited<ReturnType<typeof initLlama>>;

let activeContext: LocalLlamaContext | null = null;
let multimodalReady = false;
let contextInitialization: Promise<LocalLlamaContext> | null = null;

function paths() {
  return { model: `${MODEL_DIRECTORY}${MODEL_FILE}`, projector: `${MODEL_DIRECTORY}${PROJECTOR_FILE}` };
}

function fileSize(info: FileSystem.FileInfo): number {
  return info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;
}

export async function getOfflineVisionModelStatus(): Promise<{ ready: boolean; downloadedBytes: number; modelBytes: number; projectorBytes: number }> {
  const files = paths();
  const [model, projector] = await Promise.all([FileSystem.getInfoAsync(files.model), FileSystem.getInfoAsync(files.projector)]);
  const modelBytes = fileSize(model);
  const projectorBytes = fileSize(projector);
  return {
    ready: modelBytes >= MODEL_MIN_BYTES && projectorBytes >= PROJECTOR_MIN_BYTES,
    downloadedBytes: modelBytes + projectorBytes,
    modelBytes,
    projectorBytes,
  };
}

async function downloadModelPart(url: string, destination: string, minimumBytes: number, alreadyDownloaded: number, onProgress: ProgressCallback): Promise<void> {
  const existing = await FileSystem.getInfoAsync(destination);
  if (fileSize(existing) >= minimumBytes) {
    onProgress(alreadyDownloaded + fileSize(existing));
    return;
  }
  if (existing.exists) await FileSystem.deleteAsync(destination, { idempotent: true });
  const temporaryPath = `${destination}.partial`;
  await FileSystem.deleteAsync(temporaryPath, { idempotent: true });
  const task = FileSystem.createDownloadResumable(url, temporaryPath, {}, (event) => {
    onProgress(alreadyDownloaded + event.totalBytesWritten);
  });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const download = task.downloadAsync();
    const result = await Promise.race([
      download,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          void task.pauseAsync().catch(() => {});
          reject(new Error('The offline model download stalled for too long. Check your connection and retry; completed model files will be kept.'));
        }, DOWNLOAD_TIMEOUT_MS);
      }),
    ]);
    if (!result || result.status < 200 || result.status >= 300) {
      throw new Error(`The model download failed (HTTP ${result?.status ?? 'no response'}).`);
    }
    const info = await FileSystem.getInfoAsync(temporaryPath);
    if (fileSize(info) < minimumBytes) {
      throw new Error('The downloaded model file is incomplete. Please retry the download.');
    }
    await FileSystem.deleteAsync(destination, { idempotent: true });
    await FileSystem.moveAsync({ from: temporaryPath, to: destination });
  } catch (error) {
    await task.pauseAsync().catch(() => {});
    await FileSystem.deleteAsync(temporaryPath, { idempotent: true }).catch(() => {});
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export async function downloadOfflineVisionModel(onProgress: ProgressCallback): Promise<void> {
  const available = await FileSystem.getFreeDiskStorageAsync();
  if (available < 2_000_000_000) {
    throw new Error('Please free at least 2 GB of phone storage before downloading the offline AI model.');
  }
  await FileSystem.makeDirectoryAsync(MODEL_DIRECTORY, { intermediates: true });
  const files = paths();
  await downloadModelPart(MODEL_URL, files.model, MODEL_MIN_BYTES, 0, onProgress);
  const modelBytes = fileSize(await FileSystem.getInfoAsync(files.model));
  await downloadModelPart(PROJECTOR_URL, files.projector, PROJECTOR_MIN_BYTES, modelBytes, onProgress);
  const finalStatus = await getOfflineVisionModelStatus();
  if (!finalStatus.ready) {
    throw new Error('Offline model verification failed. The files are incomplete; please retry the download.');
  }
  onProgress(TOTAL_ESTIMATED_BYTES);
}

function nativeErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  if (error && typeof error === 'object') {
    const value = error as Record<string, unknown>;
    for (const key of ['message', 'what', 'details', 'code']) {
      if (typeof value[key] === 'string' && value[key]) return value[key] as string;
    }
    try { return JSON.stringify(error); } catch { /* use fallback below */ }
  }
  return 'Unknown native runtime error';
}

async function initializeLocalContext(withVision: boolean): Promise<LocalLlamaContext> {
  const files = paths();
  const status = await getOfflineVisionModelStatus();
  if (status.modelBytes < MODEL_MIN_BYTES) {
    throw new Error('The offline text model is not fully installed. Connect to the internet and download it first.');
  }
  if (withVision && status.projectorBytes < PROJECTOR_MIN_BYTES) {
    throw new Error('The offline image model is not fully installed. Download the complete offline model first.');
  }

  let stage = 'loading the text model';
  let context: LocalLlamaContext | null = null;
  const initialization = initLlama({
    model: files.model,
    n_ctx: 2048,
    n_batch: 64,
    n_gpu_layers: 0,
    ctx_shift: false,
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    context = await Promise.race([
      initialization,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('The offline model took longer than 2 minutes to load. This phone may not have enough free memory; close other apps and retry.')), INITIALIZATION_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    void initialization.then((lateContext) => lateContext.release().catch(() => {})).catch(() => {});
    throw new Error(`Offline ${withVision ? 'image' : 'text'} model failed while ${stage}: ${nativeErrorMessage(error)}`);
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (!withVision) return context;

  try {
    stage = 'initializing image understanding';
    let multimodalTimer: ReturnType<typeof setTimeout> | undefined;
    const initialized = await Promise.race([
      context.initMultimodal({ path: files.projector, use_gpu: false }),
      new Promise<never>((_, reject) => {
        multimodalTimer = setTimeout(() => reject(new Error('The image model setup took longer than 90 seconds. Close other apps and retry.')), 90_000);
      }),
    ]).finally(() => { if (multimodalTimer) clearTimeout(multimodalTimer); });
    if (!initialized || !(await context.isMultimodalEnabled())) {
      throw new Error('The native runtime could not initialize the image projector.');
    }
    stage = 'checking image support';
    const support = await context.getMultimodalSupport();
    if (!support.vision) throw new Error('The installed model does not expose image understanding on this device.');
    return context;
  } catch (error) {
    await context.release().catch(() => {});
    throw new Error(`Offline image model failed while ${stage}: ${nativeErrorMessage(error)}`);
  }
}

async function getTextContext(): Promise<LocalLlamaContext> {
  if (activeContext) return activeContext;
  if (contextInitialization) return contextInitialization;

  const initialization = initializeLocalContext(false);
  contextInitialization = initialization;
  try {
    const context = await initialization;
    activeContext = context;
    multimodalReady = false;
    return context;
  } finally {
    if (contextInitialization === initialization) contextInitialization = null;
  }
}

async function getVisionContext(): Promise<LocalLlamaContext> {
  if (activeContext && multimodalReady) return activeContext;
  if (contextInitialization) {
    await contextInitialization.catch(() => {});
    if (activeContext && multimodalReady) return activeContext;
  }
  if (contextInitialization) return contextInitialization;

  // Text chat uses a lighter context without the large image projector.
  // Release it before enabling vision to avoid holding two model copies in RAM.
  if (activeContext) {
    const previous = activeContext;
    activeContext = null;
    multimodalReady = false;
    await previous.release().catch(() => {});
  }

  const initialization = initializeLocalContext(true);
  contextInitialization = initialization;
  try {
    const context = await initialization;
    activeContext = context;
    multimodalReady = true;
    return context;
  } finally {
    if (contextInitialization === initialization) contextInitialization = null;
  }
}

async function runLocalCompletion(
  context: LocalLlamaContext,
  params: Parameters<LocalLlamaContext['completion']>[0],
  onProgress?: GenerationProgress,
): Promise<string> {
  let generatedTokens = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const generation = context.completion(params, (data) => {
    if (data.token) {
      generatedTokens += 1;
      onProgress?.(generatedTokens);
    }
  });
  try {
    const result = await Promise.race([
      generation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Offline AI stopped responding after 3 minutes. I stopped the local generation so you can retry; no internet or AI credits were used.')), GENERATION_TIMEOUT_MS);
      }),
    ]);
    const answer = result.text?.trim();
    if (!answer) throw new Error('Offline AI finished without an answer. Try a shorter question.');
    return answer;
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unknown local model error';
    await context.stopCompletion().catch(() => {});
    if (activeContext === context) {
      activeContext = null;
      multimodalReady = false;
    }
    await context.release().catch(() => {});
    throw new Error(detail);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const STOP_WORDS = ['</s>', '<|end|>', '<|eot_id|>', '<|end_of_text|>', '<|im_end|>', '<|end_of_turn|>', '<|endoftext|>'];

export async function answerPhotoWithOfflineVision(imageUri: string, question: string, onProgress?: GenerationProgress, history: OfflineHistoryMessage[] = []): Promise<string> {
  const context = await getVisionContext();
  const prompt = question.trim() || 'Please solve or explain the task shown in this photo.';
  const recentHistory = history.slice(-4).map((message) => ({
    role: message.role,
    content: message.content.slice(-600),
  }));
  const answer = await runLocalCompletion(context, {
    messages: [
      {
        role: 'system',
        content: 'You are NepGPT, an accurate educational assistant running fully offline on the user’s phone. Inspect the image carefully. Solve the actual question, not a guessed question. For maths and science, explain the method step by step and check the result. For diagrams, charts and tables, describe the relevant visual evidence before reasoning. If any text or visual detail is unreadable, say exactly what is unclear and ask for a clearer crop instead of inventing it. Answer in the same language as the question when possible, preserving Nepali, Hindi, English and Japanese scripts. Be direct and do not reveal private chain-of-thought.',
      },
      ...recentHistory,
      { role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: imageUri } }] },
    ],
    n_predict: 512,
    temperature: 0.2,
    top_p: 0.85,
    enable_thinking: false,
    stop: STOP_WORDS,
  }, onProgress);
  return `${answer}\n\n— Answered locally on this device; no AI API credits used.`;
}

export async function answerTextWithOfflineVision(question: string, onProgress?: GenerationProgress, history: OfflineHistoryMessage[] = []): Promise<string> {
  const context = await getTextContext();
  const recentHistory = history.slice(-4).map((message) => ({
    role: message.role,
    content: message.content.slice(-600),
  }));
  const knowledgeContext = formatOfflineKnowledgeContext(question);
  const answer = await runLocalCompletion(context, {
    messages: [
      {
        role: 'system',
        content: `You are NepGPT, an accurate assistant running fully offline on the user’s phone. Answer clearly and carefully. For maths and science, show concise steps and check the result. If uncertain, say so. Answer in the same language as the user when possible, preserving Nepali, Hindi, English and Japanese scripts. Do not reveal private chain-of-thought.${knowledgeContext ? `\n\n${knowledgeContext}` : ''}`,
      },
      ...recentHistory,
      { role: 'user', content: question.trim() },
    ],
    n_predict: 384,
    temperature: 0.2,
    top_p: 0.85,
    enable_thinking: false,
    stop: STOP_WORDS,
  }, onProgress);
  return `${answer}\n\n— Answered locally on this device; no AI API credits used.`;
}

export const OFFLINE_VISION_MODEL_SIZE_LABEL = 'about 1.6 GB';
