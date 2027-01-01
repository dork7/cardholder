import { NAME_MAX_LENGTH } from '../config';
import { normalizeDigits, printedDateToIso } from './printedDate';
import { Mrz } from './mrz';
import { Guess, OcrLine } from './types';

// Rules, not a model: every suggestion here can be traced to text printed on the card.
// The card's name is what the user would call it ("Emirates ID", "Daman"), not the holder's name.

// Emirates ID number: 784-YYYY-NNNNNNN-C.
export const EMIRATES_ID = /\b784[- ]?\d{4}[- ]?\d{7}[- ]?\d\b/;

// A UAE birth certificate prints no title in its text: it is known by its registration number
// ("AD/BTH-NC/…") or by naming the father and mother beside a date of birth.
export function isBirthCertificate(text: string): boolean {
  if (/birth\s*certificate|شهادة\s*(ال)?ميلاد|\/BTH-/i.test(text)) return true;
  return /اسم\s*الاب|father'?s?\s*name/i.test(text) && /اسم\s*الام|mother'?s?\s*name/i.test(text) && /تاريخ\s*الولادة|date\s*of\s*birth/i.test(text);
}

const EXPIRY_LABEL = /expir|\bexp\b|\bexp\.|valid\s*(until|till|thru|through|to)|good\s*thru|تاريخ\s*الانتهاء|ينتهي/i;
// A vehicle licence's "Ins. Exp." is when its insurance ends, not the licence.
const NOT_EXPIRY_LABEL = /birth|\bdob\b|issue|issued|\bins\b|insurance|الميلاد|الإصدار|التأمين/i;
// Dates as cards print them; printedDateToIso decides whether a match is real.
const DATE = /\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/. ]\d{1,2}[-/. ](?:\d{4}|\d{2})|\d{1,2}[-/. ][A-Za-z]{3,9}[-/. ,]+\d{4}|\d{1,2}[-/.](?:\d{4}|\d{2})/g;

function datesIn(text: string): string[] {
  const found: string[] = [];
  for (const m of normalizeDigits(text).matchAll(DATE)) {
    const iso = printedDateToIso(m[0]);
    if (iso) found.push(iso);
  }
  return found;
}

const latest = (dates: string[]) => [...dates].sort().at(-1);

// Most of the shorter line lies within the other's height.
function sameRow(a: OcrLine, b: OcrLine): boolean {
  const overlap = Math.min(a.box.y + a.box.height, b.box.y + b.box.height) - Math.max(a.box.y, b.box.y);
  return overlap >= 0.5 * Math.min(a.box.height, b.box.height);
}

const horizontalGap = (a: OcrLine, b: OcrLine) =>
  Math.max(0, b.box.x - (a.box.x + a.box.width), a.box.x - (b.box.x + b.box.width));

// A form-style card (e.g. a vehicle licence) prints the value beside its label, and OCR reads the
// two as separate lines. Other dates can share the row ("Reg. Date" further along), so the
// nearest one is the label's.
function datesBeside(label: OcrLine, lines: OcrLine[]): string[] {
  const beside = lines
    .filter((l) => l !== label && sameRow(label, l) && datesIn(l.text).length > 0)
    .sort((a, b) => horizontalGap(label, a) - horizontalGap(label, b));
  return beside.length > 0 ? datesIn(beside[0].text) : [];
}

export function extractExpiry(lines: OcrLine[], mrz: Mrz | null, today: string): Guess<string> | undefined {
  if (mrz?.expiresOn) return { value: mrz.expiresOn, confidence: 0.95 };

  // A date on a labelled line, beside its label, or on the line just below it. A labelled date is
  // taken even if it has passed: an expired card should say so.
  const labelled: string[] = [];
  lines.forEach((line, i) => {
    if (!EXPIRY_LABEL.test(line.text) || NOT_EXPIRY_LABEL.test(line.text)) return;
    const here = datesIn(line.text);
    const beside = here.length > 0 ? here : datesBeside(line, lines);
    labelled.push(...(beside.length > 0 ? beside : datesIn(lines[i + 1]?.text ?? '')));
  });
  const fromLabel = latest(labelled);
  if (fromLabel) return { value: fromLabel, confidence: 0.85 };

  // No label: the latest date still in the future. Birth and issue dates are in the past, so this
  // usually lands on the expiry, but it is a weaker guess. Dates on or beside another label's line
  // ("Ins. Exp.") are that label's.
  const notExpiry = lines.filter((l) => NOT_EXPIRY_LABEL.test(l.text));
  const future = lines
    .filter((l) => !notExpiry.some((label) => label === l || sameRow(label, l)))
    .flatMap((l) => datesIn(l.text))
    .filter((d) => d >= today);
  const guess = latest(future);
  return guess ? { value: guess, confidence: 0.6 } : undefined;
}

