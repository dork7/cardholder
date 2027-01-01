import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, BackHandler, Modal, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../src/app/AppProvider';
import { useAllowLandscape } from '../../src/hooks/useAllowLandscape';
import { useMaxBrightness } from '../../src/hooks/useMaxBrightness';
import { ZoomableImage } from '../../src/ui/ZoomableImage';
import { sidewaysBox } from '../../src/ui/CardPicture';
import { Button } from '../../src/ui/Button';
import { IconButton } from '../../src/ui/IconButton';
import { ActionSheet } from '../../src/ui/ActionSheet';
import { Sheet } from '../../src/ui/Sheet';
import { Panel, Screen } from '../../src/ui/Surface';
import { Text } from '../../src/ui/Text';
import { RADIUS, TRACKING, TYPE, useTheme } from '../../src/ui/theme';
import { useCardImage } from '../../src/hooks/useCardImage';
import { useCardPdf } from '../../src/hooks/usePdf';
import { PdfPager } from '../../src/ui/PdfPager';
import { displayName } from '../../src/cards/display';
import { hasLegacyPaymentFields, maskedNumber, paymentEnding } from '../../src/analysis/paymentCard';
import { deleteWithUndo } from '../../src/cards/deleteWithUndo';
import { expiryLabel, expiryStatus, needsExpiryAlert } from '../../src/cards/expiry';
import { ExpiryAlert } from '../../src/ui/ExpiryAlert';
import { exportCardPdf, exportPdfImages, shareCard, shareCardMarkdown, shareCardWithWatermarks } from '../../src/share/shareCard';
import { ShareWatermarkSheet } from '../../src/share/ShareWatermarkSheet';
import { canShareFiles, canWatermark } from '../../src/images/pdf';
import { useConfirmIdShare } from '../../src/share/useConfirmIdShare';
import { cardMarkdown } from '../../src/cards/cardMarkdown';
import { fieldsOf } from '../../src/cards/batch';
import { removeTagWithUndo } from '../../src/cards/removeTagWithUndo';
import { isId, tagOptions } from '../../src/cards/tags';
import { MAX_TAGS, NOTES_ENABLED, PEOPLE_ENABLED } from '../../src/config';
import { AddTagPill, TagPill } from '../../src/ui/TagPill';
import { TagSheet } from '../../src/ui/TagSheet';
import { canReadText, readPhotoText } from '../../src/analysis/readPhoto';
import { rereadCard } from '../../src/cards/readBackfill';
import { ChipRow } from '../../src/ui/ChipRow';
import { EASE_OUT } from '../../src/ui/motion';
import { strings } from '../../src/strings';
import { showError } from '../../src/ui/errorAlert';
import { LiveText } from '../../src/ui/LiveText';
import { useAppLocked } from '../../src/security/AppLockGate';
import { ShowcaseIcon } from '../../src/showcase/ShowcaseActions';
import { recordDocumentVisit } from '../../src/showcase/documentVisits';
import { SpaceField } from '../../src/spaces/SpaceField';
import { SpaceId } from '../../src/spaces/spaces';
import { spaceTint, useSpaces } from '../../src/spaces/useSpaces';
import { UndoBar } from '../../src/ui/UndoBar';
import { profileSummary } from '../../src/profiles/ProfileCard';

