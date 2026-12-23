import MlkitOcr, { type DetectorType } from 'rn-mlkit-ocr';
import { solveOfflinePhotoQuestion } from './offlinePhotoSolver';

const OCR_SCRIPTS: DetectorType[] = ['latin', 'devanagari', 'japanese'];

export async function recognizePhotoOffline(uri: string): Promise<string> {
  let installed: DetectorType[] = ['latin'];
  try {
    installed = await MlkitOcr.getAvailableLanguages();
  } catch {
    // Keep Latin as a safe fallback if the native module cannot list its models.
  }

  const scripts = OCR_SCRIPTS.filter((script) => installed.includes(script));
  const recognized: string[] = [];

  for (const script of scripts) {
    try {
      const result = await MlkitOcr.recognizeText(uri, script);
      const value = result.text?.trim();
      if (value && !recognized.some((existing) => existing === value)) recognized.push(value);
    } catch {
      // A failed script detector should not prevent the other offline detectors from running.
    }
  }

  return recognized.join('\n\n').trim();
}

export { solveOfflinePhotoQuestion };
