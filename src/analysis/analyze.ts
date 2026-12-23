import { toIsoDate } from '../time/dates';
import { classifyCard } from './classify';
import { documentId, documentKey } from './documentKey';
import { detectDocumentType } from './documentType';
import { extractExpiry, extractName } from './fields';
import { findMrz } from './mrz';
import { paymentNumber } from './paymentCard';
import { cardTextRecognizer } from './recognizer';
import { CardAnalysis, Guess, OcrResult } from './types';

// Below this, a field stays empty instead of showing a guess.
export const SUGGEST_THRESHOLD = 0.5;
// Lines OCR itself isn't sure of are noise for the rules. Vision rates its guesses 0.3 (e.g. Arabic
// read with the wrong script), and lines it could read 0.5 or more.
const MIN_LINE_CONFIDENCE = 0.4;
// A slow phone shouldn't leave the form waiting; the user can always type.
const TIMEOUT_MS = 10_000;

const keep = <T>(g: Guess<T> | undefined) => (g && g.confidence >= SUGGEST_THRESHOLD ? g : undefined);

function documentKeyOf(text: string, mrz: ReturnType<typeof findMrz>): string | undefined {
  const id = documentId(text, mrz);
  return id ? documentKey(id) : undefined;
}

export function analyzeText(result: OcrResult, today: string): CardAnalysis {
  // Reading order: top to bottom, then left to right within a row.
  const lines = result.lines
    .filter((l) => l.text.trim() !== '' && l.confidence > MIN_LINE_CONFIDENCE)
    .sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  // Payment photos never enter ordinary name, expiry, tag or search-text extraction.
  const number = paymentNumber(lines);
  if (number) return { paymentCard: { number }, text: '' };
  const mrz = findMrz(lines.map((l) => l.text));
  const text = lines.map((l) => l.text).join('\n');
  const safeText = lines.filter((line) => !/\b(?:cvv|cvc|cid|security\s*code)\b/i.test(line.text))
    .map((line) => line.text).join('\n');
  return {
    name: keep(extractName(lines, mrz)),
    expiresOn: keep(extractExpiry(lines, mrz, today)),
    category: keep(classifyCard(text, mrz)),
    documentType: keep(detectDocumentType(text, mrz)),
    documentKey: documentKeyOf(text, mrz),
    text: safeText,
  };
}

// Rejects once `ms` pass.
async function within<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function analyzeImage(
  jpegBase64: string,
  { recognizer = cardTextRecognizer, today = toIsoDate(new Date()), timeoutMs = TIMEOUT_MS } = {},
): Promise<CardAnalysis> {
  return analyzeText(await within(recognizer.recognize(jpegBase64), timeoutMs, 'Card reading timed out'), today);
}