export default function CardView() {
  const spaces = useSpaces();
  const { id, show } = useLocalSearchParams<{ id: string; show?: string }>();
  const { cards, folders, notes = [], people = [], savedTags = [], services, refresh, undo, cardBrightness } = useApp();
  const confirmIdShare = useConfirmIdShare();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  // Show view keeps its own controls and closes back to the document.
  const [staff, setStaff] = useState(show === '1');
  const [rotation, setRotation] = useState(0);
  const [staffSlot, setStaffSlot] = useState<{ width: number; height: number } | null>(null);
  const [fullBrightness, setFullBrightness] = useState(true);
  const [reminderPermissionDenied, setReminderPermissionDenied] = useState(false);
  const [staffSide, setStaffSide] = useState<'front' | 'back'>('front');
  const [staffZoomed, setStaffZoomed] = useState(false);
  const staffFit = useRef<(() => void) | null>(null);
  const [frontZoomed, setFrontZoomed] = useState(false);
  const [backZoomed, setBackZoomed] = useState(false);
  const [pdfPage, setPdfPage] = useState(0);
  const [holdHint, setHoldHint] = useState(false);
  // The photos, or the card's details and scanned text as the Markdown file it can be saved as.
  const [view, setView] = useState<'card' | 'details'>('card');
  const [numberRevealed, setNumberRevealed] = useState(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state !== 'active') setNumberRevealed(false); });
    return () => sub.remove();
  }, []);
  const [tagging, setTagging] = useState(false);
  const [linkingNote, setLinkingNote] = useState(false);
  const [more, setMore] = useState(false);
  const [watermarkSheet, setWatermarkSheet] = useState(false);
  const [recreating, setRecreating] = useState(false);
  const [targetSpace, setTargetSpace] = useState<SpaceId>();
  const [savingSpace, setSavingSpace] = useState(false);

  useMaxBrightness(staff ? fullBrightness : cardBrightness);
  useAllowLandscape();
  useEffect(() => {
    if (!cards.some((item) => item.id === id && item.expiresOn)) return;
    let live = true;
    const check = () => { void Notifications.getPermissionsAsync().then((value) => {
      if (live) setReminderPermissionDenied(value.status !== 'granted');
    }).catch(() => {}); };
    check();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    return () => { live = false; sub.remove(); };
  }, [cards, id]);

  useEffect(() => {
    if (!staff) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setStaff(false);
      return true;
    });
    return () => sub.remove();
  }, [staff]);

  const card = cards.find((c) => c.id === id);
  const cardId = card?.id;
  const locked = useAppLocked();
  useFocusEffect(useCallback(() => {
    if (cardId && !locked) void recordDocumentVisit(services.db, cardId).catch(() => {});
  }, [cardId, locked, services]));
  // Hooks run on every render; a missing card or back just loads nothing.
  const frontUri = useCardImage(card, 'front');
  const backUri = useCardImage(card?.hasBack ? card : undefined, 'back');
  const pdf = useCardPdf(card);

  if (!card) {
    return (
      <Screen style={[styles.padded, { paddingTop: insets.top + 16 }]}>
        <Panel style={styles.padded}>
          <Text style={{ color: theme.text }}>{strings.card.notFound}</Text>
          <Button label={strings.common.close} onPress={() => router.back()} />
        </Panel>
      </Screen>
    );
  }

  // IDs and profiles ask before an unencrypted copy leaves the app.
  const confirmIfId = (go: () => unknown) =>
    confirmIdShare({
      hasId: isId(card) || !!card.profile,
      title: card.profile ? strings.profiles.shareTitle : strings.card.shareIdTitle,
      body: card.profile ? strings.profiles.shareBody : strings.card.shareIdBody,
      go,
    });

  const markdown = cardMarkdown(card, folders);
  const owner = !PEOPLE_ENABLED ? undefined : people.find((person) => person.id === card.personId);
  const linkedNotes = notes.filter((note) => note.documentId === card.id);
  const linkNote = async (noteId: string) => {
    try {
      await services.notes.setDocument(noteId, card.id);
      await refresh();
      setLinkingNote(false);
    } catch (e) {
      console.warn('Linking note failed', e);
      Alert.alert(strings.notes.failed);
    }
  };
  const saveMarkdown = () =>
    confirmIfId(() =>
      shareCardMarkdown(card, markdown).catch((e) => {
        console.warn('Saving the .md file failed', e);
        showError('saveMarkdown', e);
      }),
    );

  // Recreate .md: reads the text on the document's pictures again, which its Details are made from.
  const recreateMarkdown = async () => {
    if (!canReadText) {
      showError('readTextUnavailable', null);
      return;
    }
    setRecreating(true);
    try {
      const saved = await rereadCard(services.store, card, readPhotoText);
      await refresh().catch((e) => console.warn('Refresh after reading again failed', e));
      if (!saved) throw new Error('The document changed while it was being read');
    } catch (e) {
      console.warn('Reading the document again failed', e);
      showError('reread', e);
    } finally {
      setRecreating(false);
    }
  };

  // With the Details (.md) view open, Quick share sends that Markdown file only, not the pictures.
  const quickShare = () => confirmIfId(() =>
    shareCard(services.store, card).catch((e) => {
      console.warn('Share failed', e);
      showError('share', e);
    }),
  );
  const share = () => view === 'details' ? saveMarkdown() : canWatermark ? setWatermarkSheet(true) : quickShare();
  const shareMarked = (watermarks: string[]) => {
    setWatermarkSheet(false);
    confirmIfId(() => shareCardWithWatermarks(services.store, card, watermarks).catch((e) => {
      console.warn('Watermarked share failed', e);
      showError('share', e);
    }));
  };

  // The whole card as one PDF, even a front-only photo card, straight to the share sheet, which
  // also offers saving it to Files.
  const exportPdf = () =>
    confirmIfId(() =>
      exportCardPdf(services.store, card).catch((e) => {
        console.warn('PDF export failed', e);
        showError('exportPdf', e);
      }),
    );

  // Export as image: each page of a PDF card as its own picture, all in one share sheet.
  const exportImages = () =>
    confirmIfId(() =>
      exportPdfImages(services.store, card).catch((e) => {
        console.warn('Page image export failed', e);
        showError('exportImages', e);
      }),
    );

  // No dialog: the card goes to Recently deleted at once and home offers Undo.
  const deleteCard = async () => {
    try {
      await deleteWithUndo(services.store, undo, card, refresh);
    } catch (e) {
      console.warn('Delete failed', e);
      showError('delete', e);
      return;
    }
    router.back();
  };

  const togglePin = async () => {
    try {
      await services.store.setPinned(card.id, !card.pinned);
    } catch (e) {
      console.warn('Pin failed', e);
      showError(card.pinned ? 'unpin' : 'pin', e);
      return;
    }
    await refresh().catch((e) => console.warn('Refresh after pin failed', e));
  };

  const now = new Date();
  const currentSpace = spaces.find(card.spaceId);
  const saveSpace = async () => {
    if (!targetSpace || targetSpace === currentSpace.id || savingSpace) return;
    setSavingSpace(true);
    try {
      await services.store.setSpace(card.id, targetSpace);
      setTargetSpace(undefined);
      await refresh();
    } catch (error) {
      showError('save', error);
    } finally {
      setSavingSpace(false);
    }
  };
  const expiry = expiryStatus(card, now).kind;
  // Expired is the one state worth colour; soon is just brighter than an ordinary date.
  const expiryColor = expiry === 'expired' ? theme.danger : expiry === 'soon' || expiry === 'today' ? theme.text : theme.muted;

  // One tap takes the tag off at once; the Undo bar below puts it back.
  const removeTagFromCard = async (tag: string) => {
    try {
      await removeTagWithUndo(services.store, undo, card, tag, refresh);
    } catch (e) {
      console.warn('Removing the tag failed', e);
      showError('tags', e);
    }
  };

  const replaceCardTags = (tags: string[]) => {
    if (tags.length > MAX_TAGS) {
      Alert.alert(strings.tags.tooManyTitle, strings.tags.tooMany(1, MAX_TAGS));
      return;
    }
    setTagging(false);
    void saveTags(() => services.store.update(card.id, { ...fieldsOf(card), tags }));
  };

  const saveTags = async (run: () => Promise<unknown>) => {
    try {
      const failed = await run();
      if (typeof failed === 'number' && failed > 0) throw new Error('Saving tags failed');
    } catch (e) {
      console.warn('Saving tags failed', e);
      showError('tags', e);
    }
    await refresh().catch((e) => console.warn('Refresh after tags failed', e));
  };

  const sides = [{ label: strings.card.front, uri: frontUri }];
  if (card.hasBack) sides.push({ label: strings.card.back, uri: backUri });

  const startStaff = () => {
    setView('card');
    setStaff(true);
  };
  const openSide = (side: 'front' | 'back') => {
    setStaffSide(side);
    startStaff();
  };

  const finishStaff = () => {
    setStaff(false);
    setHoldHint(false);
  };

  if (staff) {
    return (
      <>
        <Stack.Screen options={{ gestureEnabled: false }} />
        <StatusBar hidden />
        <StaffWindow>
          <View style={[styles.staff, landscape && styles.staffLandscape, { backgroundColor: theme.counterBg }]} testID="staff-view">
            <View style={styles.fill} testID="staff-picture-slot" onLayout={(event) => {
              const { width, height } = event.nativeEvent.layout;
              setStaffSlot((old) => old?.width === width && old.height === height ? old : { width, height });
            }}>
            <View style={[rotation % 180 === 0 || !staffSlot ? styles.fill : [styles.turnedStaff, sidewaysBox(staffSlot)],
              { transform: [{ rotate: `${rotation}deg` }] }]} testID="staff-picture">
            {card.pdf ? (
              <PdfPager
                pdfBase64={pdf} pageCount={card.pdf.pageCount} name={displayName(card)} initialPage={pdfPage}
                onPageChange={setPdfPage} showPageNumber={false} onZoomChange={setStaffZoomed} fitRef={staffFit}
              />
            ) : (
              <ZoomableImage
                key={staffSide}
                uri={staffSide === 'back' ? backUri : frontUri}
                accessibilityLabel={strings.card.imageLabel(displayName(card), strings.card[staffSide])}
                onZoomChange={setStaffZoomed}
                fitRef={staffFit}
              />
            )}
            </View>
            </View>
            {/* Controls stay outside the photo's measured viewport, so every zoomed edge remains reachable. */}
            <View pointerEvents="box-none" testID="staff-controls" style={landscape
              ? [styles.staffSide, { paddingBottom: insets.bottom + 8, paddingEnd: insets.right + 8, paddingTop: insets.top + 8 }]
              : [styles.staffPortrait, { paddingBottom: insets.bottom + 8, paddingStart: insets.left + 8, paddingEnd: insets.right + 8 }]}>
              {owner && <Text style={[styles.hint, { color: theme.text, backgroundColor: theme.surface }]}>{strings.people.belongsTo(owner.name)}</Text>}
              {holdHint && (
                <LiveText style={[styles.hint, { color: theme.text, backgroundColor: theme.surface }]}>
                  {strings.card.staffHoldReminder}
                </LiveText>
              )}
              <View style={styles.staffControls} testID="staff-action-buttons">
                {staffZoomed && (
                  <Button variant="secondary" label={strings.card.fitToScreen} onPress={() => staffFit.current?.()} />
                )}
                <View style={styles.staffToggles} testID="staff-toggles">
                  <IconButton compact icon="rotate-arrow" label={strings.card.rotate} onPress={() => setRotation((value) => (value + 90) % 360)} testID="rotate-staff" />
                  <IconButton compact icon="sun" selected={fullBrightness}
                    label={fullBrightness ? strings.card.fullBrightnessOff : strings.card.fullBrightnessOn}
                    onPress={() => setFullBrightness((value) => !value)} testID="brightness-staff" />
                </View>
                {!card.pdf && card.hasBack && (
                  <Button
                    variant="secondary"
                    label={strings.card.flip}
                    onPress={() => setStaffSide((side) => side === 'front' ? 'back' : 'front')}
                    testID="flip-card"
                  />
                )}
                <Button
                  variant="secondary"
                  label={strings.card.staffDone}
                  accessibilityHint={strings.card.staffDoneHint}
                  onPress={() => setHoldHint(true)}
                  onLongPress={finishStaff}
                  testID="finish-staff"
                />
              </View>
            </View>
          </View>
        </StaffWindow>
      </>
    );
  }

  const footer = landscape ? (
    // Sideways there's room for the photos or the actions, not both: only Close stays.
    <Panel style={styles.footer}>
      <Button label={strings.common.close} onPress={() => router.back()} testID="close-card" />
    </Panel>
  ) : (
    // Show is the primary counter action; Close stays below it in the thumb zone.
    <Panel style={styles.footer} testID="card-footer">
      <View style={styles.actions} testID="card-actions">
        <IconButton
          icon="share"
          label={strings.card.share}
          caption={strings.card.captions.share}
          hint={view === 'details' ? strings.card.shareMarkdownHint : strings.card.shareHint}
          onPress={share}
          testID="share-card"
        />
        <IconButton
          icon={card.pinned ? 'unpin' : 'pin'}
          label={card.pinned ? strings.card.unpin : strings.card.pin}
          caption={card.pinned ? strings.card.captions.unpin : strings.card.captions.pin}
          onPress={togglePin}
          testID="pin-card"
        />
        <IconButton
          icon="more"
          label={strings.card.more}
          caption={strings.card.captions.more}
          hint={strings.card.moreHint}
          expanded={more}
          onPress={() => setMore(true)}
          testID="more-card"
        />
      </View>
      <Button
        label={strings.card.showToStaff}
        accessibilityHint={strings.card.staffHint}
        onPress={startStaff}
        testID="show-to-staff"
      />
      <Button variant="secondary" label={strings.common.close} onPress={() => router.back()} testID="close-card" />
    </Panel>
  );

  const metadata = (
    <View style={[styles.inset, styles.top]}>
          <Panel style={styles.header} testID="card-header">
            <View style={styles.titleRow}>
              <Text style={[styles.title, styles.flex, { color: theme.text }]} numberOfLines={1} accessibilityRole="header">
                {displayName(card)}
              </Text>
            </View>
            <Text testID="card-space" style={[styles.meta, styles.spaceChip, { color: theme.text, backgroundColor: spaceTint(currentSpace, theme) }]}>
              {strings.card.spaceName(currentSpace.name)}
            </Text>
            {!card.profile && <View style={styles.expiryRow}>
              {needsExpiryAlert(card, now) && <ExpiryAlert size={18} pop testID="card-expiry-alert" />}
              <Text style={[styles.meta, { color: expiryColor }]} testID="card-expiry">
                {expiryLabel(card, now)}
              </Text>
            </View>}
            {card.paymentCard && !staff && <View style={{ gap: 8 }} testID="payment-card-fields">
              {!!card.paymentCard.cardholder && <Text style={[styles.meta, { color: theme.text }]}>{card.paymentCard.cardholder}</Text>}
              <Text style={[styles.meta, { color: theme.text, fontVariant: ['tabular-nums'] }]} testID="payment-card-number">
                {numberRevealed ? card.paymentCard.number : hasLegacyPaymentFields(card.paymentCard)
                  ? maskedNumber(card.paymentCard.number) : paymentEnding(card.paymentCard.number)}
              </Text>
              <Button variant="secondary" label={numberRevealed ? 'Hide card number' : 'Reveal card number'}
                onPress={() => setNumberRevealed((shown) => !shown)} testID="payment-card-reveal" />
            </View>}
            {!!card.expiresOn && reminderPermissionDenied && <LiveText style={{ color: theme.muted }}>{strings.reminders.noAlert}</LiveText>}
            {owner && <Text style={[styles.meta, { color: theme.muted }]}>{strings.people.belongsTo(owner.name)}</Text>}
            {!staff && (
              <View style={styles.tags} testID="card-tags">
                {card.tags.map((tag) => (
                  <TagPill key={tag} tag={tag} onRemove={(tag) => void removeTagFromCard(tag)} testID={`tag-${tag}`} />
                ))}
                <AddTagPill onPress={() => setTagging(true)} />
              </View>
            )}
          </Panel>
          {!staff && (
            <ChipRow
              accessibilityLabel={strings.card.views}
              chips={[
                { key: 'card', label: strings.card.viewCard, selected: view === 'card', onPress: () => setView('card'), testID: 'view-card' },
                {
                  key: 'details',
                  label: strings.card.viewDetails,
                  selected: view === 'details',
                  onPress: () => setView('details'),
                  testID: 'view-details',
                },
              ]}
            />
          )}
        </View>
  );
  const media = (
    <View style={[styles.inset, styles.sides, landscape && styles.sidesRow]} testID="card-sides">
          {card.pdf ? (
            <PdfPager
              pdfBase64={pdf} pageCount={card.pdf.pageCount} name={displayName(card)} initialPage={pdfPage}
              onPageChange={setPdfPage} onZoomChange={setFrontZoomed}
              onPressPage={startStaff}
            />
          ) : card.profile ? (
            // A profile is its drawn card, shown full width; it has no back.
            <View style={styles.side} testID="profile-picture">
              <View style={styles.frame}>
                <ZoomableImage
                  uri={frontUri} accessibilityLabel={profileSummary(displayName(card), card.profile, now)} onZoomChange={setFrontZoomed}
                  onPress={() => openSide('front')}
                />
              </View>
            </View>
          ) : sides.map((side, index) => (
            <View key={side.label} style={styles.side}>
              <Text style={{ fontSize: 14, color: theme.muted, textAlign: 'center' }}>{side.label}</Text>
              <View style={styles.frame}>
                <ZoomableImage
                  uri={side.uri} accessibilityLabel={strings.card.imageLabel(displayName(card), side.label)}
                  onZoomChange={index === 0 ? setFrontZoomed : setBackZoomed}
                  onPress={() => openSide(index === 0 ? 'front' : 'back')}
                />
              </View>
            </View>
          ))}
        </View>
  );

  return (
    <Screen
      style={{
        paddingTop: insets.top + 8,
        paddingBottom: insets.bottom + 8,
        paddingLeft: insets.left,
        paddingRight: insets.right,
        gap: landscape ? 8 : 16,
      }}
    >
      <Stack.Screen options={{ gestureEnabled: !frontZoomed && !backZoomed }} />
      <StatusBar hidden={false} />
      {!landscape && <View style={[styles.inset, styles.screenHeader]}>
        <ShowcaseIcon icon="back" label="Go back" onPress={() => router.back()} />
        <Text style={[styles.screenTitle, { color: theme.text }]}>Document</Text>
      </View>}
      {/* The photos sit straight on the page: the card is the card, panels are only the chrome.
          In landscape the front and back sit side by side, for staff who need to see both. */}
      {view === 'details' && !landscape ? (
        <>
        {metadata}
        <Animated.View key="details" entering={FadeIn.duration(180).easing(EASE_OUT)} style={[styles.inset, styles.sides]}>
          <Panel style={styles.details}>
            <ScrollView contentContainerStyle={styles.detailsText}>
              <Text selectable style={[styles.markdown, { color: theme.text }]} testID="card-markdown">
                {markdown}
              </Text>
              {NOTES_ENABLED && <>
              <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{strings.notes.title}</Text>
              {linkedNotes.map((note) => <Button key={note.id} variant="secondary" label={note.title.trim() || strings.notes.untitled}
                onPress={() => router.push(`/note-view/${note.id}`)} testID={`linked-note-${note.id}`} />)}
              <Button variant="secondary" label={strings.notes.addLinkedNote}
                onPress={() => router.push(`/note/new?documentId=${card.id}`)} testID="add-linked-note" />
              <Button variant="secondary" label={strings.notes.linkExistingNote}
                onPress={() => setLinkingNote(true)} testID="link-existing-note" />
              </>}
            </ScrollView>
          </Panel>
          <View style={styles.detailsActions}>
            <View style={styles.flex}>
              {!card.paymentCard && <Button
                variant="secondary"
                label={recreating ? strings.recreate.working : strings.recreate.button}
                accessibilityHint={strings.recreate.hint}
                onPress={() => void recreateMarkdown()}
                disabled={recreating}
                testID="recreate-markdown"
              />}
            </View>
            <View style={styles.flex}>
              <Button
                variant="secondary"
                label={strings.card.saveMarkdown}
                accessibilityHint={strings.card.saveMarkdownHint}
                onPress={saveMarkdown}
                testID="save-markdown"
              />
            </View>
          </View>
        </Animated.View>
        </>
      ) : (
        landscape ? media : (
          <ScrollView style={styles.flex} contentContainerStyle={styles.documentContent} scrollEnabled={!frontZoomed && !backZoomed}>
            <View style={{ height: card.hasBack ? 350 : 235 }}>{media}</View>
            {metadata}
          </ScrollView>
        )
      )}

      <View style={styles.inset}>
        {/* The same Undo offer home shows, e.g. after a tag is removed. */}
        <UndoBar undo={undo} />
        {footer}
      </View>
      <ActionSheet
        visible={more}
        title={strings.card.moreTitle}
        onClose={() => setMore(false)}
        testID="card-more-sheet"
        actions={[
          { key: 'pdf', icon: 'pdf', label: strings.card.exportPdf, hint: strings.card.exportPdfHint, onPress: exportPdf, testID: 'export-pdf' },
          ...(card.pdf && canShareFiles ? [{ key: 'images', icon: 'gallery' as const, label: strings.card.exportImages,
            hint: strings.card.exportImagesHint, onPress: exportImages, testID: 'export-images' }] : []),
          { key: 'move-space', icon: 'spaces', label: strings.card.moveToSpace,
            onPress: () => setTargetSpace(currentSpace.id), testID: 'move-to-space' },
          ...(card.profile ? [{ key: 'show-qr', icon: 'share' as const, label: strings.profiles.showQr,
            onPress: () => router.push(`/profile/qr?id=${encodeURIComponent(card.id)}`), testID: 'show-profile-qr' }] : []),
          card.profile
            ? { key: 'edit', icon: 'edit', label: strings.profiles.edit, onPress: () => router.push(`/profile/${card.id}`), testID: 'edit-card' }
            : { key: 'edit', icon: 'edit', label: strings.card.edit, onPress: () => router.push(`/edit/${card.id}`), testID: 'edit-card' },
          { key: 'delete', icon: 'trash', variant: 'danger', separate: !!card.profile, label: strings.edit.deleteCard, onPress: () => void deleteCard(), testID: 'delete-card' },
        ]}
      />
      <ShareWatermarkSheet visible={watermarkSheet} onClose={() => setWatermarkSheet(false)}
        onQuickShare={() => { setWatermarkSheet(false); quickShare(); }} onShare={shareMarked} />
      <Sheet visible={targetSpace !== undefined} onClose={() => setTargetSpace(undefined)} testID="move-space-sheet">
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{strings.card.moveToSpace}</Text>
        <SpaceField value={targetSpace} onChange={setTargetSpace} />
        <Button label={strings.card.moveToSpace} disabled={savingSpace || targetSpace === currentSpace.id}
          onPress={() => void saveSpace()} testID="save-space" />
      </Sheet>
      <TagSheet
        visible={tagging}
        title={strings.tags.titleOne}
        existing={tagOptions([...cards, ...notes, { tags: savedTags }])}
        selected={card.tags}
        mode="replace"
        onApply={replaceCardTags}
        onClose={() => setTagging(false)}
      />
      <Sheet visible={linkingNote} onClose={() => setLinkingNote(false)} testID="link-note-sheet">
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{strings.notes.linkExistingNote}</Text>
        <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ gap: 8 }}>
          {notes.filter((note) => note.documentId !== card.id).map((note) =>
            <Button key={note.id} variant="secondary" label={note.title.trim() || strings.notes.untitled}
              onPress={() => void linkNote(note.id)} testID={`link-note-${note.id}`} />)}
        </ScrollView>
        <Button variant="secondary" label={strings.common.cancel} onPress={() => setLinkingNote(false)} />
      </Sheet>
    </Screen>
  );
}

