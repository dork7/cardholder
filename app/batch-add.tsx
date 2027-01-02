import { useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Image, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { readPhotoText } from '../src/analysis/readPhoto';
import { useApp } from '../src/app/AppProvider';
import { loadDriveBackup } from '../src/backup/drive/driveBackup';
import { selectDriveDocuments } from '../src/backup/drive/driveImport';
import { canPickDriveFiles } from '../src/backup/drive/googleAuth';
import { indexPdfAfterSave } from '../src/cards/readBackfill';
import { PEOPLE_ENABLED } from '../src/config';
import { dataUri } from '../src/hooks/useCardImage';
import { canTakePhoto, discardFile, takePhoto } from '../src/images/capture';
import { canMergePhotos, canPickPdf, readPdf, renderCover } from '../src/images/pdf';
import { checkPhotoQuality } from '../src/images/photoQuality';
import {
  applyReview, batchMatch, canAttachBack, batchImages, BatchDefaults, batchItem, BatchItem, cropBatchPhoto, mergeBatchPdf, mergeBatchPhotos, PhotoUnreadError,
  pickBatchFiles, pickBatchPhotos, saveBatch, reviewPhoto,
} from '../src/share/batchImport';
import { importIssuesText } from '../src/share/documentImport';
import { fileKind, setPendingShared, SharedFile, takePendingBatch } from '../src/share/sharedIn';
import { allTags, normalizeTags, sameTag } from '../src/cards/tags';
import { TagChips } from '../src/ui/TagChips';
import { parseTags } from '../src/cards/validate';
import { SpaceField } from '../src/spaces/SpaceField';
import { TagNameInput } from '../src/ui/TagNameInput';
import { ExpiryField } from '../src/ui/ExpiryField';
import { explainReminderPermission } from '../src/reminders/scheduler';
import { displayName } from '../src/cards/display';
import { Card } from '../src/cards/types';
import { spaceFor, storedSpaceId } from '../src/spaces/spaces';
import { strings } from '../src/strings';
import { askPaymentNumber } from '../src/ui/askPaymentNumber';
import { askPhotoQuality } from '../src/ui/askPhotoQuality';
import { BottomSheet } from '../src/ui/BottomSheet';
import { Button } from '../src/ui/Button';
import { sidewaysBox } from '../src/ui/CardPicture';
import { ChipRow } from '../src/ui/ChipRow';
import { Field, useInputStyle } from '../src/ui/Field';
import { KeyboardAvoid } from '../src/ui/KeyboardAvoid';
import { LiveText } from '../src/ui/LiveText';
import { RetroIcon } from '../src/ui/RetroIcon';
import { Panel, Screen } from '../src/ui/Surface';
import { Text } from '../src/ui/Text';
import { RADIUS, SPACE, TYPE, useTheme } from '../src/ui/theme';
import { dialog } from '../src/ui/dialog';

const s = strings.batchAdd;

function hasInvalidTags(item: BatchDefaults) {
  return parseTags(item.tags.split(',')) === null;
}

export default function BatchAddScreen() {
  const { space } = useLocalSearchParams<{ space?: string }>();
  const router = useRouter();
  const { cards, spaces, services, people = [], refresh, undo } = useApp();
  const theme = useTheme();
  const inputStyle = useInputStyle();
  const width = Math.max(1, useWindowDimensions().width - 32);
  const pager = useRef<FlatList<BatchItem>>(null);
  const owned = useRef(new Set<string>());
  const mounted = useRef(false);
  const working = useRef(false);
  const [defaults, setDefaults] = useState<BatchDefaults>(() => ({ tags: '', personId: null, spaceId: storedSpaceId(space ?? 'others') }));
  const initialDefaults = useRef(defaults);
  const [items, setItems] = useState<BatchItem[]>([]);
  const [selected, setSelected] = useState(0);
  const [editingDefaults, setEditingDefaults] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState<string>();
  const [mergeMessage, setMergeMessage] = useState<string>();
  const [importMessage, setImportMessage] = useState<string>();
  const [driveEnabled, setDriveEnabled] = useState(false);
  const current = items[selected];

  useEffect(() => {
    mounted.current = true;
    const incoming = takePendingBatch();
    const paths = owned.current;
    if (incoming) {
      for (const file of incoming.files) paths.add(file.path);
      setItems(incoming.files.map((file) => batchItem(file, initialDefaults.current, true)));
      setImportMessage(importIssuesText(incoming.issues));
    }
    return () => {
      mounted.current = false;
      for (const path of paths) discardFile(path);
      paths.clear();
    };
  }, []);

  useEffect(() => {
    if (!canPickDriveFiles()) return;
    let active = true;
    void loadDriveBackup(services.settings).then((config) => {
      if (active) setDriveEnabled(config?.mode === 'readable');
    }).catch(() => {});
    return () => { active = false; };
  }, [services.settings]);

  const disablePrevention = usePreventRemove(!leaving && (items.length > 0 || busy), ({ repeat }) => {
    if (!working.current) dialog.alert(s.leave, s.leaveBody, [
      { text: strings.common.cancel, style: 'cancel' },
      { text: strings.common.delete, style: 'destructive', onPress: () => {
        setLeaving(true);
        repeat();
      } },
    ]);
  });

  const leave = () => {
    setLeaving(true);
    disablePrevention();
  };

  const run = async (action: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      await action();
    } catch {
      if (mounted.current) setMessage(s.failed);
    } finally {
      working.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const own = (files: readonly SharedFile[]) => {
    for (const file of files) {
      if (mounted.current) owned.current.add(file.path);
      else discardFile(file.path);
    }
    return mounted.current;
  };
  const discard = (path: string) => {
    if (owned.current.delete(path)) discardFile(path);
  };
  const update = (path: string, updateItem: (item: BatchItem) => BatchItem) => {
    setItems((previous) => previous.map((item) => item.file.path === path ? updateItem(item) : item));
  };
  const chooseSpace = (spaceId: BatchDefaults['spaceId']) => {
    setDefaults((previous) => ({ ...previous, spaceId }));
    setItems((previous) => previous.map((item) => ({ ...item, spaceId })));
  };
  const goTo = (index: number, animated: boolean) => {
    setSelected(index);
    pager.current?.scrollToOffset({ offset: width * index, animated });
  };
  const [conflicts, setConflicts] = useState(new Map<string, Card>());
  const matchFor = (item: BatchItem) => conflicts.get(item.file.path) ?? batchMatch(item, cards);
  const match = current && matchFor(current);
  const pending = items.find((item) => !item.reviewed && fileKind(item.file) === 'photo');
  useEffect(() => {
    if (!pending) return;
    let active = true;
    void reviewPhoto(pending).then((analysis) => {
      if (active) update(pending.file.path, (item) => applyReview(item, analysis, allTags(cards)));
    });
    return () => { active = false; };
    // Edits to fields must not restart OCR. The callback applies to the latest draft.
  }, [pending?.file.path, pending?.cropped, pending?.rotation]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (photos = false) => run(async () => {
    const { files, failed: unavailable } = photos ? await pickBatchPhotos() : { files: await pickBatchFiles(true), failed: 0 };
    if (!own(files)) return;
    const added = files.map((file) => batchItem(file, defaults));
    setItems((previous) => {
      const paths = new Set(previous.map((item) => item.file.path));
      return [...previous, ...added.filter((item) => !paths.has(item.file.path))];
    });
    if (unavailable) setMessage(s.unreadable(unavailable));
  });
  const chooseDrive = () => run(async () => {
    try {
      const selection = await selectDriveDocuments();
      if (!own(selection.files) || (!selection.files.length && !selection.issues.length)) return;
      setImportMessage(importIssuesText(selection.issues));
      setItems((previous) => [...previous, ...selection.files.map((file) => batchItem(file, defaults, true))]);
    } catch {
      if (mounted.current) setImportMessage(strings.documentImport.driveFailed);
    }
  });
  const replace = (item: BatchItem, camera = false) => run(async () => {
    const path = camera ? await takePhoto() : null;
    const files = camera ? path ? [{ path, mimeType: 'image/jpeg' }] : [] : await pickBatchFiles(false);
    if (!own(files) || !files.length) return;
    const [file] = files;
    discard(item.file.path);
    update(item.file.path, (previous) => ({
      ...batchItem(file, { ...defaults, personId: previous.personId }),
      ...(previous.nameEdited && { name: previous.name, nameEdited: true }),
      ...(previous.tagsEdited && { tags: previous.tags, tagsEdited: true }),
    }));
  });
  const remove = (item: BatchItem) => {
    discard(item.file.path);
    setItems((previous) => previous.filter((entry) => entry.file.path !== item.file.path));
    goTo(Math.min(selected, Math.max(0, items.length - 2)), false);
  };
  const allPhotos = items.length >= 2 && items.every((item) => fileKind(item.file) === 'photo');
  const bothPhotos = allPhotos && items.length === 2;
  const merge = (pdf = false) => run(async () => {
    const [first, second] = items;
    setMergeMessage(s.merging);
    try {
      const merged = pdf ? await mergeBatchPdf(items) : await mergeBatchPhotos(first, second);
      if (!own([merged.file])) return;
      for (const item of items) discard(item.file.path);
      setItems([merged]);
      goTo(0, false);
      setMergeMessage(undefined);
    } catch (e) {
      console.warn('Merging photos failed', e);
      if (mounted.current) setMergeMessage(e instanceof PhotoUnreadError ? s.mergeUnread : pdf ? s.mergePdfFailed : s.mergeFailed);
    }
  });
  const useBothSides = () => {
    const paths = items.map((item) => item.file.path);
    for (const path of paths) owned.current.delete(path);
    setPendingShared({ kind: 'photos', paths });
    leave();
    router.replace(defaults.spaceId ? `/edit/new?space=${defaults.spaceId}` : '/edit/new');
  };
  const save = () => run(async () => {
    const unresolved = items.findIndex((item) => {
      const duplicate = matchFor(item);
      return duplicate && duplicate.id !== item.decision?.id;
    });
    if (unresolved !== -1) {
      goTo(unresolved, false);
      setMessage(s.review);
      return;
    }
    const invalid = items.findIndex(hasInvalidTags);
    if (invalid !== -1) {
      goTo(invalid, true);
      return;
    }
    setMessage(s.progress(0, items.length));
    const result = await saveBatch(services.store, items, (done) => setMessage(s.progress(done, items.length)), batchImages,
      async (image) => {
        const problem = await checkPhotoQuality(image.jpegBase64).catch(() => null);
        return !problem || await askPhotoQuality(problem, 'front', false) === 'keep';
      }, (number) => askPaymentNumber(number, false));
    const retained = items.filter((item, index) => {
      if (index >= result.attempted || result.failed.has(item.file.path)) return true;
      owned.current.delete(item.file.path);
      return false;
    });
    setItems(retained);
    goTo(0, false);
    setFailed(result.failed);
    setConflicts(result.conflicts);
    if (result.saved.some((card) => card.expiresOn)) await explainReminderPermission().catch(() => {});
    const summary = s.results(result.saved.length, retained.length);
    setMessage(summary);
    await refresh().catch(() => {});
    void (async () => {
      for (const card of result.saved) {
        if (card.pdf) await indexPdfAfterSave(services.store, card, readPhotoText, refresh).catch(() => {});
      }
    })();
    if (!retained.length) {
      // Everything saved: show where it went, with a notice instead of a dialog over an empty editor.
      leave();
      const [only] = result.saved.length === 1 ? result.saved : [];
      const space = spaceFor(result.saved[0]?.spaceId ?? defaults.spaceId, spaces);
      undo.offer({
        message: s.saved(result.saved.length, space.name),
        action: only ? { label: s.view, hint: s.viewHint } : null,
        undo: async () => { if (only) router.push(`/card/${only.id}`); },
      });
      if (router.canDismiss()) router.dismissAll();
      router.replace(`/spaces?space=${space.id}`);
    }
  });

  return <Screen>
    <KeyboardAvoid>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {items.length < 2 && <SpaceField value={defaults.spaceId} onChange={chooseSpace} />}
        {!!items.length && <>
          <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>{s.review}</Text>
          <Text style={{ color: theme.muted }}>{s.position(selected + 1, items.length)}</Text>
          <FlatList horizontal pagingEnabled ref={pager} data={items} scrollEnabled={!busy} keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false} keyExtractor={(item) => item.file.path} extraData={selected}
            getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
            onMomentumScrollEnd={(event) => setSelected(Math.max(0, Math.min(items.length - 1, Math.round(event.nativeEvent.contentOffset.x / width))))}
            renderItem={({ item, index }) => <FilePreview item={item} active={index === selected} width={width} />} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip} keyboardShouldPersistTaps="handled">
            {items.map((item, index) => <Pressable key={item.file.path} accessibilityRole="button"
              accessibilityLabel={item.name || s.position(index + 1, items.length)} testID={`batch-item-${index}`}
              accessibilityState={{ selected: index === selected, disabled: busy }} disabled={busy} onPress={() => goTo(index, true)}
              style={[styles.tile, { backgroundColor: index === selected ? theme.bannerBg : theme.surface, borderColor: index === selected ? theme.accent : theme.border }]}>
              {fileKind(item.file) === 'photo'
                ? <Image source={{ uri: item.cropped ? dataUri(item.cropped.thumbJpegBase64) : item.file.path }} style={styles.thumbnail} resizeMode="contain" />
                : <RetroIcon name="pdf" color={theme.muted} />}
              <Text numberOfLines={1} style={{ fontSize: TYPE.caption, color: index === selected ? theme.bannerText : theme.text }}>{item.name || index + 1}</Text>
            </Pressable>)}
          </ScrollView>
          {bothPhotos && ((items[0].documentKey && items[0].documentKey === items[1].documentKey) ||
            (items[0].readName && items[0].readName === items[1].readName)) &&
            <LiveText style={{ color: theme.text }}>{s.paired}</LiveText>}
          {allPhotos && <View style={styles.actions}>
            {canPickPdf && <Button variant="secondary" label={s.mergePdf} disabled={busy} onPress={() => merge(true)} testID="batch-merge-pdf" />}
            {bothPhotos && canMergePhotos && <Button variant="secondary" label={s.merge} disabled={busy} onPress={() => merge()} testID="batch-merge" />}
            {bothPhotos && items.every((item) => !item.imported && !item.cropped && !item.rotation && !item.paymentNumber)
              && <Button variant="secondary" label={s.pair} disabled={busy} onPress={useBothSides} />}
          </View>}
          {allPhotos && !!mergeMessage && <LiveText style={{ color: theme.text }} testID="batch-merge-status">{mergeMessage}</LiveText>}
        </>}
        {current && <Panel style={styles.group}>
          {match && <>
            <LiveText style={{ color: theme.text }}>{s.match(displayName(match), spaceFor(match.spaceId, spaces).name)}</LiveText>
            <View style={styles.actions}>
              {canAttachBack(current, match) && <Button disabled={busy} label={s.attach}
                variant={current.decision?.action === 'back' ? 'primary' : 'secondary'}
                onPress={() => update(current.file.path, (item) => ({ ...item, decision: { id: match.id, action: 'back' } }))} />}
              <Button disabled={busy} label={s.keep} variant={current.decision?.action === 'keep' ? 'primary' : 'secondary'}
                onPress={() => update(current.file.path, (item) => ({ ...item, decision: { id: match.id, action: 'keep' } }))} />
              <Button disabled={busy} label={s.skip} variant="secondary" onPress={() => remove(current)} />
            </View>
          </>}
          <Field label={s.name} hint={current.nameSuggested ? strings.edit.suggested : undefined}>
            <TextInput value={current.name} onChangeText={(name) => update(current.file.path, (item) => ({ ...item, name, nameEdited: true, nameSuggested: false }))}
              editable={!busy} accessibilityLabel={s.name} style={inputStyle} testID="batch-name" />
          </Field>
          <View pointerEvents={busy ? 'none' : 'auto'}>
            <ExpiryField value={current.expiresOn ?? null} hint={current.expirySuggested ? strings.edit.suggested : undefined}
              onChange={(expiresOn) => update(current.file.path, (item) => ({ ...item, expiresOn, expirySuggested: false }))} />
          </View>
          <BatchFields key={current.file.path} suggested={current.tagsSuggested} value={current} onSpaceChange={items.length >= 2 ? chooseSpace : undefined} people={people} disabled={busy}
            onChange={(values) => update(current.file.path, (item) => ({ ...item, ...values, tagsEdited: true, tagsSuggested: false }))} />
          {failed.has(current.file.path) && !match && <LiveText style={{ color: theme.danger }}>{s.failed}</LiveText>}
          <View style={styles.actions}>
            {fileKind(current.file) === 'photo' && <>
              <Button variant="secondary" label={s.crop} disabled={busy} onPress={() => run(async () => {
                const cropped = await cropBatchPhoto(current);
                if (cropped) update(current.file.path, (item) => ({ ...item, cropped, rotation: 0 }));
              })} />
              <Button variant="secondary" label={s.rotate} disabled={busy} onPress={() => update(current.file.path, (item) => ({ ...item, rotation: (item.rotation + 90) % 360 }))} />
              {canTakePhoto && <Button variant="secondary" label={strings.edit.takePhoto} disabled={busy} onPress={() => replace(current, true)} />}
            </>}
            <Button variant="secondary" label={s.replace} disabled={busy} onPress={() => replace(current)} />
          </View>
          <Button variant="danger" label={s.remove} disabled={busy} onPress={() => remove(current)} />
        </Panel>}
        <Button label={s.choose} variant={items.length ? 'secondary' : 'primary'} disabled={busy} onPress={() => choose()} testID="batch-choose" />
        <Button label={s.photoLibrary} variant="secondary" disabled={busy} onPress={() => choose(true)} />
        {driveEnabled && <Button label={strings.documentImport.drive} variant="secondary" disabled={busy} onPress={chooseDrive} testID="batch-drive" />}
        {!!items.length && <Button variant="secondary" label={s.defaults} disabled={busy} onPress={() => setEditingDefaults(true)} />}
        {!!importMessage && <LiveText style={{ color: theme.text }} testID="batch-import-status">{importMessage}</LiveText>}
        {!!message && <LiveText style={{ color: theme.text }} testID="batch-status">{message}</LiveText>}
        {items.length > 0 && <Button label={pending ? s.checking : s.save} disabled={busy || !!pending} onPress={save} testID="batch-save" />}
      </ScrollView>
    </KeyboardAvoid>
    {editingDefaults && <DefaultsSheet defaults={defaults} people={people} close={() => setEditingDefaults(false)} apply={(values) => {
      setDefaults(values);
      setItems((previous) => previous.map((item) => ({ ...item, ...values, tagsEdited: true, tagsSuggested: false })));
      setEditingDefaults(false);
    }} />}
  </Screen>;
}

function DefaultsSheet({ defaults, people, close, apply }: {
  defaults: BatchDefaults;
  people: { id: string; name: string }[];
  close(): void;
  apply(values: BatchDefaults): void;
}) {
  const [value, setValue] = useState(defaults);
  return <BottomSheet visible title={s.defaults} onClose={close}>
    <BatchFields value={value} people={people} onChange={setValue} />
    <Button variant="secondary" label={strings.common.cancel} onPress={close} />
    <Button label={s.apply} onPress={() => apply(value)} />
  </BottomSheet>;
}

function BatchFields({ suggested, value, onChange, people, disabled, onSpaceChange }: {
  suggested?: boolean;
  onSpaceChange?: (id: NonNullable<BatchDefaults['spaceId']>) => void;
  value: BatchDefaults;
  onChange(values: BatchDefaults): void;
  people: readonly { id: string; name: string }[];
  disabled?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const { cards, notes = [], savedTags = [] } = useApp();
  const selected = normalizeTags(value.tags.split(','));
  const options = allTags([...cards, ...notes, { tags: [...savedTags, ...selected] }]);
  const changeTags = (tags: string[]) => onChange({ tags: normalizeTags(tags).join(', '), personId: value.personId, spaceId: value.spaceId });
  return <>
    <Field label={strings.tagsScreen.title} hint={suggested ? strings.edit.suggested : undefined}
      error={hasInvalidTags(value) ? strings.edit.errors['bad-tags'] : undefined}>
      <View testID="batch-tags" pointerEvents={disabled ? 'none' : 'auto'}>
        <TagChips multiple wrap tags={options} selected={selected} onAddNew={adding ? undefined : () => setAdding(true)}
          onPress={(tag) => {
            if (!tag) return;
            const remaining = selected.filter((name) => !sameTag(name, tag));
            changeTags(remaining.length === selected.length ? [...selected, tag] : remaining);
          }} />
        {adding && <TagNameInput tags={options} onCancel={() => setAdding(false)}
          onSubmit={(tag) => { changeTags([...selected, tag]); setAdding(false); }} />}
      </View>
    </Field>
    {onSpaceChange && <SpaceField value={value.spaceId} onChange={onSpaceChange} />}
    {!disabled && <>
      {PEOPLE_ENABLED && <Field label={strings.people.person}>
        <ChipRow accessibilityLabel={strings.people.person} chips={[{ id: 'none', name: strings.people.none }, ...people].map(({ id, name }) => {
          const personId = id === 'none' ? null : id;
          return { key: id, label: name, selected: personId === value.personId, onPress: () => onChange({ tags: value.tags, personId, spaceId: value.spaceId }) };
        })} />
      </Field>}
    </>}
  </>;
}

function FilePreview({ item, active, width }: { item: BatchItem; active: boolean; width: number }) {
  const theme = useTheme();
  const [cover, setCover] = useState<{ path: string; uri: string } | null>(null);
  const pdf = fileKind(item.file) === 'pdf';
  useEffect(() => {
    if (!pdf || !active) return;
    let live = true;
    void readPdf(item.file.path).then(renderCover).then((image) => {
      if (live) setCover({ path: item.file.path, uri: dataUri(image.thumbJpegBase64) });
    }).catch(() => {});
    return () => { live = false; };
  }, [item.file.path, pdf, active]);
  const uri = pdf ? cover?.path === item.file.path ? cover.uri : null :
    item.cropped ? dataUri(item.cropped.thumbJpegBase64) : item.file.path;
  const box = item.rotation % 180 === 90 ? { position: 'absolute' as const, ...sidewaysBox({ width, height: PREVIEW_HEIGHT }) } : StyleSheet.absoluteFill;
  return <View style={[styles.preview, { width, backgroundColor: theme.surface }]}>
    {uri ? <Image source={{ uri }} style={[box, { transform: [{ rotate: `${item.rotation}deg` }] }]} resizeMode="contain" />
      : <RetroIcon name="pdf" size={40} color={theme.muted} />}
  </View>;
}

const PREVIEW_HEIGHT = 208;
const styles = StyleSheet.create({
  content: { padding: SPACE.lg, gap: SPACE.md, paddingBottom: SPACE.xl },
  group: { padding: SPACE.lg, gap: SPACE.md },
  heading: { fontSize: TYPE.section, fontWeight: '700' },
  preview: { height: PREVIEW_HEIGHT, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: RADIUS.sm },
  strip: { gap: SPACE.sm },
  tile: { width: 84, minHeight: 64, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: RADIUS.sm },
  thumbnail: { width: 72, height: 40 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
});
