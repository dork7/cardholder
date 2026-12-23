import { toIsoDate } from '../time/dates';
import { analyzeText } from './analyze';
import { canReadText, cardTextRecognizer } from './recognizer';

export { canReadText };

// null means the entire document must be excluded from OCR, including its other side.
export async function readPhotoText(jpegBase64: string): Promise<string | null> {
  const analysis = analyzeText(await cardTextRecognizer.recognize(jpegBase64), toIsoDate(new Date()));
  return analysis.paymentCard ? null : analysis.text ?? '';
}