// Full screen's own window on iOS. On Android a Modal is a separate window, where hiding the
// status bar from this screen has no effect (#44), so it fills this screen instead: the route is
// headerless and hardware back closes Show mode.
function StaffWindow({ children }: { children: ReactNode }) {
  if (Platform.OS === 'android') return <View style={StyleSheet.absoluteFill} testID="staff-modal">{children}</View>;
  return (
    <Modal
      testID="staff-modal"
      visible
      presentationStyle="fullScreen"
      supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => { /* iOS has no hardware back button. */ }}
    >
      <GestureHandlerRootView style={styles.fill}>{children}</GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  staff: { flex: 1, padding: 0, overflow: 'hidden' },
  staffControls: { width: '100%', gap: 8 },
  // The toggle row lines up on the right edge above Flip and Done; under RTL it mirrors to the left.
  staffToggles: { flexDirection: 'row', gap: 8, alignSelf: 'flex-end' },
  staffPortrait: { alignItems: 'stretch', gap: 8, paddingTop: 8 },
  staffLandscape: { flexDirection: 'row' },
  fill: { flex: 1 },
  turnedStaff: { position: 'absolute' },
  staffSide: { width: 220, paddingStart: 8, justifyContent: 'flex-end', alignItems: 'stretch', gap: 8 },
  screenHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  screenTitle: { fontSize: TYPE.body, fontWeight: '700' },
  documentContent: { gap: 18, paddingBottom: 8 },
  padded: { padding: 16, gap: 12 },
  inset: { paddingHorizontal: 16 },
  header: { paddingHorizontal: 20, paddingVertical: 12, gap: 6 },
  title: { fontSize: TYPE.section, fontWeight: '700', letterSpacing: TRACKING.tight },
  meta: { fontSize: TYPE.secondary, fontWeight: '600' },
  spaceChip: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: RADIUS.sm, overflow: 'hidden' },
  expiryRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // The card's tags as small pills under its expiry, wrapping onto more lines when there are many.
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  sides: { flex: 1, gap: 16 },
  sidesRow: { flexDirection: 'row' },
  side: { flex: 1, gap: 4 },
  frame: { flex: 1 },
  footer: { gap: 12, padding: 12 },
  top: { gap: 8 },
  details: { flex: 1, overflow: 'hidden' },
  detailsText: { padding: 16 },
  detailsActions: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  // Shown as the file it saves as: monospaced, so the Markdown reads as written.
  markdown: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 13, lineHeight: 19 },
  // Share, Pin and More keep their compact captioned actions.
  actions: { flexDirection: 'row', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hint: { fontSize: TYPE.secondary, textAlign: 'center', paddingHorizontal: 8, paddingVertical: 4, maxWidth: '100%' },
});
