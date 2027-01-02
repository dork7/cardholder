import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ComponentRef, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EASE_OUT } from '../../src/ui/motion';
import { useApp } from '../../src/app/AppProvider';
import { hasLegacyPaymentFields } from '../../src/analysis/paymentCard';
import { analyzeImage } from '../../src/analysis/analyze';
import { readPhotoText } from '../../src/analysis/readPhoto';
import { indexPdfAfterSave } from '../../src/cards/readBackfill';
import { displayName } from '../../src/cards/display';
import { deleteWithUndo } from '../../src/cards/deleteWithUndo';
import { FrontImage, looksVertical, PdfDocument } from '../../src/cards/types';
import { findDuplicate } from '../../src/cards/duplicates';
import { allTags, hasTag, normalizeTags, resolveTag, sameTag, tagOptions } from '../../src/cards/tags';
import { suggestedTag } from '../../src/analysis/documentType';
import {
  applyAnalysis,
  confirmPaymentNumber,
  pendingPaymentNumber,
  applyReadText,
  removeReadSide,
  editField,
  editPaymentField,
  EditDraft,
  firstErrorPanel,
  formFor,
  FormPanel,
  hasChanges,
  planSave,
  SaveError,
  SavePlan,
} from '../../src/cards/editForm';
import { DEFAULT_REMIND_DAYS, MAX_TAGS, NAME_MAX_LENGTH, PDF_MAX_BYTES, PEOPLE_ENABLED, PROFILES_ENABLED, PERSON_NAME_MAX_LENGTH, REMIND_DAY_CHOICES } from '../../src/config';
import { parseRemindDays } from '../../src/cards/validate';
import { personName as parsePersonName, samePersonName } from '../../src/people/names';
import { dataUri, useCardImage } from '../../src/hooks/useCardImage';
import { useCardPdf } from '../../src/hooks/usePdf';
import { canTakePhoto, clearOriginals, cropFullPhoto, cropSharedImage, discardFile, pickImage, takePhoto } from '../../src/images/capture';
import { checkPhotoQuality, PhotoProblem } from '../../src/images/photoQuality';
import { canPickPdf, isPdfLocked, PDF_BACK_PAGE, PdfTooLargeError, pickPdf, readPdf, renderCover, renderPdfPage } from '../../src/images/pdf';
import { discardShared } from '../../src/share/sharedFiles';
import { takePendingShared } from '../../src/share/sharedIn';
import { explainReminderPermission } from '../../src/reminders/scheduler';
import { askPaymentNumber } from '../../src/ui/askPaymentNumber';
import { askReplace } from '../../src/ui/askReplace';
import { askPhotoQuality } from '../../src/ui/askPhotoQuality';
import { strings } from '../../src/strings';
import { showError } from '../../src/ui/errorAlert';
import { Button } from '../../src/ui/Button';
import { TagChips } from '../../src/ui/TagChips';
import { TagNameInput } from '../../src/ui/TagNameInput';
import { Chip, ChipRow } from '../../src/ui/ChipRow';
import { ExpiryField } from '../../src/ui/ExpiryField';
import { Field, useInputStyle } from '../../src/ui/Field';
import { ImageField } from '../../src/ui/ImageField';
import { PdfPagePicker } from '../../src/ui/PdfPagePicker';
import { ActionFooter, Panel, Screen } from '../../src/ui/Surface';
import { Text } from '../../src/ui/Text';
import { SPACE, TYPE, useTheme } from '../../src/ui/theme';
import { useConfirmDiscard } from '../../src/ui/useConfirmDiscard';
import { recordDocumentVisit } from '../../src/showcase/documentVisits';
import { SpaceField } from '../../src/spaces/SpaceField';
import { useSpaces } from '../../src/spaces/useSpaces';
import { LiveText } from '../../src/ui/LiveText';
import { KeyboardAvoid } from '../../src/ui/KeyboardAvoid';

