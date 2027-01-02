import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { usePendingCrash } from '../src/diagnostics/crashes';
import { FeedbackKind, feedbackText } from '../src/diagnostics/report';
import { reportContext, shareFeedback } from '../src/diagnostics/send';
import { strings } from '../src/strings';
import { Button } from '../src/ui/Button';
import { ChipRow } from '../src/ui/ChipRow';
import { Field, useInputStyle } from '../src/ui/Field';
import { KeyboardAvoid } from '../src/ui/KeyboardAvoid';
import { Panel, Screen } from '../src/ui/Surface';
import { Text } from '../src/ui/Text';
import { showError } from '../src/ui/errorAlert';
import { SPACE, TYPE, useTheme } from '../src/ui/theme';

const s = strings.feedback;
const KINDS: FeedbackKind[] = ['crash', 'bug', 'feedback'];

export default function FeedbackScreen() {
  const { crash } = useLocalSearchParams<{ crash?: string }>();
  const pending = usePendingCrash();
  const theme = useTheme();
  const inputStyle = useInputStyle();
  const crashPrompt = crash === '1' && pending !== null;
  const [kind, setKind] = useState<FeedbackKind>(crashPrompt ? 'crash' : 'feedback');
  const [message, setMessage] = useState('');
  const [include, setInclude] = useState(crashPrompt);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sharing = useRef(false);
  const prepare = () => setPreview(feedbackText(kind, message, include
    ? { context: reportContext(), crash: pending?.record ?? null }
    : undefined));
  const share = async () => {
    if (!preview || sharing.current) return;
    sharing.current = true;
    setBusy(true);
    try {
      await shareFeedback(preview);
    } catch (e) {
      showError('sendReport', e);
    } finally {
      setBusy(false);
      sharing.current = false;
    }
  };

  return <Screen>
    <KeyboardAvoid>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {preview === null ? (
          <>
            <ChipRow accessibilityLabel={s.type} chips={KINDS.map((value) => ({
              key: value, label: s.kinds[value], selected: kind === value, onPress: () => setKind(value),
            }))} />
            <Field label={s.message}>
              <TextInput value={message} onChangeText={setMessage} accessibilityLabel={s.message}
                multiline style={[inputStyle, styles.input]} testID="feedback-message" />
            </Field>
            <View style={styles.row}>
              <Text style={styles.label}>{s.attach}</Text>
              <Switch accessibilityLabel={s.attach} accessibilityHint={s.attachHint} value={include} onValueChange={setInclude}
                trackColor={{ true: theme.accent }} testID="feedback-diagnostics" />
            </View>
            <Text style={{ color: theme.muted, fontSize: TYPE.secondary }}>{s.attachHint}</Text>
            <Button label={s.preview} onPress={prepare} disabled={message.trim().length === 0} />
          </>
        ) : (
          <>
            <Text accessibilityRole="header" style={styles.heading}>{s.previewTitle}</Text>
            <Panel style={styles.preview}><Text selectable testID="feedback-preview">{preview}</Text></Panel>
            <Button variant="secondary" label={s.edit} onPress={() => setPreview(null)} disabled={busy} />
            <Button label={s.share} onPress={share} disabled={busy} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoid>
  </Screen>;
}

const styles = StyleSheet.create({
  content: { padding: SPACE.lg, gap: SPACE.md },
  input: { minHeight: 120, textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: SPACE.md, alignItems: 'center' },
  label: { flex: 1, fontWeight: '600' },
  heading: { fontSize: TYPE.section, fontWeight: '700' },
  preview: { padding: SPACE.lg },
});
