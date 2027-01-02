import { useSyncExternalStore } from 'react';
import { AlertButton, AlertOptions, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { LiveText } from './LiveText';
import { GlassSurface } from './Surface';
import { Text } from './Text';
import { SPACE, TYPE, useTheme } from './theme';

// Choices and confirmations in the app's own bottom sheet, instead of the system alert. `dialog.alert`
// takes the same arguments as React Native's Alert.alert, so a call site only changes its import, and
// a test spies on `dialog.alert` the way it spied on Alert.alert. <DialogHost /> (app/_layout.tsx)
// draws the current one. Plain error messages stay system alerts (see errorAlert.ts).
interface Pending { title: string; message?: string; buttons: AlertButton[]; onDismiss?: () => void }

// How long a notice ("Backup saved") stays up.
export const NOTICE_MS = 4000;

let pending: Pending | null = null;
let notice: string | null = null;
let noticeTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const dialog = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) {
    pending = { title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }], onDismiss: options?.onDismiss };
    emit();
  },
};

// A short confirmation that something finished, shown as a snackbar instead of a dialog to dismiss.
export function notify(message: string) {
  if (noticeTimer) clearTimeout(noticeTimer);
  notice = message;
  noticeTimer = setTimeout(() => { notice = null; noticeTimer = null; emit(); }, NOTICE_MS);
  emit();
}

// Cancel-style buttons come first, as the safe way out; the backdrop and hardware back press them too.
// The last button is the main action (primary, or danger when destructive); the rest are secondary.
function order(buttons: AlertButton[]) {
  return [...buttons.filter((b) => b.style === 'cancel'), ...buttons.filter((b) => b.style !== 'cancel')];
}

export function DialogHost() {
  const current = useSyncExternalStore(subscribe, () => pending);
  const theme = useTheme();
  if (!current) return null;
  const choose = (button?: AlertButton) => {
    pending = null;
    emit();
    button?.onPress?.();
  };
  const cancel = current.buttons.find((b) => b.style === 'cancel');
  const last = current.buttons.length - 1;
  // Closed without a choice: the Cancel button's action, or else the caller's onDismiss.
  const dismiss = () => {
    const { onDismiss } = current;
    if (cancel) choose(cancel);
    else { choose(); onDismiss?.(); }
  };
  return <BottomSheet visible title={current.title} onClose={dismiss} testID="dialog">
    {!!current.message && <Text style={{ color: theme.text, fontSize: TYPE.body }}>{current.message}</Text>}
    {order(current.buttons).map((button, i) => (
      <Button key={`${i}-${button.text}`} label={button.text ?? 'OK'} onPress={() => choose(button)}
        variant={button.style === 'destructive' ? 'danger' : i === last ? 'primary' : 'secondary'}
        testID={`dialog-button-${i}`} />
    ))}
  </BottomSheet>;
}

export function NoticeHost() {
  const message = useSyncExternalStore(subscribe, () => notice);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  if (!message) return null;
  return <View pointerEvents="box-none" style={[styles.host, { top: insets.top + SPACE.sm }]}>
    <GlassSurface strong style={styles.bar} testID="notice">
      <LiveText style={[styles.message, { color: theme.text }]}>{message}</LiveText>
    </GlassSurface>
  </View>;
}

// For tests: the dialog and notice now showing.
export const currentDialog = () => pending;
export const currentNotice = () => notice;
export function resetDialogs() {
  pending = null;
  notice = null;
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = null;
  emit();
}

const styles = StyleSheet.create({
  host: { position: 'absolute', start: SPACE.lg, end: SPACE.lg, zIndex: 10 },
  bar: { paddingVertical: SPACE.md, paddingHorizontal: SPACE.lg },
  message: { fontSize: TYPE.secondary, fontWeight: '600' },
});
