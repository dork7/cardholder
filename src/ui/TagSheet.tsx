import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { normalizeTags, resolveTag, sameTag } from '../cards/tags';
import { strings } from '../strings';
import { Button } from './Button';
import { LiveText } from './LiveText';
import { BottomSheet } from './BottomSheet';
import { FONT, Text } from './Text';
import { RADIUS, SPACE, TRACKING, TYPE, useTheme } from './theme';

interface Props {
  visible: boolean;
  title: string;
  existing: readonly string[]; // the tags to pick from
  selected?: readonly string[]; // current tags when replacing a single item's set
  mode?: 'add' | 'replace';
  onApply: (tags: string[]) => void;
  onClose: () => void;
}

// A sheet from the bottom for adding tags to one card or to the cards picked in the Documents list: tap any
// number of the tags already in use, or type new ones, then add them all at once.
export function TagSheet({ visible, title, existing, selected = [], mode = 'add', onApply, onClose }: Props) {
  const theme = useTheme();
  const [chosen, setChosen] = useState<string[]>([]);
  const [typed, setTyped] = useState<string[]>([]); // new tags typed in this sheet, shown with the others
  const [draft, setDraft] = useState('');
  const [refused, setRefused] = useState(false); // the typed name is too long

  // Additive sheets start empty; an editor opens with its saved tags selected.
  useEffect(() => {
    if (!visible) return;
    setChosen(mode === 'replace' ? [...selected] : []);
    setTyped([]);
    setDraft('');
    setRefused(false);
  }, [visible, mode]);

  const options = normalizeTags([...existing, ...selected, ...typed]);
  const isChosen = (tag: string) => chosen.some((t) => sameTag(t, tag));
  const toggle = (tag: string) =>
    setChosen((current) => (current.some((t) => sameTag(t, tag)) ? current.filter((t) => !sameTag(t, tag)) : [...current, tag]));

  // A typed tag joins the list already chosen; one matching an existing tag, ignoring case, picks that one.
  const draftTag = resolveTag(draft, options); // null when blank or too long
  const withDraft = draftTag !== null && !isChosen(draftTag) ? [...chosen, draftTag] : chosen;
  const draftRefused = draftTag === null && draft.trim() !== '';
  const addDraft = () => {
    if (draftRefused) return setRefused(true);
    setDraft('');
    if (draftTag === null) return;
    setTyped((current) => [...current, draftTag]);
    setChosen(withDraft);
  };
  // A tag typed but not added yet counts too, so the button never drops it.
  const apply = () => (draftRefused ? setRefused(true) : onApply(withDraft));

  return (
    <BottomSheet visible={visible} onClose={onClose} avoidKeyboard style={styles.sheet} testID="tag-sheet">
      <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
        {title}
      </Text>

      <View style={[styles.field, { backgroundColor: theme.surface, borderColor: theme.rosette }]}>
        <TextInput
          value={draft}
          onChangeText={(name) => {
            setDraft(name);
            setRefused(false);
          }}
          onSubmitEditing={addDraft}
          submitBehavior="submit"
          placeholder={strings.tags.newPlaceholder}
          placeholderTextColor={theme.muted}
          accessibilityLabel={strings.tags.newPlaceholder}
          autoCapitalize="words"
          returnKeyType="done"
          style={[styles.input, { color: theme.text }]}
          testID="tag-input"
        />
        <Pressable
          onPress={addDraft}
          disabled={draft.trim() === ''}
          accessibilityRole="button"
          accessibilityLabel={strings.tags.addNew}
          accessibilityState={{ disabled: draft.trim() === '' }}
          testID="tag-input-add"
          style={({ pressed }) => [styles.addNew, { opacity: draft.trim() === '' ? 0.4 : pressed ? 0.7 : 1 }]}
        >
          <Text style={[styles.addNewText, { color: theme.text }]}>{strings.tags.addNew}</Text>
        </Pressable>
      </View>

      {refused && <LiveText style={{ color: theme.danger, fontSize: TYPE.secondary }}>{strings.edit.tagNameError}</LiveText>}

      <ScrollView style={styles.list} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
        {options.length === 0 ? (
          <Text style={{ color: theme.muted, fontSize: TYPE.secondary }}>{strings.tags.none}</Text>
        ) : (
          options.map((tag) => {
            const on = isChosen(tag);
            return (
              <Pressable
                key={tag}
                onPress={() => toggle(tag)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                testID={`tag-option-${tag}`}
                style={({ pressed }) => [
                  styles.chip,
                  { backgroundColor: on ? theme.accent : theme.surface, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Text style={[styles.chipText, { color: on ? theme.onAccent : theme.text }]} numberOfLines={1}>
                  {tag}
                </Text>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      <Button variant="secondary" label={strings.common.cancel} onPress={onClose} testID="tag-sheet-cancel" />
      <Button
        label={mode === 'replace' ? strings.tags.save : strings.tags.apply(withDraft.length)}
        disabled={mode === 'add' && withDraft.length === 0 && !draftRefused}
        onPress={apply}
        testID="tag-sheet-apply"
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: SPACE.md, maxHeight: '80%' },
  title: { fontSize: TYPE.section, fontWeight: '700', letterSpacing: TRACKING.tight, paddingHorizontal: SPACE.xs },
  field: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: RADIUS.sm, borderWidth: 1, paddingLeft: SPACE.lg, paddingRight: 6 },
  input: { flex: 1, minHeight: 48, fontSize: TYPE.body, fontFamily: FONT.regular },
  addNew: { minHeight: 44, paddingHorizontal: 14, borderRadius: RADIUS.sm, justifyContent: 'center' },
  addNewText: { fontSize: TYPE.secondary, fontWeight: '700' },
  list: { flexGrow: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  chip: { minHeight: 44, borderRadius: RADIUS.sm, paddingHorizontal: 14, justifyContent: 'center', maxWidth: '100%' },
  chipText: { fontSize: TYPE.secondary, fontWeight: '700' },
});
