import { cardNetwork, digitsOnly, luhnValid, paymentTitle, PaymentCardDetails } from '../analysis/paymentCard';
import { documentKey } from '../analysis/documentKey';
import { DEFAULT_REMIND_DAYS, MAX_TAGS, READ_TEXT_MAX_LENGTH, TAG_MAX_LENGTH } from '../config';
import { storedSpaceId } from '../spaces/spaces';
import { Card, CardFields, CardImage, CardText, FrontImage, ImageChanges, NewCardImages, PdfDocument } from './types';
import { FieldError, parseRemindDays, SENSITIVE_TEXT, validateCardFields } from './validate';

export interface EditDraft {
  paymentCard?: PaymentCardDetails;
  spaceId?: CardFields['spaceId'];
  name: string;
  expiresOn: string | null;
  remindDaysBefore: string; // as typed; checked on save
  tags: string[];
  documentKey: string | null;
  personId: string | null;
  readText: CardText | null; // see CardFields; set as each photo is read
  unreadSides: (keyof CardText)[]; // sides with a photo not read yet; saved as unread so it's read later
  newPersonName: string | null; // a person to create on save
  front: FrontImage | null; // newly captured only; for a PDF, its cover page
  back: CardImage | null; // newly captured only
  removeBack: boolean;
  pdf: PdfDocument | null; // newly picked, or the saved one with a different cover page
  removePdf: boolean; // a photo replaced the saved PDF
  blurPreview: boolean;
  vertical: boolean; // set from each new front picture's shape; the user can change it
}

export type SaveError = FieldError | 'front-required';

export type SavePlan =
  | { kind: 'invalid'; errors: SaveError[] }
  | { kind: 'create'; fields: CardFields; images: NewCardImages; newPerson: string | null }
  | { kind: 'update'; id: string; fields: CardFields; changes: ImageChanges; newPerson: string | null };

// Whether the user changed anything that closing the form would lose. The text read off the photos and
// the document key follow from the photos, so they don't count on their own. Every edit replaces only
// the fields it changes, so the rest keep their identity and a plain comparison is enough.
const FOLLOWS_FROM_PHOTOS: (keyof EditDraft)[] = ['readText', 'unreadSides', 'documentKey'];
export function hasChanges(initial: EditDraft, draft: EditDraft): boolean {
  return storedSpaceId(initial.spaceId) !== storedSpaceId(draft.spaceId) ||
    (Object.keys(initial) as (keyof EditDraft)[]).some((k) => k !== 'spaceId' && !FOLLOWS_FROM_PHOTOS.includes(k) && initial[k] !== draft[k]);
}

// The edit form's panels, top to bottom, and which one shows each error, so a Save that fails can
// scroll to the first error instead of leaving it out of sight.
export type FormPanel = 'photos' | 'details' | 'expiry';
const PANEL_ORDER: FormPanel[] = ['photos', 'details', 'expiry'];
const ERROR_PANEL: Record<SaveError, FormPanel> = {
  'bad-card-number': 'details',
  'front-required': 'photos',
  'name-too-long': 'details',
  'bad-tags': 'details',
  'bad-expiry': 'expiry',
  'bad-reminder': 'expiry',
};
export function firstErrorPanel(errors: readonly SaveError[]): FormPanel | undefined {
  return PANEL_ORDER.find((panel) => errors.some((e) => ERROR_PANEL[e] === panel));
}

export function draftFor(card: Card | null): EditDraft {
  return {
    ...(card?.paymentCard && { paymentCard: card.paymentCard }),
    ...(card?.spaceId !== undefined && { spaceId: card.spaceId }),
    name: card?.name ?? '',
    expiresOn: card?.expiresOn ?? null,
    remindDaysBefore: String(card?.remindDaysBefore ?? DEFAULT_REMIND_DAYS),
    tags: card?.tags ?? [],
    documentKey: card?.documentKey ?? null,
    personId: card?.personId ?? null,
    readText: card?.readText ?? null,
    // A card never read is read in full later (readUnreadCards). Only sides that have a photo count,
    // so reading the one photo of a front-only card is enough to save it as read.
    unreadSides: unreadSidesOf(card),
    newPersonName: null,
    front: null,
    back: null,
    removeBack: false,
    pdf: null,
    removePdf: false,
    blurPreview: card?.blurPreview ?? false,
    vertical: card?.vertical ?? false,
  };
}

