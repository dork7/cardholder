import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityActionEvent, I18nManager, LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useApp } from '../app/AppProvider';
import { displayName } from '../cards/display';
import { Card } from '../cards/types';
import { useSpaces } from '../spaces/useSpaces';
import { strings } from '../strings';
import { showError } from '../ui/errorAlert';
import { RetroIcon } from '../ui/RetroIcon';
import { Text } from '../ui/Text';
import { RADIUS, SPACE, TYPE, useTheme } from '../ui/theme';
import { ShowcaseIcon } from './ShowcaseActions';
import { DocumentArtwork } from './ShowcaseLibrary';
import { dropIndex, movePinned, QUICK_ACCESS_COLUMNS, QUICK_ACCESS_LIMIT } from './pinOrder';

const GAP = 12;
const s = strings.home.quickAccess;

// Pinned documents from every Space, in their saved order: the first four as tiles, the rest behind
// View all. Touch and hold a tile, then drag it to a new place; a screen reader gets Move earlier,
// Move later and Unpin as actions instead. The order is saved with the pins, so it survives restarts
// and moving a document to another Space.
export function QuickAccess({ cards }: { cards: readonly Card[] }) {
  const { services, refresh } = useApp();
  const router = useRouter();
  const theme = useTheme();
  const saved = cards.map((card) => card.id);
  const savedKey = saved.join('\n');
  // The order just chosen, shown until the saved pins catch up, so a drop never jumps back.
  const [moved, setMoved] = useState<string[] | null>(null);
  useEffect(() => setMoved(null), [savedKey]);
  const byId = new Map(cards.map((card) => [card.id, card]));
  const order = moved && moved.length === saved.length && moved.every((id) => byId.has(id)) ? moved : saved;
  const ordered = order.map((id) => byId.get(id)!);
  const shown = ordered.slice(0, QUICK_ACCESS_LIMIT);
  const [width, setWidth] = useState(0);
  const tileWidth = width > 0 ? (width - GAP * (QUICK_ACCESS_COLUMNS - 1)) / QUICK_ACCESS_COLUMNS : 0;

  const move = (from: number, to: number) => {
    const next = movePinned(order, from, to);
    if (next.join('\n') === order.join('\n')) return;
    setMoved(next);
    services.store.reorderPinned(next).then(refresh).catch((e) => {
      console.warn('Saving the pinned order failed', e);
      setMoved(null);
      showError('reorderPins', e);
    });
  };
  const unpin = (card: Card) =>
    void services.store.setPinned(card.id, false).then(refresh).catch((e) => showError('unpin', e));

  return <View style={[styles.section, { backgroundColor: theme.showcase.end }]} testID="showcase-favorites">
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.showcase.ink }]}>{s.title}</Text>
      <ShowcaseIcon icon="arrow" label={s.viewPinned} onPress={() => router.replace('/documents?mode=favorites')} />
    </View>
    {!cards.length ? <View style={styles.empty}>
      <RetroIcon name="pin" color={theme.showcase.ink} size={30} />
      <Text style={{ color: theme.showcase.ink, fontSize: TYPE.body }}>{strings.home.favoritesEmpty}</Text>
    </View> : <>
      <View style={styles.grid} testID="quick-access-grid"
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        {tileWidth > 0 && shown.map((card, index) => <QuickTile key={card.id} card={card} index={index}
          total={ordered.length} count={shown.length} width={tileWidth} onMove={move} onUnpin={unpin}
          onOpen={() => router.push(`/card/${card.id}`)} />)}
      </View>
      {ordered.length > QUICK_ACCESS_LIMIT && <Pressable accessibilityRole="button"
        accessibilityLabel={s.viewAllLabel(ordered.length)} onPress={() => router.replace('/documents?mode=favorites')}
        testID="quick-access-view-all" style={({ pressed }) => [styles.viewAll, { opacity: pressed ? 0.65 : 1 }]}>
        <Text style={[styles.viewAllText, { color: theme.showcase.ink }]}>{s.viewAll(ordered.length)}</Text>
      </Pressable>}
    </>}
  </View>;
}

