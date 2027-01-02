import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Text } from '../ui/Text';
import { RADIUS, SPACE, TYPE, useTheme } from '../ui/theme';
import { loadWatermarks, MAX_WATERMARK_LENGTH, rememberWatermark } from './watermarks';

export function ShareWatermarkSheet({ visible, onClose, onQuickShare, onShare }: {
  visible: boolean;
  onClose(): void;
  onQuickShare(): void;
  onShare(watermarks: string[]): void;
}) {
  const theme = useTheme();
  const [saved, setSaved] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    let live = true;
    setChosen([]);
    setDraft('');
    setError('');
    void loadWatermarks().then((values) => { if (live) setSaved(values); }).catch(() => {
      if (live) setError('Saved watermarks could not be loaded.');
    });
    return () => { live = false; };
  }, [visible]);

  const add = async () => {
    const text = draft.trim().replace(/\s+/g, ' ');
    if (!text || busy) return;
    setBusy(true);
    setError('');
    try {
      const values = await rememberWatermark(text);
      setSaved(values);
      setChosen((previous) => previous.includes(values[0]) ? previous : [...previous, values[0]]);
      setDraft('');
    } catch {
      setError('Watermark could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return <BottomSheet visible={visible} title="Share with watermark" onClose={onClose} avoidKeyboard testID="share-watermark-sheet">
    <Text style={{ color: theme.muted, fontSize: TYPE.secondary }}>Select saved watermarks or add text to use on this share.</Text>
    <View style={styles.field}>
      <TextInput value={draft} onChangeText={setDraft} maxLength={MAX_WATERMARK_LENGTH}
        placeholder="Watermark text" placeholderTextColor={theme.muted} accessibilityLabel="Watermark text"
        style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]} />
      <Button variant="secondary" label="Add" onPress={() => void add()} disabled={!draft.trim() || busy} />
    </View>
    <View style={styles.options}>
      {saved.map((text) => {
        const selected = chosen.includes(text);
        return <Pressable key={text} accessibilityRole="button" accessibilityState={{ selected }}
          accessibilityLabel={text} onPress={() => setChosen((previous) => selected ? previous.filter((item) => item !== text) : [...previous, text])}
          style={[styles.option, { backgroundColor: selected ? theme.accent : theme.surface, borderColor: selected ? theme.accent : theme.border }]}>
          <Text style={{ color: selected ? theme.onAccent : theme.text, fontSize: TYPE.secondary }}>{text}</Text>
        </Pressable>;
      })}
    </View>
    {!!error && <Text accessibilityRole="alert" style={{ color: theme.danger }}>{error}</Text>}
    <Button label="Share with watermark" onPress={() => onShare(chosen)} disabled={chosen.length === 0 || busy} />
    <Button variant="secondary" label="Quick share" onPress={onQuickShare} />
  </BottomSheet>;
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  input: { flex: 1, minHeight: 48, borderWidth: 1, borderRadius: RADIUS.sm, paddingHorizontal: SPACE.md, fontSize: TYPE.body },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  option: { minHeight: 44, borderWidth: 1, borderRadius: RADIUS.lg, justifyContent: 'center', paddingHorizontal: 14 },
});