export function planSave(
  draft: EditDraft,
  ctx: { existing: Card | null },
): SavePlan {
  // The reminder field is hidden without an expiry date, so whatever it holds then can't block a save.
  const hiddenBadReminder = draft.expiresOn === null && parseRemindDays(draft.remindDaysBefore) === null;
  const existingTags = ctx.existing?.tags ?? [];
  const validation = validateCardFields(hiddenBadReminder ? { ...draft, remindDaysBefore: DEFAULT_REMIND_DAYS } : draft, {
    maxTags: Math.max(MAX_TAGS, existingTags.length),
    maxTagLength: Math.max(TAG_MAX_LENGTH, ...existingTags.map((tag) => [...tag].length)),
  });
  const errors: SaveError[] = validation.ok ? [] : [...validation.errors];
  if (!ctx.existing && !draft.front) errors.push('front-required');
  if (!validation.ok || errors.length > 0) return { kind: 'invalid', errors };

  // Text from an older photo is never kept for a new one; a side not read yet leaves the card unread.
  // A document still suppressed stays suppressed: saving before a new picture is read must not hand it
  // to the background reader, which may only see a PDF text layer without the number.
  const unread = draft.unreadSides.length > 0 && !draft.readText?.sensitive;
  const fields = { ...validation.value, folderId: null, readText: unread ? null : validation.value.readText };

  if (ctx.existing) {
    const changes: ImageChanges = {};
    if (draft.front) changes.front = draft.front;
    if (draft.back) changes.back = draft.back;
    else if (draft.removeBack) changes.back = null;
    if (draft.pdf) changes.pdf = draft.pdf;
    else if (draft.removePdf) changes.pdf = null;
    return { kind: 'update', id: ctx.existing.id, fields, changes, newPerson: draft.newPersonName };
  }

  // front is non-null here: a missing front was reported as 'front-required' above.
  return {
    kind: 'create',
    fields,
    images: { front: draft.front as FrontImage, back: draft.back, ...(draft.pdf && { pdf: draft.pdf }) },
    newPerson: draft.newPersonName,
  };
}

// Suggestions from reading the card's photos (src/analysis/). They fill the form, never save it, and
// never overwrite something the user chose.
export const SUGGESTABLE = ['name', 'tags', 'expiresOn'] as const;
export type Suggestable = (typeof SUGGESTABLE)[number];

type Touchable = Suggestable;

export interface FormState {
  draft: EditDraft;
  // Pictures a payment card number was seen on; while any remain, nothing read off the document is kept
  // or suggested. 'pdf' stands for a saved PDF's other pages, cleared only by a new or removed PDF.
  sensitiveSides?: ('front' | 'back' | 'pdf')[];
  paymentSuggested?: boolean;
  paymentTouched?: (keyof PaymentCardDetails)[]; // payment fields explicitly edited in this form
  savedPhotoSides?: ('front' | 'back')[];
  suggested: Partial<Record<Suggestable, number>>; // field → confidence of the suggestion it holds
  touched: Touchable[]; // fields the user set; suggestions leave them alone
  suggestedFrom?: Partial<Record<Suggestable, keyof CardText>>; // the picture each suggestion was read from
}

const BLANK: { [F in Suggestable]: EditDraft[F] } = { name: '', tags: [], expiresOn: null };

export function formFor(card: Card | null): FormState {
  const touched: Touchable[] = card ? ['tags'] : [];
  // Which picture showed the number isn't saved, so every one of them counts.
  const sensitiveSides = card?.readText?.sensitive
    ? card.pdf ? ['front', 'back', 'pdf'] as const : card.hasBack ? ['front', 'back'] as const : ['front'] as const : null;
  return { draft: draftFor(card), suggested: {}, touched, ...(sensitiveSides && { sensitiveSides: [...sensitiveSides] }),
    savedPhotoSides: card ? (card.hasBack ? ['front', 'back'] : ['front']) : [] };
}

const isSuggestable = (key: string): key is Suggestable => (SUGGESTABLE as readonly string[]).includes(key);

