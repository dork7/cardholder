import { OcrLine, Guess } from './types';

export interface PaymentCardDetails {
  number: string;
  network?: string;
  cardholder?: string;
  bank?: string;
  currency?: string;
}

// Legacy records included these fields even when their values were blank.
export function hasLegacyPaymentFields(card: Partial<PaymentCardDetails>): boolean {
  return [card.cardholder, card.bank, card.currency, card.network].some((field) => typeof field === 'string');
}

export function paymentEnding(number: string): string {
  return `•••• ${number.slice(-4)}`;
}

// Build an allowlisted record at every storage boundary; an imported object cannot add a CVV.
export function cleanPaymentCard(value: unknown): PaymentCardDetails | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const input = value as Record<string, unknown>;
  const number = typeof input.number === 'string' ? digitsOnly(input.number) : '';
  if (!luhnValid(number)) return undefined;
  // Number-only captures stay number-only across saves and backup restores.
  if (!hasLegacyPaymentFields(input)) return { number };
  const field = (key: string, max: number) => typeof input[key] === 'string' ? input[key].trim().slice(0, max) : '';
  return { number, network: cardNetwork(number) ?? '', cardholder: field('cardholder', 60), bank: field('bank', 60), currency: field('currency', 12) };
}

export const digitsOnly = (value: string) => value.replace(/[\s-]/g, '');

export function luhnValid(number: string): boolean {
  if (!/^\d{13,19}$/.test(number)) return false;
  let sum = 0;
  for (let i = number.length - 1, double = false; i >= 0; i--, double = !double) {
    let digit = Number(number[i]);
    if (double) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
    sum += digit;
  }
  return sum % 10 === 0;
}

export function cardNetwork(number: string): string | undefined {
  const firstTwo = Number(number.slice(0, 2));
  const firstFour = Number(number.slice(0, 4));
  if (number.startsWith('4')) return 'Visa';
  if (firstTwo >= 51 && firstTwo <= 55 || firstFour >= 2221 && firstFour <= 2720) return 'Mastercard';
  if (firstTwo === 34 || firstTwo === 37) return 'American Express';
  if (number.startsWith('6011') || number.startsWith('65')) return 'Discover';
  if (number.startsWith('35')) return 'JCB';
  if (number.startsWith('62')) return 'UnionPay';
  return undefined;
}

export function paymentNumber(lines: readonly Pick<OcrLine, 'text'>[]): Guess<string> | undefined {
  for (const line of lines) {
    for (const match of line.text.matchAll(/\d+(?:[ -]\d+)*/g)) {
      const run = match[0];
      const before = line.text[(match.index ?? 0) - 1] ?? '';
      const after = line.text[(match.index ?? 0) + run.length] ?? '';
      if (/[A-Za-z]/.test(before) || /[A-Za-z]/.test(after)) continue;
      const groups = run.trim().split(/[ -]+/);
      const grouped = groups.length === 1 ||
        (groups.length === 3 && groups[0].length === 4 && groups[1].length === 6 && groups[2].length === 5) ||
        (groups.length === 4 && groups.slice(0, 3).every((g) => g.length === 4) && groups[3].length >= 1 && groups[3].length <= 4) ||
        (groups.length === 5 && groups.slice(0, 4).every((g) => g.length === 4) && groups[4].length >= 1 && groups[4].length <= 3);
      if (!grouped) continue;
      // When OCR puts a 3-digit security code after four groups, test the card groups first.
      // A genuine 19-digit number can use the same grouping, so accept it only if the first
      // sixteen fail Luhn and the line has no security-code label.
      const candidates = groups.length === 5 && groups.slice(0, 4).every((g) => g.length === 4) && groups[4].length === 3
        ? [groups.slice(0, 4).join(''), ...(!/\b(?:cvv|cvc|cid|security\s*code)\b/i.test(line.text) ? [groups.join('')] : [])]
        : [groups.join('')];
      for (const number of candidates) {
        if (luhnValid(number)) return { value: number, confidence: 0.98 };
      }
    }
  }
  return undefined;
}

export function paymentTitle(card: Pick<PaymentCardDetails, 'bank' | 'network' | 'currency' | 'number'>): string {
  return [card.bank, card.network, card.currency, card.number.slice(-4)].filter(Boolean).join(' · ');
}

export function maskedNumber(number: string): string {
  const digits = digitsOnly(number);
  if (!digits) return '';
  const hidden = '•'.repeat(Math.max(0, digits.length - 8)).match(/.{1,4}/g)?.join(' ') ?? '';
  return `${digits.slice(0, 4)} ${hidden} ${digits.slice(-4)}`.trim();
}
