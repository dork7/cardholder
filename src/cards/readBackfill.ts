import { paymentNumber } from '../analysis/paymentCard';
import { fieldsOf } from './batch';
import { CardStore } from './cardStore';
import { Card, CardText, PdfDocument } from './types';
import { SENSITIVE_TEXT } from './validate';

// An empty string is a blank side. null suppresses the entire document.
export type ReadPhoto = (jpegBase64: string) => Promise<string | null>;
export type ReadPdfPages = (pdf: PdfDocument, read: (jpegBase64: string) => Promise<string>, onPage: (index: number, text: string) => Promise<void>,
  cancelled: () => boolean) => Promise<void>;

const readPdfPagesOnDevice: ReadPdfPages = async (...args) => {
  const { readPdfTextPages } = await import('../images/pdf');
  await readPdfTextPages(...args);
};

const pdfReads = new WeakMap<CardStore, Map<string, Promise<boolean>>>();

// Reads a card's text again from its saved photos or every PDF page and
// saves it, which is what its Details (.md) are made from. Returns false when the card was edited or
// deleted while it was being read: the user's change wins, nothing is written.
export async function rereadCard(store: CardStore, card: Card, read: ReadPhoto,
  readPdfPages: ReadPdfPages = readPdfPagesOnDevice, cancelled: () => boolean = () => false): Promise<boolean> {
  if (card.paymentCard) return false; // payment OCR can contain a CVV or full number
  if (cancelled()) return false;
  if (!card.pdf) {
    // A document a payment number was seen on is never read again.
    const keep = !!card.readText?.sensitive;
    const front = keep ? null : await store.loadImage(card.id, 'front');
    const back = !keep && card.hasBack ? await store.loadImage(card.id, 'back') : null;
    const frontText = front ? await read(front) : '';
    const backText = back && frontText !== null ? await read(back) : '';
    const readText = keep || frontText === null || backText === null
      ? SENSITIVE_TEXT : { front: frontText, back: backText };
    const fresh = await store.get(card.id);
    if (cancelled() || !fresh || fresh.updatedAt !== card.updatedAt) return false;
    await store.update(card.id, { ...fieldsOf(fresh), readText });
    return true;
  }

  // Startup backfill, import, and Recreate .md can request the same PDF revision.
  const active = pdfReads.get(store) ?? new Map<string, Promise<boolean>>();
  pdfReads.set(store, active);
  const key = `${card.id}:${card.updatedAt}`;
  const existing = active.get(key);
  if (existing) return existing;
  const job = rereadPdf(store, card, card.pdf, read, readPdfPages, cancelled);
  active.set(key, job);
  try {
    return await job;
  } finally {
    active.delete(key);
  }
}

async function rereadPdf(store: CardStore, card: Card, pdf: NonNullable<Card['pdf']>, read: ReadPhoto,
  readPdfPages: ReadPdfPages, cancelled: () => boolean): Promise<boolean> {
  if (!await store.isCurrent(card) || cancelled()) return false;
  const pdfBase64 = await store.loadPdf(card.id);
  if (!pdfBase64 || cancelled()) return false;
  const pages: string[] = [];
  let stale = false;
  // Suppression found when the document was saved (e.g. on its rendered cover) outlives an
  // embedded text layer that doesn't show the number.
  let sensitive = !!card.readText?.sensitive;
  await readPdfPages({ ...pdf, pdfBase64 }, async (image) => {
    const text = await read(image);
    if (text === null) sensitive = true;
    return text ?? '';
  }, async (index, text) => {
    // PDFs may supply embedded text without calling the photo reader.
    if (paymentNumber([{ text }])) sensitive = true;
    pages[index] = text;
    stale = !await store.isCurrent(card);
  }, () => stale || cancelled());
  if (stale || cancelled() || pages.length !== pdf.pageCount) return false;
  const readText: CardText = sensitive ? { ...SENSITIVE_TEXT, pages: pages.fill('') }
    : { front: pages[pdf.coverPage] ?? '', back: card.hasBack ? pages[1] ?? '' : '', pages };
  return store.saveReadTextIfCurrent(card, readText, cancelled);
}

// New PDFs become searchable without waiting for the next app launch. This runs after the encrypted
// document is saved, and refreshes Home only if the document was still current when reading finished.
export async function indexPdfAfterSave(store: CardStore, card: Card, read: ReadPhoto,
  refresh: () => Promise<unknown>, readPdfPages?: ReadPdfPages): Promise<void> {
  if (card.pdf && await rereadCard(store, card, read, readPdfPages)) await refresh();
}

// "Recreate .md" on several documents picked in the Documents list: each is read on its own, so one failure
// doesn't stop the rest. Returns how many failed.
export async function rereadCards(
  store: CardStore,
  cards: readonly Card[],
  read: ReadPhoto,
  onEach?: (done: number) => void,
  readPdfPages?: ReadPdfPages,
): Promise<number> {
  let failed = 0;
  for (const [i, card] of cards.entries()) {
    try {
      if (!(await rereadCard(store, card, read, readPdfPages))) failed++;
    } catch (e) {
      console.warn('Reading a document again failed', e);
      failed++;
    }
    onEach?.(i + 1);
  }
  return failed;
}

// Cards saved before Doc Keeper kept the text read off them can't be found by it. Each is read once,
// in the background after the app opens, from its saved photos. Returns how many cards were updated.
export async function readUnreadCards(store: CardStore, read: ReadPhoto, readPdfPages?: ReadPdfPages,
  onProgress?: (done: number, total: number) => void, cancelled: () => boolean = () => false): Promise<number> {
  let updated = 0;
  const pending = (await store.list()).filter((card) =>
    !card.paymentCard && (card.readText === null || (card.pdf && card.readText.pages?.length !== card.pdf.pageCount)));
  if (pending.length > 0) onProgress?.(0, pending.length);
  for (const [index, card] of pending.entries()) {
    if (cancelled()) break;
    try {
      // Reading takes a while; if the user edited the card meanwhile, leave it for the next launch
      // rather than write over their change.
      if (await rereadCard(store, card, read, readPdfPages, cancelled)) updated++;
    } catch (e) {
      console.warn('Reading a saved card failed', e);
    }
    if (!cancelled()) onProgress?.(index + 1, pending.length);
  }
  return updated;
}