// A user edit: marks the field as theirs and drops its "Suggested" tag.
export function editField(state: FormState, patch: Partial<EditDraft>): FormState {
  const fields: Touchable[] = Object.keys(patch).filter(isSuggestable);
  const suggested = { ...state.suggested };
  for (const f of fields) delete suggested[f as Suggestable];
  const touched = [...state.touched, ...fields.filter((f) => !state.touched.includes(f))];
  let draft = { ...state.draft, ...patch };
  if ('pdf' in patch && draft.readText?.pages) {
    const { pages: _pages, ...rest } = draft.readText; // keeps `sensitive`
    draft = { ...draft, readText: rest };
  }
  // A replaced or removed picture takes back what it suggested; the new one is read afresh (#92).
  const suggestedFrom = { ...state.suggestedFrom };
  const replacingPaymentPhoto = !!state.draft.paymentCard && (['front', 'back'] as const).some((side) =>
    side in patch && (state.savedPhotoSides?.includes(side) || !!state.draft[side]));
  if (replacingPaymentPhoto && draft.paymentCard) {
    const previous = draft.paymentCard;
    const paymentCard = { ...previous };
    for (const field of ['number', 'network', 'cardholder', 'bank'] as const) {
      if (!state.paymentTouched?.includes(field)) paymentCard[field] = '';
    }
    const number = digitsOnly(paymentCard.number);
    draft = { ...draft, paymentCard,
      documentKey: luhnValid(number) ? documentKey(`PAN:${number}`) : null,
      name: !state.touched.includes('name') && draft.name === paymentTitle(previous) ? '' : draft.name,
      expiresOn: state.touched.includes('expiresOn') ? draft.expiresOn : null };
    if (!state.touched.includes('expiresOn')) {
      delete suggested.expiresOn;
      delete suggestedFrom.expiresOn;
    }
  }
  for (const side of ['front', 'back'] as const) {
    if (!(side in patch)) continue;
    for (const field of SUGGESTABLE) {
      if (suggestedFrom[field] !== side) continue;
      delete suggestedFrom[field];
      if (suggested[field] === undefined) continue;
      delete suggested[field];
      draft = { ...draft, [field]: BLANK[field] };
    }
  }
  // A new photo's text isn't known until it is read (applyReadText).
  for (const side of ['front', 'back'] as const) {
    if (!patch[side]) continue;
    draft = noteUnread(withSideText(draft, side, ''), side);
  }
  // A new or removed PDF always comes with removePdf; a new cover page of the same PDF doesn't.
  const sensitiveSides = state.sensitiveSides?.filter((side) => !(side === 'pdf' ? 'removePdf' in patch : side in patch));
  if (state.sensitiveSides?.length && !sensitiveSides?.length) {
    // The pictures left were never read while the number was in view: read them again after saving.
    draft = { ...draft, readText: null };
    for (const side of ['front', 'back'] as const) {
      const kept = side === 'front' || (!draft.removeBack && (!!draft.back || !!state.savedPhotoSides?.includes(side)));
      if (kept && !patch[side]) draft = noteUnread(draft, side);
    }
  }
  return {
    ...state,
    draft,
    sensitiveSides,
    ...(('paymentCard' in patch || replacingPaymentPhoto) && { paymentSuggested: false }),
    ...('paymentCard' in patch && patch.paymentCard === undefined && { paymentTouched: [] }),
    suggested,
    touched,
    suggestedFrom,
  };
}

export function editPaymentField(state: FormState, patch: Partial<PaymentCardDetails>): FormState {
  const current = state.draft.paymentCard ?? { number: '', network: '', cardholder: '', bank: '', currency: '' };
  const paymentCard = { ...current, ...patch };
  const number = digitsOnly(paymentCard.number);
  if (patch.number !== undefined) paymentCard.network = cardNetwork(number) ?? '';
  const name = !state.draft.name || state.draft.name === paymentTitle(current) ? paymentTitle(paymentCard) : state.draft.name;
  const next = editField(state, { paymentCard, documentKey: luhnValid(number) ? documentKey(`PAN:${number}`) : null, readText: null });
  const touched = Object.keys(patch) as (keyof PaymentCardDetails)[];
  if (patch.number !== undefined) touched.push('network');
  return { ...next, draft: { ...next.draft, name }, paymentTouched: [...new Set([...(state.paymentTouched ?? []), ...touched])] };
}

