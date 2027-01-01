import { AppearanceToggle } from '../ui/AppearanceToggle';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { strings } from '../strings';
import { RetroIcon, RetroIconName } from '../ui/RetroIcon';
import { Text } from '../ui/Text';
import { RADIUS, TYPE, useTheme } from '../ui/theme';

export function ShowcaseIcon({ icon, label, onPress, testID }: {
  icon: RetroIconName;
  label: string;
  onPress(): void;
  testID?: string;
}) {
  const theme = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} testID={testID}
    style={({ pressed }) => [styles.icon, { backgroundColor: theme.glassStrong, opacity: pressed ? 0.65 : 1 }]}>
    <RetroIcon name={icon} size={23} color={theme.text} />
  </Pressable>;
}

export function ShowcaseSearchButton() {
  const router = useRouter();
  return <ShowcaseIcon icon="search" label={strings.librarySearch.title} onPress={() => router.push('/search')} />;
}

export function ShowcaseHeader({ title, subtitle, children }: {
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
}) {
  const theme = useTheme();
  return <View style={styles.header}>
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{title}</Text>
      {subtitle && <Text style={{ color: theme.muted, fontSize: TYPE.caption }}>{subtitle}</Text>}
    </View>
    <View style={styles.controls}><AppearanceToggle />{children}</View>
  </View>;
}

const styles = StyleSheet.create({
  icon: { minWidth: 48, minHeight: 48, borderRadius: RADIUS.control, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, gap: 12 },
  heading: { flex: 1, minWidth: 90 },
  title: { fontSize: TYPE.title, fontWeight: '700' },
  controls: { flexDirection: 'row', gap: 8 },
});
