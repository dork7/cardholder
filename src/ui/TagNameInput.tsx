import { useState } from 'react';
import { LayoutChangeEvent, StyleSheet, TextInput, View } from 'react-native';
import { resolveTag } from '../cards/tags';
import { strings } from '../strings';
import { Button } from './Button';
import { Field, useInputStyle } from './Field';
import { SPACE, useTheme } from './theme';

interface Props {
  tags: readonly string[]; // a typed name that matches one of these picks it instead
  onSubmit: (tag: string) => void;
  onCancel: () => void;
  onChangeName?: (name: string) => void; // for a form that also takes the typed name when it is saved
  invalid?: boolean; // that form refused the name
  onLayout?: (e: LayoutChangeEvent) => void;
}

// Typing a tag that isn't in the list. Cancel on the left, the action on the right.
export function TagNameInput({ tags, onSubmit, onCancel, onChangeName, invalid = false, onLayout }: Props) {
  const theme = useTheme();
  const inputStyle = useInputStyle();
  const [name, setName] = useState('');
  const [error, setError] = useState(false);

  const submit = () => {
    const tag = resolveTag(name, tags);
    setError(tag === null);
    if (tag !== null) onSubmit(tag);
  };

  return (
    <View style={styles.box} onLayout={onLayout} testID="new-tag">
      <Field label={strings.edit.newTag} error={error || invalid ? strings.edit.tagNameError : undefined}>
        <TextInput
          testID="new-tag-name"
          value={name}
          onChangeText={(v) => {
            setName(v);
            setError(false);
            onChangeName?.(v);
          }}
          onSubmitEditing={submit}
          placeholder={strings.edit.newTagPlaceholder}
          placeholderTextColor={theme.muted}
          accessibilityLabel={strings.edit.newTag}
          autoFocus
          returnKeyType="done"
          style={inputStyle}
        />
      </Field>
      <View style={styles.actions}>
        <View style={styles.action}>
          <Button variant="secondary" label={strings.common.cancel} onPress={onCancel} testID="new-tag-cancel" />
        </View>
        <View style={styles.action}>
          <Button label={strings.edit.addTag} onPress={submit} testID="new-tag-submit" />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: SPACE.md },
  actions: { flexDirection: 'row', gap: SPACE.md },
  action: { flex: 1 },
});