export function applyAnalysis(
  state: FormState,
  analysis: { [F in Suggestable]?: { value: EditDraft[F]; confidence: number } } & { documentKey?: string; paymentCard?: { number: { value: string }; network?: { value: string }; cardholder?: { value: string }; bank?: { value: string }; expiresOn?: { value: string } } },
  side?: keyof CardText,
): FormState {
  if (state.sensitiveSides?.length) return state; // nothing read off a payment card is suggested
  let { draft, suggested } = state;
  let suggestedFrom = state.suggestedFrom ?? {};
  // Not a field anyone sees or edits: the newest photo that names its document wins.
  if (analysis.documentKey && !analysis.paymentCard && !draft.paymentCard) draft = { ...draft, documentKey: analysis.documentKey };
  if (analysis.paymentCard) {
    const p = analysis.paymentCard;
    const old = draft.paymentCard;
    const touched = state.paymentTouched ?? [];
    const number = touched.includes('number') ? old?.number ?? '' : p.number.value;
    const paymentCard = { number, network: cardNetwork(digitsOnly(number)) ?? '',
      cardholder: touched.includes('cardholder') ? old?.cardholder ?? '' : p.cardholder?.value ?? old?.cardholder ?? '',
      bank: touched.includes('bank') ? old?.bank ?? '' : p.bank?.value ?? old?.bank ?? '', currency: old?.currency ?? '' };
    const normalized = digitsOnly(number);
    draft = { ...draft, paymentCard, documentKey: luhnValid(normalized) ? documentKey(`PAN:${normalized}`) : null,
      name: state.touched.includes('name') ? draft.name : paymentTitle(paymentCard), readText: null };
  }
  for (const field of SUGGESTABLE) {
    const guess = analysis[field];
    if (!guess || state.touched.includes(field)) continue;
    const held = suggested[field];
    // Fill a blank field, or replace an earlier, weaker suggestion (e.g. the back's MRZ beats a date
    // guessed from the front). A suggested tag is the card's only tag until the user picks their own.
    const value = draft[field];
    const blank = Array.isArray(value) ? value.length === 0 : value === '' || value === null;
    const allowed = held === undefined ? blank : guess.confidence > held;
    if (!allowed) continue;
    draft = { ...draft, [field]: guess.value };
    suggested = { ...suggested, [field]: guess.confidence };
    if (side) suggestedFrom = { ...suggestedFrom, [field]: side };
  }
  return { ...state, draft, suggested, suggestedFrom, ...(analysis.paymentCard && { paymentSuggested: true }) };
}

// Keeps what was read off one side, for search. A card that was never read starts with both sides blank;
// a side whose photo is removed is blanked (removeReadSide).
export function applyReadText(state: FormState, side: 'front' | 'back', text: string | null): FormState {
  if (text === null) {
    // Take back whatever the other picture suggested: it was read off the same payment card.
    let draft: EditDraft = { ...state.draft, documentKey: null };
    const suggested = { ...state.suggested };
    for (const field of SUGGESTABLE) {
      if (suggested[field] === undefined) continue;
      delete suggested[field];
      draft = { ...draft, [field]: BLANK[field] };
    }
    const sensitiveSides = [...(state.sensitiveSides ?? []).filter((s) => s !== side), side];
    return { ...state, sensitiveSides, suggested, suggestedFrom: {},
      draft: dropUnread({ ...draft, readText: SENSITIVE_TEXT }, side) };
  }
  if (state.sensitiveSides?.length) {
    return { ...state, draft: dropUnread({ ...state.draft, readText: SENSITIVE_TEXT }, side) };
  }
  if (state.draft.paymentCard) return { ...state, draft: dropUnread({ ...state.draft, readText: null }, side) };
  const draft = withSideText(state.draft, side, text.slice(0, READ_TEXT_MAX_LENGTH), { create: true });
  return { ...state, draft: dropUnread(draft, side) };
}

export function removeReadSide(state: FormState, side: keyof CardText): FormState {
  return { ...state, draft: dropUnread(withSideText(state.draft, side, ''), side) };
}

// Sides still waiting on a read. A card that already has text has none; a card with no back has no back to read.
function unreadSidesOf(card: Card | null): (keyof CardText)[] {
  if (!card || card.readText !== null) return [];
  return card.hasBack ? ['front', 'back'] : ['front'];
}

function noteUnread(draft: EditDraft, side: keyof CardText): EditDraft {
  return draft.unreadSides.includes(side) ? draft : { ...draft, unreadSides: [...draft.unreadSides, side] };
}

function dropUnread(draft: EditDraft, side: keyof CardText): EditDraft {
  return { ...draft, unreadSides: draft.unreadSides.filter((s) => s !== side) };
}

// Sets one side's text. `create` begins a text record for a card that has none; without it, that card stays unread.
function withSideText(draft: EditDraft, side: keyof CardText, text: string, { create = false } = {}): EditDraft {
  if (!draft.readText && !create) return draft;
  return { ...draft, readText: { ...(draft.readText ?? { front: '', back: '' }), [side]: text } };
}
