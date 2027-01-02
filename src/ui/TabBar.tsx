import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NOTES_ENABLED } from '../config';
import { strings } from '../strings';
import { Fab, FabProps } from './Fab';
import { Text } from './Text';
import { RADIUS, SPACE, TYPE, useTheme } from './theme';
import { RetroIcon, RetroIconName } from './RetroIcon';

export type TabKey = 'home' | 'documents' | 'notes' | 'spaces' | 'settings';

type Tab = { key: TabKey; label: string; icon: RetroIconName; href: '/' | '/documents' | '/notes' | '/spaces' | '/settings' };

const ALL_TABS: Tab[] = [
  { key: 'home', label: strings.tabs.home, icon: 'home', href: '/' },
  { key: 'documents', label: strings.tabs.documents, icon: 'folder', href: '/documents' },
  { key: 'notes', label: strings.tabs.notes, icon: 'note', href: '/notes' },
  { key: 'spaces', label: strings.tabs.spaces, icon: 'spaces', href: '/spaces' },
  { key: 'settings', label: strings.settings.title, icon: 'settings', href: '/settings' },
];
const TABS = ALL_TABS.filter((tab) => NOTES_ENABLED ? tab.key !== 'settings' : tab.key !== 'notes');

// Height of the pill, and the gap kept under and above it.
const TAB_BAR_HEIGHT = 68;
const GAP = 28;
const PAD = 6;
const TAB_GAP = 4;

// Each tab screen mounts its own bar, so the chip remembers where it last was and slides from there.
let lastTab: TabKey | undefined;

function useTabBarHeight(): number {
  const { fontScale } = useWindowDimensions();
  return fontScale >= 1.5 ? TAB_BAR_HEIGHT : TAB_BAR_HEIGHT + Math.ceil(Math.max(0, fontScale - 1) * 2 * TYPE.caption);
}

// How far up from the screen's bottom edge a floating control must sit to clear the bar.
export function useTabBarClearance(): number {
  const { bottom } = useSafeAreaInsets();
  return bottom + GAP + useTabBarHeight() + 12;
}

interface Props {
  active: TabKey;
  // The screen's main add action, shown as a round button beside the pill.
  action?: FabProps;
}

// The root destinations as a floating dark pill, with the screen's add button beside it. In normal
// layout flow, so a screen's content above it is never covered. The current tab is announced as
// selected; replacing (not pushing) keeps the stack at one root screen, so Back never walks between tabs.
export function TabBar({ active, action }: Props) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const height = useTabBarHeight();
  const { fontScale } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [rowWidth, setRowWidth] = useState(0);
  const tabWidth = rowWidth ? (rowWidth - TAB_GAP * (TABS.length - 1)) / TABS.length : 0;
  const offset = (key: TabKey | undefined) => Math.max(0, TABS.findIndex((tab) => tab.key === key)) * (tabWidth + TAB_GAP);
  const chipX = useSharedValue(0);
  const chipStyle = useAnimatedStyle(() => ({ transform: [{ translateX: chipX.value }] }));

  useEffect(() => {
    if (!tabWidth) return;
    const from = lastTab ?? active;
    lastTab = active;
    if (reduceMotion || from === active) { chipX.value = offset(active); return; }
    chipX.value = offset(from);
    chipX.value = withTiming(offset(active), { duration: 260 });
    // offset depends only on tabWidth, already listed.
  }, [active, tabWidth, reduceMotion]); // eslint-disable-line react-hooks/exhaustive-deps

  const onRowLayout = (e: LayoutChangeEvent) => setRowWidth(e.nativeEvent.layout.width);
  const { dock } = theme;
  return (
    <View style={[styles.dock, { paddingBottom: insets.bottom + GAP, paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }]}>
      <View testID="tab-bar" style={[styles.bar, { height, backgroundColor: dock.bar, borderColor: dock.edge }]}>
        <View accessibilityRole="tablist" style={styles.tabs} onLayout={onRowLayout}>
          {tabWidth > 0 && (
            <Animated.View testID="tab-chip" pointerEvents="none"
              style={[styles.chip, { width: tabWidth, backgroundColor: dock.chip }, chipStyle]} />
          )}
          {TABS.map((tab) => {
            const selected = tab.key === active;
            const color = selected ? dock.selected : dock.idle;
            return (
              <Pressable
                key={tab.key}
                testID={`tab-${tab.key}`}
                accessibilityRole="tab"
                accessibilityLabel={tab.label}
                accessibilityState={{ selected }}
                onPress={() => { if (!selected) router.replace(tab.href); }}
                style={({ pressed }) => [styles.tab, { opacity: pressed ? 0.65 : 1 }]}
              >
                <RetroIcon name={tab.icon} size={24} color={color} />
                {fontScale < 1.5 && <Text numberOfLines={2} style={[styles.caption, { color, fontWeight: selected ? '700' : '500' }]}>{tab.label}</Text>}
              </Pressable>
            );
          })}
        </View>
      </View>
      {action && <Fab {...action} size={72} />}
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { paddingTop: SPACE.md, flexDirection: 'row', alignItems: 'center', gap: 10 },
  bar: {
    flex: 1,
    borderRadius: RADIUS.pill,
    borderWidth: StyleSheet.hairlineWidth,
    padding: PAD,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.xs,
    shadowOpacity: 0, elevation: 0,
  },
  tabs: { alignSelf: 'stretch', flexDirection: 'row', gap: TAB_GAP, flex: 1 },
  chip: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: RADIUS.pill },
  tab: { flex: 1, minHeight: 48, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center', gap: SPACE.xxs },
  caption: { fontSize: TYPE.caption, textAlign: 'center' },
});
