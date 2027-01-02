import { displayName } from './display';
import { CustomSpace, spaceFor } from '../spaces/spaces';
import { profileDetails } from './cardMarkdown';
import { Card, Folder, Person } from './types';

const compact = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, '');

function matches(text: string, query: string): boolean {
  const haystack = text.toLowerCase();
  const words = query.trim().toLowerCase().split(/\s+/);
  if (words.length === 0 || words[0] === '') return true;
  const compactText = compact(haystack);
  return words.every((word) =>
    haystack.includes(word) || (compact(word).length >= 4 && compactText.includes(compact(word))),
  );
}

// The title phase is immediate, so the list responds as the person types.
export function searchDocumentTitles(cards: readonly Card[], query: string): Card[] {
  return cards.filter((card) => matches(displayName(card), query) ||
    (card.paymentCard !== undefined && card.paymentCard.number.slice(-4).includes(query.trim())));
}

export function scannedText(card: Card): string {
  const text = card.readText;
  if (!text || text.sensitive || card.paymentCard || card.profile) return '';
  return (card.pdf && text.pages?.length === card.pdf.pageCount
    ? text.pages : [text.front, card.hasBack ? text.back : '']).join('\n');
}

// Only values belong in search. Formatting, field labels and storage IDs stay out.
export async function searchDocumentDetails(
  cards: readonly Card[], folders: readonly Folder[], query: string, titleIds: ReadonlySet<string>,
  people: readonly Person[] = [], spaces: readonly CustomSpace[] = [],
): Promise<Card[]> {
  await Promise.resolve();
  return cards.filter((card) => {
    if (titleIds.has(card.id)) return false;
    const payment = card.paymentCard;
    return matches([
      card.name, ...card.tags, card.expiresOn, spaceFor(card.spaceId, spaces).name,
      folders.find((folder) => folder.id === card.folderId)?.name,
      people.find((person) => person.id === card.personId)?.name,
      ...(card.profile ? profileDetails(card.profile).map(([, value]) => value) : []),
      payment?.network, payment?.bank, payment?.currency, payment?.cardholder, payment?.number.slice(-4),
      scannedText(card),
    ].filter(Boolean).join(' '), query);
  });
}
