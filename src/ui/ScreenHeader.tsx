import { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShowcaseIcon } from '../showcase/ShowcaseActions';
import { strings } from '../strings';
import { AppearanceToggle } from './AppearanceToggle';
import { Text } from './Text';
import { SPACE, TYPE, useTheme } from './theme';

// The app's one screen header. `large` is the title on the root screens (Documents, Spaces, Settings),
// with the appearance toggle and the screen's round icon buttons. `compact` is every pushed screen:
// the same round back button, then the title on the page's own background. The Stack draws the compact
// one for every screen that doesn't hide its header (app/_layout.tsx), so native headers are gone.
export function ScreenHeader({ title, subtitle, variant = 'compact', onBack, insetTop = false, children }: {
  title: string;
  subtitle?: string;
  variant?: 'large' | 'compact';
  onBack?: () => void;
  // Pad for the status bar, when the header is the first thing on the screen.
  insetTop?: boolean;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const top = insetTop ? insets.top : 0;
  if (variant === 'large') {
    return <View style={[styles.large, { paddingTop: top + SPACE.md }]} testID="screen-header">
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={[styles.largeTitle, { color: theme.text }]}>{title}</Text>
        {subtitle && <Text style={{ color: theme.muted, fontSize: TYPE.caption }}>{subtitle}</Text>}
      </View>
      <View style={styles.controls}><AppearanceToggle />{children}</View>
    </View>;
  }
  return <View style={[styles.compact, { paddingTop: top + SPACE.sm, backgroundColor: theme.bg }]} testID="screen-header">
    {onBack && <ShowcaseIcon icon="back" label={strings.common.back} onPress={onBack} testID="screen-back" />}
    <Text accessibilityRole="header" numberOfLines={2} style={[styles.compactTitle, { color: theme.text }]}>{title}</Text>
    {children && <View style={styles.controls}>{children}</View>}
  </View>;
}

const styles = StyleSheet.create({
  large: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACE.lg, paddingBottom: SPACE.md, gap: SPACE.md },
  heading: { flex: 1, minWidth: 90 },
  largeTitle: { fontSize: TYPE.title, fontWeight: '700' },
  compact: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, paddingHorizontal: SPACE.lg, paddingBottom: SPACE.sm },
  compactTitle: { flex: 1, fontSize: TYPE.section, fontWeight: '700' },
  controls: { flexDirection: 'row', gap: SPACE.sm },
});
