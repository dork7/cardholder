import { ReactNode } from 'react';
import {
  AccessibilityRole, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleProp, StyleSheet, View, ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { strings } from '../strings';
import { Text } from './Text';
import { useKeyboardHeight } from './useKeyboardHeight';
import { RADIUS, SPACE, TYPE, useTheme } from './theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  // With a title the sheet has a header with Close, and its content scrolls when long. Without one
  // (menus, the tag and sort sheets) the content lays itself out and brings its own heading.
  title?: string;
  // What the backdrop says to screen readers; tapping it closes the sheet.
  backdropLabel?: string;
  // Lifts the sheet above the keyboard, for sheets with a text field.
  avoidKeyboard?: boolean;
  accessibilityRole?: AccessibilityRole;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: ReactNode;
}

// The app's one bottom sheet: a modal that slides up over a backdrop that closes it, a drag handle,
// rounded top corners, hardware back, and the panel kept clear of the home indicator and the keyboard.
// Full pages use a routed formSheet instead (app/_layout.tsx).
export function BottomSheet({
  visible, onClose, title, backdropLabel, avoidKeyboard, accessibilityRole, style, testID, children,
}: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // Android draws edge to edge, so a Modal's window isn't resized for the keyboard and
  // KeyboardAvoidingView does nothing there: the sheet moves up by the keyboard's height (#91).
  const keyboard = useKeyboardHeight();
  const lift = avoidKeyboard && Platform.OS === 'android' ? keyboard : 0;
  const content = (
    <>
      <Pressable style={styles.fill} onPress={onClose} accessibilityRole="button"
        accessibilityLabel={backdropLabel ?? (title ? strings.common.close : strings.common.cancel)}
        testID={testID && `${testID}-backdrop`} />
      <View
        accessibilityViewIsModal
        accessibilityRole={accessibilityRole}
        testID={testID}
        style={[styles.sheet, {
          backgroundColor: theme.bannerBg, paddingBottom: (lift ? 0 : insets.bottom) + SPACE.lg, marginBottom: lift, maxHeight: height * 0.85,
        }, style]}
      >
        <View style={[styles.handle, { backgroundColor: theme.rosette }]} />
        {title !== undefined ? <>
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">{title}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={strings.common.close}
              testID={testID && `${testID}-close`} style={styles.close}>
              <Text style={{ color: theme.text, fontSize: TYPE.secondary }}>{strings.common.close}</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>{children}</ScrollView>
        </> : children}
      </View>
    </>
  );
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {avoidKeyboard && Platform.OS === 'ios' ? (
        <KeyboardAvoidingView style={styles.fill} behavior="padding">{content}</KeyboardAvoidingView>
      ) : (
        <View style={styles.fill}>{content}</View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheet: { borderTopLeftRadius: RADIUS.lg, borderTopRightRadius: RADIUS.lg, paddingHorizontal: SPACE.lg, paddingTop: SPACE.sm },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: RADIUS.xs, opacity: 0.5, marginBottom: SPACE.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { flexShrink: 1, fontSize: TYPE.section, fontWeight: '700' },
  close: { minHeight: 44, paddingHorizontal: SPACE.md, justifyContent: 'center' },
  content: { gap: SPACE.md, paddingVertical: SPACE.sm },
});