export default function EditCard() {
  const { id, space } = useLocalSearchParams<{ id: string; space?: string }>();
  const isNew = id === 'new';
  const { services, cards, notes = [], savedTags = [], people = [], refresh, undo } = useApp();
  const existing = isNew ? null : (cards.find((c) => c.id === id) ?? null);
  const router = useRouter();
  const theme = useTheme();
  const inputStyle = useInputStyle();
  const insets = useSafeAreaInsets();

  const spaces = useSpaces();
  const [form, setForm] = useState(() => {
    const initial = formFor(existing);
    if (!isNew || !space) return initial;
    const spaceId = spaces.find(space).id;
    return { ...initial, draft: { ...initial.draft, spaceId } };
  });
  const draft = form.draft;
  // Custom shows the number field: chosen by the user, or a saved number that isn't one of the chips.
  const [customRemind, setCustomRemind] = useState(
    () => !REMIND_DAY_CHOICES.some((d) => String(d) === form.draft.remindDaysBefore),
  );
  // A newly saved tag moves from the end of the draft's chips to the list of tags in use.
  // Keep the editor's chips in place while refresh publishes the card and the native sheet closes.
  const [tagsAtSave, setTagsAtSave] = useState<string[] | null>(null);
  const saving = tagsAtSave !== null;
  const offeredTags = tagsAtSave ?? normalizeTags([...tagOptions([...cards, ...notes, { tags: savedTags }]), ...draft.tags]);
  // How many photos are being read right now, and which read is current for each side: a result for a
  // photo that has since been replaced or removed is dropped.
  const [reading, setReading] = useState(0);
  const reads = useRef({ front: 0, back: 0 });
  const covers = useRef(0); // which cover render is current: a slower, earlier tap is dropped
  // The whole photo behind a side that was cut around the card automatically, for "Use full photo".
  // Plaintext, so each is deleted once it can't be used, and all of them when the form closes; any
  // left over from a crash go when the form opens.
  const [originals, setOriginals] = useState<{ front: string | null; back: string | null }>({ front: null, back: null });
  const keptOriginals = useRef(originals);
  const setOriginal = (side: 'front' | 'back', path: string | null) => {
    const previous = keptOriginals.current[side];
    if (previous && previous !== path) discardFile(previous);
    keptOriginals.current = { ...keptOriginals.current, [side]: path };
    setOriginals(keptOriginals.current);
  };
  useEffect(() => {
    clearOriginals();
    return clearOriginals;
  }, []);
  const [errors, setErrors] = useState<SaveError[]>([]);
  // What the screen is waiting on between the OS picker closing and the form changing: the photo
  // being cut around the card, or the PDF's pages being drawn. Null when nothing is.
  const [busy, setBusy] = useState<string | null>(null);
  const [namingPerson, setNamingPerson] = useState(false);
  const [personName, setPersonName] = useState('');
  const [newTag, setNewTag] = useState<string | null>(null); // the name being typed; null while the field is closed
  const [newTagRefused, setNewTagRefused] = useState(false);
  const writing = useRef(false); // synchronous guard: state updates land a render too late for a fast double tap
  const photoQuality = useRef<Record<'front' | 'back', { image: string; result: Promise<PhotoProblem | null>; accepted: boolean; camera: boolean } | null>>({ front: null, back: null });
  const existingFront = useCardImage(existing ?? undefined, 'front');
  const existingBack = useCardImage(existing?.hasBack ? existing : undefined, 'back');
  const existingPdf = useCardPdf(existing?.pdf && !draft.removePdf ? existing : undefined);

  const update = (patch: Partial<EditDraft>) => setForm((f) => editField(f, patch));
  const updatePayment = (patch: Partial<NonNullable<EditDraft['paymentCard']>>) =>
    setForm((f) => editPaymentField(f, patch));
  const suggestedHint = (field: keyof typeof form.suggested) =>
    form.suggested[field] !== undefined ? strings.edit.suggested : undefined;
  const errorText = (e: SaveError) => (errors.includes(e) ? strings.edit.errors[e] : undefined);
  // Closing with unsaved changes asks first; saving or deleting leaves without asking.
  const initialDraft = useRef(draft).current;
  const leave = useConfirmDiscard(hasChanges(initialDraft, draft) || !!newTag?.trim());
  // Where each panel sits in the scroll, so a Save that fails can bring its first error into view.
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const panelY = useRef<Partial<Record<FormPanel, number>>>({});
  const reduceMotion = useReducedMotion();
  const onPanelLayout = (panel: FormPanel) => (e: { nativeEvent: { layout: { y: number } } }) => {
    panelY.current[panel] = e.nativeEvent.layout.y;
  };
  // The new tag box opens low in the form with the keyboard over it, so it is scrolled until its
  // buttons show too: with only the name in view, Save looks like the way to add the tag.
  const visible = useRef({ y: 0, height: 0 });
  const tagsY = useRef(0);
  const newTagBox = useRef<{ y: number; height: number } | null>(null);
  const revealNewTag = () => {
    if (!newTagBox.current) return;
    const bottom = (panelY.current.details ?? 0) + tagsY.current + newTagBox.current.y + newTagBox.current.height + 16;
    if (bottom <= visible.current.y + visible.current.height) return;
    scroll.current?.scrollTo({ y: Math.max(0, bottom - visible.current.height), animated: !reduceMotion });
  };
  const closeNewTag = () => {
    newTagBox.current = null;
    setNewTag(null);
    setNewTagRefused(false);
  };
  const showFirstError = (found: SaveError[]) => {
    const first = firstErrorPanel(found);
    const y = first && panelY.current[first];
    if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - 16), animated: !reduceMotion });
  };

  // Photos or a PDF shared to the app from another one: taken once, when New document opens with them.
  const takeShared = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    if (isNew) void takeShared.current?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!isNew && !existing) {
    return (
      <Screen style={styles.content}>
          <Panel style={styles.group}>
          <Text style={{ color: theme.text, fontSize: TYPE.section }}>{strings.edit.notFound}</Text>
        </Panel>
      </Screen>
    );
  }

  const capture = async (side: 'front' | 'back') => {
    setBusy(strings.edit.preparingPhoto);
    try {
      const picked = await pickImage();
      if (!picked) return;
      applyImage(side, picked.image);
      setOriginal(side, picked.original);
    } catch (e) {
      console.warn('Capture failed', e);
      Alert.alert(strings.edit.captureFailed);
    } finally {
      setBusy(null);
    }
  };

  // The phone's camera app → the same crop as a shared photo. The plaintext photo is deleted once used.
  const captureWithCamera = async (side: 'front' | 'back') => {
    let shot: string | null = null;
    try {
      shot = await takePhoto();
      if (!shot) return;
      setBusy(strings.edit.preparingPhoto);
      const image = await cropSharedImage(shot);
      if (!image) return;
      applyImage(side, image, true);
      setOriginal(side, null);
    } catch (e) {
      console.warn('Taking a photo failed', e);
      Alert.alert(strings.edit.cameraFailed);
    } finally {
      if (shot) discardFile(shot);
      setBusy(null);
    }
  };

  const applyImage = (side: 'front' | 'back', image: FrontImage, camera = false) => {
    photoQuality.current[side] = { image: image.jpegBase64, result: checkPhotoQuality(image.jpegBase64).catch(() => null), accepted: false, camera };
    // A photo of the front replaces a PDF: the card becomes a photo card again, and the back, a page of
    // that PDF, goes with it.
    if (side === 'front' && pdfInfo) {
      reads.current.back++;
      update({ front: image, pdf: null, removePdf: !!existing?.pdf, back: null, removeBack: !!existing?.hasBack, vertical: looksVertical(image.aspect) });
      setForm((f) => removeReadSide(f, 'back'));
    } else if (side === 'front') update({ front: image, pdf: null, removePdf: !!existing?.pdf, vertical: looksVertical(image.aspect) });
    else update({ back: image, removeBack: false });
    covers.current++;
    readCard(side, image.jpegBase64);
  };

  // Crop again from the whole photo. Once used, the photo is no longer a cut, so the option goes.
  const cropWholePhoto = async (side: 'front' | 'back') => {
    const original = keptOriginals.current[side];
    if (!original) return;
    try {
      const image = await cropFullPhoto(original);
      if (!image || keptOriginals.current[side] !== original) return;
      applyImage(side, image);
      setOriginal(side, null);
    } catch (e) {
      console.warn('Capture failed', e);
      Alert.alert(strings.edit.captureFailed);
    }
  };

  // The whole PDF is kept. Its first page is the card's picture until another is chosen, and its
  // second page, when it has one, is the card's back until removed.
  const attachPdf = async (load: () => Promise<PdfDocument | null> = pickPdf) => {
    setBusy(strings.edit.openingPdf);
    try {
      const pdf = await load();
      if (!pdf) return;
      const cover = ++covers.current;
      const front = await renderCover(pdf);
      const back = pdf.pageCount > PDF_BACK_PAGE ? await renderPdfPage(pdf, PDF_BACK_PAGE) : null;
      if (covers.current !== cover) return;
      reads.current.back++; // drop a read of the back photo being replaced
      setForm((f) => removeReadSide(f, 'back'));
      const vertical = looksVertical(front.aspect);
      if (back) update({ pdf, front, back, removeBack: false, removePdf: false, vertical });
      else update({ pdf, front, back: null, removeBack: !!existing?.hasBack, removePdf: false, vertical });
      setOriginal('front', null);
      setOriginal('back', null);
      photoQuality.current.front = null;
      photoQuality.current.back = null;
      readCard('front', front.jpegBase64);
      if (back) readCard('back', back.jpegBase64);
    } catch (e) {
      console.warn('PDF failed', e);
      if (e instanceof PdfTooLargeError) Alert.alert(strings.edit.pdfTooLarge(PDF_MAX_BYTES / 1024 / 1024));
      else Alert.alert(isPdfLocked(e) ? strings.edit.pdfLocked : strings.edit.pdfFailed);
    } finally {
      setBusy(null);
    }
  };

  takeShared.current = async () => {
    const shared = takePendingShared();
    if (!shared) return;
    if (shared.kind === 'pdf') {
      await attachPdf(() => readPdf(shared.path).finally(() => discardShared([shared.path])));
      return;
    }
    try {
      // The first photo is the front and the second the back; cancelling a crop stops there.
      for (const [i, path] of shared.paths.entries()) {
        const image = await cropSharedImage(path);
        if (!image) break;
        applyImage(i === 0 ? 'front' : 'back', image);
      }
    } catch (e) {
      console.warn('Opening the shared photo failed', e);
      Alert.alert(strings.shareIn.failed);
    } finally {
      discardShared(shared.paths);
    }
  };

  // Puts the PDF's second page back as the card's back, after it was removed (or on a PDF card saved without one).
  const restorePdfBack = async () => {
    const pdf = currentPdf();
    if (!pdf || pdf.pageCount <= PDF_BACK_PAGE) return;
    try {
      const back = await renderPdfPage(pdf, PDF_BACK_PAGE);
      reads.current.back++;
      update({ back, removeBack: false });
      readCard('back', back.jpegBase64);
    } catch (e) {
      console.warn('Rendering the back page failed', e);
      Alert.alert(strings.edit.pdfFailed);
    }
  };

  const chooseCoverPage = async (page: number) => {
    const pdf = currentPdf();
    if (!pdf || page === pdf.coverPage) return;
    const next = { ...pdf, coverPage: page };
    const cover = ++covers.current;
    try {
      const front = await renderCover(next);
      if (covers.current !== cover) return;
      update({ pdf: next, front, vertical: looksVertical(front.aspect) });
      readCard('front', front.jpegBase64);
    } catch (e) {
      console.warn('Rendering the cover page failed', e);
      Alert.alert(strings.edit.pdfFailed);
    }
  };

  // Reads the photo on the device and pre-fills what it finds. Never blocks the form: the user can
  // keep typing, and anything they set is left alone.
  const readCard = (side: 'front' | 'back', jpegBase64: string) => {
    const read = ++reads.current[side];
    setReading((n) => n + 1);
    analyzeImage(jpegBase64)
      .then((analysis) => {
        if (reads.current[side] !== read) return;
        // The document's own type ("Residency") when it names one, else its broad kind ("ID").
        const suggestion = { ...analysis, tags: suggestedTag(analysis, allTags(cards)) };
        setForm((f) => applyReadText(applyAnalysis(f, suggestion, side), side, analysis.text ?? ''));
      })
      .catch((e) => console.warn('Reading the card failed', e))
      .finally(() => setReading((n) => n - 1));
  };

  // The PDF on screen: one just picked, else the saved one once it has loaded.
  const currentPdf = () =>
    draft.pdf ?? (existing?.pdf && existingPdf && !draft.removePdf ? { ...existing.pdf, pdfBase64: existingPdf } : null);
  const pdfInfo = draft.pdf ?? (draft.removePdf ? null : (existing?.pdf ?? null));

  const extractExpiryFromDocument = async () => {
    if (busy) return;
    setBusy(strings.edit.extractingExpiry);
    const version = { ...reads.current };
    try {
      const front = draft.front?.jpegBase64 ?? (existing ? await services.store.loadImage(existing.id, 'front') : null);
      const back = draft.back?.jpegBase64 ?? (!draft.removeBack && existing?.hasBack
        ? await services.store.loadImage(existing.id, 'back') : null);
      for (const image of [front, back]) {
        if (!image) continue;
        const found = (await analyzeImage(image)).expiresOn?.value;
        if (reads.current.front !== version.front || reads.current.back !== version.back) return;
        if (found) {
          update({ expiresOn: found });
          return;
        }
      }
      Alert.alert(strings.edit.expiryNotFound);
    } catch (error) {
      console.warn('Extracting expiry failed', error);
      Alert.alert(strings.edit.expiryReadFailed);
    } finally {
      setBusy(null);
    }
  };

  const removeBack = () => {
    photoQuality.current.back = null;
    reads.current.back++; // drop a read of the photo being removed
    update({ back: null, removeBack: true });
    setForm((f) => removeReadSide(f, 'back'));
    setOriginal('back', null);
  };

  // False when the document is already at the limit, which is said here rather than at Save.
  const addTag = (tag: string): boolean => {
    if (!hasTag(draft, tag)) {
      if (draft.tags.length >= MAX_TAGS) {
        Alert.alert(strings.tags.tooManyTitle, strings.tags.tooMany(1, MAX_TAGS));
        return false;
      }
      update({ tags: [...draft.tags, tag] });
    }
    return true;
  };

  const detectedNumber = pendingPaymentNumber(form);
  const replacingNumber = !!detectedNumber && detectedNumber !== draft.paymentCard?.number;
  const save = async () => {
    if (writing.current || reading > 0 || busy) return;
    // A tag typed but not added yet counts as added, so Save never drops it.
    let toSave = draft;
    if (newTag?.trim()) {
      const tag = resolveTag(newTag, offeredTags);
      if (tag === null) {
        setNewTagRefused(true);
        revealNewTag();
        return;
      }
      if (!addTag(tag)) return;
      if (!hasTag(draft, tag)) toSave = { ...draft, tags: [...draft.tags, tag] };
      closeNewTag();
    }
    writing.current = true;
    if (detectedNumber && !await askPaymentNumber(detectedNumber, !!draft.paymentCard && replacingNumber)) {
      writing.current = false;
      return;
    }
    const plan = planSave(detectedNumber ? confirmPaymentNumber(toSave, detectedNumber) : toSave, { existing });
    if (plan.kind === 'invalid') {
      writing.current = false;
      setErrors(plan.errors);
      showFirstError(plan.errors);
      return;
    }
    // The quality check runs after a photo is cropped. A result for a replaced photo is discarded.
    // Only newly selected photos are checked; an unchanged saved photo and PDF pages are not.
    if (!pdfInfo) {
      for (const side of ['front', 'back'] as const) {
        const image = draft[side];
        if (!image) continue;
        const check = photoQuality.current[side];
        if (!check || check.image !== image.jpegBase64) continue;
        const problem = await check.result;
        if (photoQuality.current[side] !== check) {
          writing.current = false;
          return;
        }
        if (!problem || check.accepted) continue;
        const decision = await askPhotoQuality(problem, side, check.camera);
        if (decision !== 'keep') {
          writing.current = false;
          if (decision === 'replace') void (check.camera ? captureWithCamera(side) : capture(side));
          return;
        }
        check.accepted = true;
      }
    }
    // A new card that looks like one already saved: offer to replace the old one instead.
    const duplicate = plan.kind === 'create' ? findDuplicate(plan.fields, cards) : null;
    if (duplicate && plan.kind === 'create') {
      const choice = await askReplace(displayName(duplicate));
      if (choice === 'cancel') {
        writing.current = false;
        return;
      }
      if (choice === 'replace') {
        // A new photo of the same payment card must not trim the saved record.
        const samePayment = duplicate.paymentCard && duplicate.paymentCard.number === plan.fields.paymentCard?.number;
        const personId = plan.fields.personId ?? (plan.newPerson ? null : duplicate.personId);
        await write({
          kind: 'update',
          id: duplicate.id,
          fields: {
            ...plan.fields, personId,
            ...(plan.fields.spaceId === undefined && { spaceId: duplicate.spaceId }),
            ...(samePayment && { paymentCard: duplicate.paymentCard, expiresOn: duplicate.expiresOn, remindDaysBefore: duplicate.remindDaysBefore }),
          },
          // A photo card taking over a PDF card drops the PDF.
          changes: { ...plan.images, pdf: plan.images.pdf ?? null },
          newPerson: plan.newPerson,
        });
        return;
      }
    }
    await write(plan);
  };

  const write = async (plan: Extract<SavePlan, { kind: 'create' | 'update' }>) => {
    setTagsAtSave(normalizeTags([...offeredTags, ...plan.fields.tags]));
    // The store write is the only step that can fail the save. Once it has succeeded the card exists,
    // so `saving` stays true (Save can't write it again) and the follow-ups below are best-effort.
    try {
      let fields = plan.fields;
      if (plan.newPerson) {
        const person = (await services.store.listPeople()).find((item) => samePersonName(item.name, plan.newPerson!))
          ?? (await services.store.createPerson(plan.newPerson));
        fields = { ...fields, personId: person.id };
      }
      const saved = plan.kind === 'create'
        ? await services.store.create(fields, plan.images)
        : await services.store.update(plan.id, fields, plan.changes);
      // Adding a document that replaces a saved one still makes it the latest.
      if (isNew && plan.kind === 'update') {
        await recordDocumentVisit(services.db, saved.id).catch((e) => console.warn('Recording the replaced document as recent failed', e));
      }
      if (saved.pdf && (plan.kind === 'create' || plan.changes.pdf ||
          saved.readText?.pages?.length !== saved.pdf.pageCount)) {
        void indexPdfAfterSave(services.store, saved, readPhotoText, refresh)
          .catch((e) => console.warn('Reading PDF pages after save failed', e));
      }
    } catch (e) {
      console.warn('Save failed', e);
      writing.current = false;
      setTagsAtSave(null);
      showError('save', e);
      return;
    }
    if (plan.fields.expiresOn) {
      await explainReminderPermission().catch((e) => console.warn('Reminder permission request failed', e));
    }
    await refresh().catch((e) => console.warn('Refresh after save failed', e));
    leave();
    router.back();
  };

  // No dialog: the card goes to Recently deleted at once and home offers Undo.
  const deleteCard = async () => {
    if (!existing) return;
    try {
      await deleteWithUndo(services.store, undo, existing, refresh);
    } catch (e) {
      console.warn('Delete failed', e);
      showError('delete', e);
      return;
    }
    leave();
    router.dismissAll();
  };

  const personChips: Chip[] = [
    { key: 'none', label: strings.people.none, selected: draft.personId === null && !draft.newPersonName,
      onPress: () => update({ personId: null, newPersonName: null }), testID: 'person-none' },
    ...people.map((person) => ({ key: person.id, label: person.name, selected: draft.personId === person.id,
      onPress: () => update({ personId: person.id, newPersonName: null }), testID: `person-${person.id}` })),
    ...(draft.newPersonName ? [{ key: 'pending', label: draft.newPersonName, selected: true, onPress: () => {} }] : []),
    { key: 'add', label: `+ ${strings.people.newPerson}`, onPress: () => setNamingPerson(true), testID: 'person-add' },
  ];

  // Set from each new front picture's shape; the user can turn it either way.
  const shapeChips: Chip[] = [
    { key: 'horizontal', label: strings.edit.horizontal, selected: !draft.vertical, onPress: () => update({ vertical: false }), testID: 'shape-horizontal' },
    { key: 'vertical', label: strings.edit.vertical, selected: draft.vertical, onPress: () => update({ vertical: true }), testID: 'shape-vertical' },
  ];

  const remindChips: Chip[] = [
    ...REMIND_DAY_CHOICES.map((days) => ({
      key: String(days),
      label: strings.edit.remindChoice(days),
      selected: !customRemind && draft.remindDaysBefore === String(days),
      onPress: () => {
        setCustomRemind(false);
        update({ remindDaysBefore: String(days) });
      },
      testID: `remind-${days}`,
    })),
    { key: 'custom', label: strings.edit.remindCustom, selected: customRemind, onPress: () => setCustomRemind(true), testID: 'remind-custom' },
  ];

  const spaceQuery = draft.spaceId ? `?space=${draft.spaceId}` : '';
  const frontUri = draft.front ? dataUri(draft.front.jpegBase64) : existingFront;
  const backUri = draft.back ? dataUri(draft.back.jpegBase64) : draft.removeBack ? null : existingBack;

  return (
    <Screen>
      <KeyboardAvoid>
        <Stack.Screen options={{ title: isNew ? strings.edit.newTitle : strings.edit.editTitle }} />
        <ScrollView ref={scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="edit-scroll"
          scrollEventThrottle={16} onScroll={(e) => { visible.current.y = e.nativeEvent.contentOffset.y; }}
          onLayout={(e) => {
            visible.current.height = e.nativeEvent.layout.height;
            revealNewTag();
          }}>
          {/* Three panels, not one per field: photos, details, expiry. */}
          <Panel style={styles.group} onLayout={onPanelLayout('photos')}>
            {isNew && !draft.front && (
              <View style={styles.bar}>
                <View style={styles.action}>
                  <Button label={strings.batchAdd.title} variant="secondary"
                    onPress={() => router.push(`/batch-add${spaceQuery}`)} />
                </View>
                {PROFILES_ENABLED && <View style={styles.action}>
                  <Button label={strings.profiles.add} variant="secondary"
                    onPress={() => router.push(`/profile/new${spaceQuery}`)} />
                </View>}
              </View>
            )}
            <ImageField
              label={pdfInfo ? strings.edit.pdfFront : strings.edit.front}
              hint={!frontUri && !pdfInfo ? strings.edit.libraryHint(canTakePhoto) : undefined}
              uri={frontUri}
              onLibrary={() => capture('front')}
              onCamera={canTakePhoto ? () => void captureWithCamera('front') : undefined}
              onFullPhoto={originals.front ? () => void cropWholePhoto('front') : undefined}
              onPdf={canPickPdf ? () => void attachPdf() : undefined}
              pdfLabel={pdfInfo ? strings.edit.replacePdf : undefined}
              error={draft.front ? undefined : errorText('front-required')}
              vertical={draft.vertical}
              testIDPrefix="front"
            />
            {pdfInfo ? (
              <>
                <PdfPagePicker
                  pdfBase64={draft.pdf?.pdfBase64 ?? existingPdf}
                  pageCount={pdfInfo.pageCount}
                  coverPage={pdfInfo.coverPage}
                  onChange={chooseCoverPage}
                />
                {backUri ? (
                  <Animated.View key="pdf-back" entering={ENTER} exiting={EXIT}>
                    <ImageField
                      label={strings.edit.pdfBack}
                      uri={backUri}
                      onLibrary={() => capture('back')}
                      onCamera={canTakePhoto ? () => void captureWithCamera('back') : undefined}
                      onRemove={removeBack}
                      removeAsCross
                      vertical={draft.vertical}
                      testIDPrefix="back"
                    />
                  </Animated.View>
                ) : (
                  pdfInfo.pageCount > PDF_BACK_PAGE &&
                  (draft.pdf || existingPdf) && (
                    // Waits for the picture to finish fading, so the two never overlap.
                    <Animated.View key="pdf-back-page" entering={ENTER_AFTER_EXIT}>
                      <Button
                        variant="secondary"
                        label={strings.edit.pdfBackFromPage(PDF_BACK_PAGE + 1)}
                        onPress={() => void restorePdfBack()}
                        testID="pdf-back-page"
                      />
                    </Animated.View>
                  )
                )}
              </>
            ) : (
              // The back waits for the front: a card starts from its front photo.
              (frontUri || backUri) && (
                <ImageField
                  label={strings.edit.back}
                  uri={backUri}
                  onLibrary={() => capture('back')}
                  onCamera={canTakePhoto ? () => void captureWithCamera('back') : undefined}
                  onFullPhoto={originals.back ? () => void cropWholePhoto('back') : undefined}
                  onRemove={backUri ? removeBack : undefined}
                  vertical={draft.vertical}
                  testIDPrefix="back"
                />
              )
            )}
            {frontUri && (
              <Field label={strings.edit.shape}>
                <ChipRow chips={shapeChips} accessibilityLabel={strings.edit.shape} />
              </Field>
            )}
            {busy && (
              <View style={styles.busyRow}>
                <ActivityIndicator color={theme.accent} />
                <LiveText style={{ color: theme.muted, fontSize: TYPE.body }} testID="busy-card">
                  {busy}
                </LiveText>
              </View>
            )}
            {reading > 0 && (
              <LiveText style={{ color: theme.muted, fontSize: TYPE.body }} testID="reading-card">
                {strings.edit.reading}
              </LiveText>
            )}
          </Panel>
          <Panel style={styles.group} onLayout={onPanelLayout('details')} testID="edit-details">
            <SpaceField value={draft.spaceId ?? (isNew ? 'others' : undefined)} onChange={(spaceId) => update({ spaceId })} />
            <View testID="edit-tags" onLayout={(e) => { tagsY.current = e.nativeEvent.layout.y; }}><Field label={strings.edit.tags} error={errorText('bad-tags')} hint={suggestedHint('tags')}>
              <TagChips
                tags={offeredTags}
                selected={draft.tags}
                onPress={(tag) => {
                  if (!tag) return;
                  if (hasTag(draft, tag)) update({ tags: draft.tags.filter((t) => !sameTag(t, tag)) });
                  else addTag(tag);
                }}
                onAddNew={newTag === null ? () => setNewTag('') : undefined}
                multiple
                wrap
              />
              {/* Below the chips, not in their place, so the tags already picked stay in view. */}
              {newTag !== null && (
                <TagNameInput
                  tags={offeredTags}
                  onChangeName={(name) => {
                    setNewTag(name);
                    setNewTagRefused(false);
                  }}
                  invalid={newTagRefused}
                  onSubmit={(tag) => {
                    if (addTag(tag)) closeNewTag();
                  }}
                  onCancel={closeNewTag}
                  onLayout={(e) => {
                    newTagBox.current = e.nativeEvent.layout;
                    revealNewTag();
                  }}
                />
              )}
            </Field></View>
            <Field label={strings.edit.name} error={errorText('name-too-long')} hint={suggestedHint('name')}>
              <TextInput
                testID="card-name"
                value={draft.name}
                onChangeText={(name) => update({ name })}
                placeholder={strings.edit.namePlaceholder}
                placeholderTextColor={theme.muted}
                maxLength={NAME_MAX_LENGTH}
                autoCapitalize="words"
                // Single-line, so Done closes the keyboard.
                returnKeyType="done"
                accessibilityLabel={strings.edit.name}
                style={inputStyle}
              />
            </Field>
            {existing?.paymentCard && draft.paymentCard && !replacingNumber && <>
              <Field label="Card number" error={errorText('bad-card-number')}>
                <TextInput testID="payment-number" value={draft.paymentCard.number} onChangeText={(number) => updatePayment({ number })}
                  keyboardType="number-pad" autoCorrect={false} maxLength={23} accessibilityLabel="Card number" style={inputStyle} />
              </Field>
              {hasLegacyPaymentFields(draft.paymentCard) && <>
                <Field label="Network">
                  <TextInput testID="payment-network" value={draft.paymentCard.network} editable={false}
                    accessibilityLabel="Network" style={inputStyle} />
                </Field>
                <Field label="Cardholder name">
                  <TextInput testID="payment-cardholder" value={draft.paymentCard.cardholder} onChangeText={(cardholder) => updatePayment({ cardholder })}
                    autoCapitalize="characters" maxLength={60} accessibilityLabel="Cardholder name" style={inputStyle} />
                </Field>
                <Field label="Bank (optional)">
                  <TextInput testID="payment-bank" value={draft.paymentCard.bank} onChangeText={(bank) => updatePayment({ bank })}
                    autoCapitalize="words" maxLength={60} accessibilityLabel="Bank" style={inputStyle} />
                </Field>
                <Field label="Currency (optional)">
                  <TextInput testID="payment-currency" value={draft.paymentCard.currency} onChangeText={(currency) => updatePayment({ currency })}
                    autoCapitalize="characters" maxLength={12} accessibilityLabel="Currency" placeholder="e.g. EUR"
                    placeholderTextColor={theme.muted} style={inputStyle} />
                  <ChipRow accessibilityLabel="Suggested currencies" chips={['AED', 'EUR', 'USD', 'GBP'].map((currency) => ({
                    key: currency, label: currency, selected: draft.paymentCard?.currency === currency,
                    onPress: () => updatePayment({ currency }), testID: `payment-currency-${currency}`,
                  }))} />
                </Field>
              </>}
            </>}
            {PEOPLE_ENABLED && <Field label={strings.people.person}>
              {namingPerson ? <View style={{ gap: SPACE.sm }}>
                <TextInput value={personName} onChangeText={setPersonName} maxLength={PERSON_NAME_MAX_LENGTH} autoFocus autoCorrect={false} autoCapitalize="words"
                  accessibilityLabel={strings.people.name} placeholder={strings.people.name}
                  placeholderTextColor={theme.muted} style={inputStyle} testID="person-name" />
                <View style={{ flexDirection: 'row', gap: SPACE.sm }}>
                  <Button variant="secondary" label={strings.common.cancel} onPress={() => setNamingPerson(false)} />
                  <Button label={strings.people.create} onPress={() => {
                    const name = parsePersonName(personName);
                    if (!name) return;
                    const existingPerson = people.find((person) => samePersonName(person.name, name));
                    update(existingPerson ? { personId: existingPerson.id, newPersonName: null } : { personId: null, newPersonName: name });
                    setNamingPerson(false);
                  }} testID="person-create" />
                </View>
              </View> : <ChipRow chips={personChips} accessibilityLabel={strings.people.person} />}
            </Field>}
          </Panel>
          {!replacingNumber && (!draft.paymentCard || hasLegacyPaymentFields(draft.paymentCard)) && <Panel style={styles.group} onLayout={onPanelLayout('expiry')}>
            <ExpiryField
              value={draft.expiresOn}
              onChange={(expiresOn) => update({ expiresOn })}
              hint={suggestedHint('expiresOn')}
            />
            {(frontUri || backUri) && <Button variant="secondary" label={strings.edit.extractExpiry}
              onPress={() => void extractExpiryFromDocument()} disabled={!!busy}
              testID="extract-expiry" />}
            {errorText('bad-expiry') && (
              <LiveText style={{ color: theme.danger, fontSize: TYPE.body }}>{strings.edit.errors['bad-expiry']}</LiveText>
            )}
            {draft.expiresOn !== null && (
              <Animated.View entering={ENTER} exiting={EXIT}>
                <Field label={strings.edit.remindDays} error={errorText('bad-reminder')}>
                  <ChipRow chips={remindChips} accessibilityLabel={strings.edit.remindDays} />
                  {customRemind && (
                    <TextInput
                      testID="remind-days"
                      value={draft.remindDaysBefore}
                      onChangeText={(text) => update({ remindDaysBefore: text.replace(/[^0-9]/g, '') })}
                      keyboardType="number-pad"
                      maxLength={3}
                      placeholder={String(DEFAULT_REMIND_DAYS)}
                      placeholderTextColor={theme.muted}
                      accessibilityLabel={strings.edit.remindCustomDays}
                      style={inputStyle}
                    />
                  )}
                  <Text style={{ color: theme.muted, fontSize: TYPE.secondary }}>
                    {strings.edit.remindDaysHint(parseRemindDays(draft.remindDaysBefore) ?? DEFAULT_REMIND_DAYS)}
                  </Text>
                </Field>
              </Animated.View>
            )}
          </Panel>}
          {/* Destructive, so it sits at the very end of the form, well apart from the save bar. */}
          {existing && (
            // Glides, rather than jumps, when a field above it appears or goes.
            <Animated.View layout={MOVE} style={styles.danger}>
              <Button variant="danger" label={strings.edit.deleteCard} onPress={() => void deleteCard()} />
            </Animated.View>
          )}
        </ScrollView>
        {/* Pinned below the scroll so both actions are always in thumb reach and ride above the keyboard;
            Close on the left, the primary action last on the right. */}
        <ActionFooter style={[styles.inset, { paddingBottom: SPACE.sm + insets.bottom }]} testID="edit-footer">
          <View style={styles.bar}>
            <View style={styles.action}>
              <Button variant="secondary" label={strings.common.close} onPress={() => router.back()} testID="close-edit" />
            </View>
            <View style={styles.action}>
              <Button
                label={saving ? strings.edit.saving : isNew ? strings.edit.create : strings.edit.saveChanges}
                onPress={save}
                disabled={saving || reading > 0 || !!busy}
                testID="save-card"
              />
            </View>
          </View>
        </ActionFooter>
      </KeyboardAvoid>
    </Screen>
  );
}

// Fields that come and go fade rather than pop. Layout animations skip themselves under reduced motion.
const ENTER = FadeIn.duration(200).easing(EASE_OUT);
const EXIT = FadeOut.duration(150).easing(EASE_OUT);
const ENTER_AFTER_EXIT = FadeIn.delay(150).duration(200).easing(EASE_OUT);
const MOVE = LinearTransition.duration(200).easing(EASE_OUT);

const styles = StyleSheet.create({
  content: { padding: SPACE.lg, gap: SPACE.lg, paddingBottom: SPACE.xxl },
  group: { padding: SPACE.lg, gap: 20 },
  busyRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  danger: { marginTop: 28 },
  offer: { gap: SPACE.sm, padding: SPACE.lg },
  inset: { paddingHorizontal: SPACE.lg, paddingTop: SPACE.sm },
  bar: { flexDirection: 'row', gap: SPACE.md },
  action: { flex: 1 },
});
