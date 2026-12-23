import { requireOptionalNativeModule } from 'expo';
import { displayName } from '../cards/display';
import { expiryStatus } from '../cards/expiry';
import { isExpiringSoon, sortCards, splitPinned } from '../cards/listing';
import { CardStore } from '../cards/cardStore';
import { Card } from '../cards/types';
import { MAX_WIDGET_CARDS } from '../config';
import { strings } from '../strings';
import { formatDate, fromIsoDate } from '../time/dates';

// The Android home screen widget (modules/home-widget). On iOS, and in builds before it, nothing.
const native = requireOptionalNativeModule<{
  update(json: string): void;
  isHomePinSupported?(): boolean;
  requestHomePin?(): Promise<boolean>;
}>('HomeWidget');

export function isHomePinSupported(): boolean {
  return native?.isHomePinSupported?.() ?? false;
}

export async function requestHomePin(): Promise<boolean> {
  return await native?.requestHomePin?.() ?? false;
}

export interface WidgetCard {
  id: string;
  name: string;
  note: string; // the first tag ('' without one), or the expiry date once it's close
  blur: boolean;
  warn: boolean; // expired or due soon: the note is shown in the danger colour
}

export interface WidgetState {
  locked: boolean;
  cards: WidgetCard[];
}

// The home-screen grid shows pinned documents. The native widget reads the lock state separately
// when the host is the keyguard. Dates are written out because updates happen when the app runs.
export function planWidget(cards: Card[], appLock: boolean, now: Date): WidgetState {
  return {
    locked: appLock,
    cards: splitPinned(sortCards(cards))
      .pinned.slice(0, MAX_WIDGET_CARDS)
      .map((card) => {
        const warn = isExpiringSoon(card, now);
        const date = card.expiresOn ? formatDate(fromIsoDate(card.expiresOn).getTime()) : '';
        const expired = expiryStatus(card, now).kind === 'expired';
        const note = !warn ? (card.tags[0] ?? '') : expired ? strings.widget.expired(date) : strings.card.expiresOn(date);
        return { id: card.id, name: displayName(card), note, warn, blur: card.blurPreview };
      }),
  };
}

export async function syncWidget(cards: Card[], appLock: boolean, store: CardStore, signal: AbortSignal): Promise<void> {
  if (!native) return;
  const state = planWidget(cards, appLock, new Date());
  const withImages = await Promise.all(state.cards.map(async (card) => ({
    ...card,
    thumbnail: await store.loadImage(card.id, 'thumb').catch(() => null),
  })));
  if (!signal.aborted) native.update(JSON.stringify({ ...state, cards: withImages }));
}
