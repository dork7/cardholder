import { useRouter } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { strings } from '../strings';
import { RetroIcon, RetroIconName } from '../ui/RetroIcon';
import { ScreenHeader } from '../ui/ScreenHeader';
import { RADIUS, useTheme } from '../ui/theme';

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

// The root screens' large header; see ScreenHeader.
export function ShowcaseHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return <ScreenHeader variant="large" title={title} subtitle={subtitle}>{children}</ScreenHeader>;
}

const styles = StyleSheet.create({
  icon: { minWidth: 48, minHeight: 48, borderRadius: RADIUS.control, alignItems: 'center', justifyContent: 'center' },
});