// Words that label a value or describe the card in general, so they are never its name.
const LABEL = /\b(name|member|holder|expiry|expires|valid|date|no\.?|number|policy|nationality|sex|gender|birth|issue|signature|card\s*no|id\s*no)\b|[:#]/i;
const GENERIC = new Set([
  'united arab emirates',
  'الإمارات العربية المتحدة',
  'card',
  'member',
  'membership',
  'membership card',
  'member card',
  'insurance card',
  'health insurance card',
  'identity card',
  'resident identity card',
]);

// Words printed in capitals that stay in capitals when a name is title-cased ("National ID", not "Id").
const ACRONYMS = new Set(['ID', 'UAE', 'USA', 'US', 'UK', 'EU', 'NHS', 'DMV', 'VAT', 'TIN', 'SSN', 'NI', 'PR', 'HR', 'ATM', 'IBAN', 'NFC', 'QR', 'AAA', 'RTA', 'DHA', 'ICA']);

function titleCase(s: string): string {
  if (s !== s.toUpperCase()) return tidyDashes(s); // already mixed case: keep the brand's own casing
  return tidyDashes(s
    .toLowerCase()
    .replace(/(^|[\s\-–—'’&/])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase())
    .replace(/\p{L}+/gu, (word) => ACRONYMS.has(word.toUpperCase()) ? word.toUpperCase() : word));
}

// A dash with a space on one side only ("ID- BACK", "ID –Back") is a separator: space both sides.
// A dash between letters with no spaces ("Co-op") is a hyphen and stays as it is.
function tidyDashes(s: string): string {
  return s.replace(/\s*([-–—])\s+|\s+([-–—])\s*/g, (_, a?: string, b?: string) => ` ${a ?? b} `).replace(/\s{2,}/g, ' ');
}

// A name is a few words; a longer line, or one ending like a sentence, is a printed notice
// ("Any change to this certificate voids it.").
const TITLE_MAX_WORDS = 5;

function looksLikeTitle(text: string): boolean {
  const t = text.trim();
  if (t.length < 3 || [...t].length > NAME_MAX_LENGTH || t.includes('<')) return false;
  if (/[.!?؟]$/.test(t) || t.split(/\s+/).length > TITLE_MAX_WORDS) return false;
  if (LABEL.test(t) || GENERIC.has(t.toLowerCase())) return false;
  const letters = (t.match(/\p{L}/gu) ?? []).length;
  return letters >= 3 && letters / t.replace(/\s/g, '').length >= 0.6 && datesIn(t).length === 0;
}

export function extractName(lines: OcrLine[], mrz: Mrz | null): Guess<string> | undefined {
  const text = lines.map((l) => l.text).join('\n');
  const upper = text.toUpperCase();
  if (EMIRATES_ID.test(normalizeDigits(text)) || (upper.includes('UNITED ARAB EMIRATES') && /IDENTITY\s*CARD/.test(upper))) {
    return { value: 'Emirates ID', confidence: 0.9 };
  }
  if (mrz?.format === 'td3') return { value: 'Passport', confidence: 0.85 };
  if (/VEHICLE\s*LICEN[CS]E/.test(upper) || /رخصة\s*مركبة/.test(text)) return { value: 'Vehicle License', confidence: 0.85 };
  if (isBirthCertificate(text)) return { value: 'Birth Certificate', confidence: 0.85 };

  // Otherwise the most prominent line of words: the issuer's or brand's name is usually printed
  // largest, near the top.
  const candidates = lines.filter((l) => looksLikeTitle(l.text));
  if (candidates.length === 0) return undefined;
  const prominence = (l: OcrLine) => l.box.height * (l.box.y < 0.4 ? 1.5 : 1);
  const best = candidates.reduce((a, b) => (prominence(b) > prominence(a) ? b : a));
  return { value: titleCase(best.text.trim()), confidence: 0.6 };
}