interface TileProps {
  card: Card;
  index: number;
  // Every pin, including the ones behind View all, so Move later can bring the next one forward.
  total: number;
  // Tiles on Home, where a drag can drop.
  count: number;
  width: number;
  onOpen(): void;
  onMove(from: number, to: number): void;
  onUnpin(card: Card): void;
}

function QuickTile({ card, index, total, count, width, onOpen, onMove, onUnpin }: TileProps) {
  const theme = useTheme();
  const { find } = useSpaces();
  const reduceMotion = useReducedMotion();
  const name = displayName(card);
  const space = strings.card.spaceName(find(card.spaceId).name);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const lifted = useSharedValue(0);
  const [height, setHeight] = useState(0);
  const grid = { count, columns: QUICK_ACCESS_COLUMNS, stepX: width + GAP, stepY: height + GAP, rtl: I18nManager.isRTL };
  const pan = Gesture.Pan()
    .activateAfterLongPress(300)
    .onStart(() => { lifted.value = reduceMotion ? 1 : withTiming(1, { duration: 120 }); })
    .onUpdate((e) => { x.value = e.translationX; y.value = e.translationY; })
    .onEnd((e) => {
      const to = dropIndex(index, e.translationX, e.translationY, grid);
      if (to !== index) scheduleOnRN(onMove, index, to);
    })
    .onFinalize(() => { x.value = 0; y.value = 0; lifted.value = 0; })
    .withTestId(`quick-access-drag-${card.id}`);
  const dragStyle = useAnimatedStyle(() => ({
    zIndex: lifted.value > 0 ? 1 : 0,
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: 1 + lifted.value * 0.04 }],
  }));

  const actions = [
    ...(index > 0 ? [{ name: 'moveEarlier', label: s.moveEarlier }] : []),
    ...(index < total - 1 ? [{ name: 'moveLater', label: s.moveLater }] : []),
    { name: 'unpin', label: strings.card.unpin },
  ];
  const onAction = (event: AccessibilityActionEvent) => {
    const action = event.nativeEvent.actionName;
    if (action === 'moveEarlier') onMove(index, index - 1);
    else if (action === 'moveLater') onMove(index, index + 1);
    else if (action === 'unpin') onUnpin(card);
  };

  return <GestureDetector gesture={pan}>
    <Animated.View style={[{ width }, dragStyle]} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      <Pressable accessibilityRole="button" accessibilityLabel={name}
        accessibilityHint={`${space}. ${s.reorderHint}`} accessibilityActions={actions} onAccessibilityAction={onAction}
        onPress={onOpen} testID={`quick-access-${card.id}`}
        style={({ pressed }) => [styles.tile, { backgroundColor: theme.surface, opacity: pressed ? 0.8 : 1 }]}>
        <View style={styles.artwork}><DocumentArtwork card={card} /></View>
        <View style={styles.label}>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={2}>{name}</Text>
          <Text style={{ color: theme.muted, fontSize: TYPE.caption }} numberOfLines={1}>{space}</Text>
        </View>
      </Pressable>
    </Animated.View>
  </GestureDetector>;
}

const styles = StyleSheet.create({
  section: { borderRadius: RADIUS.lg, overflow: 'hidden', padding: SPACE.lg, gap: SPACE.md },
  heading: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  title: { flex: 1, fontSize: TYPE.section + 3, fontWeight: '700' },
  empty: { minHeight: 126, alignItems: 'center', justifyContent: 'center', gap: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  tile: { borderRadius: RADIUS.md, overflow: 'hidden' },
  artwork: { aspectRatio: 1.585 },
  label: { padding: 10, gap: SPACE.xxs },
  name: { fontSize: TYPE.secondary, fontWeight: '700' },
  viewAll: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  viewAllText: { fontSize: TYPE.body, fontWeight: '700', textDecorationLine: 'underline' },
});
