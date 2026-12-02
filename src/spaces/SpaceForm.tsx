import { useRef, useState } from 'react';
import { TextInput } from 'react-native';
import { useApp } from '../app/AppProvider';
import { strings } from '../strings';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { ChipRow } from '../ui/ChipRow';
import { Field, useInputStyle } from '../ui/Field';
import { useTheme } from '../ui/theme';
import { SpaceNameError } from './spaceStore';
import { CustomSpace, SpaceColor, SPACE_COLORS } from './spaces';

const s = strings.spaces;

export function SpaceForm({ space, onClose, onSaved }: {
  space?: CustomSpace;
  onClose(): void;
  onSaved(space: CustomSpace): void;
}) {
  const { services, refresh } = useApp();
  const theme = useTheme();
  const inputStyle = useInputStyle();
  const [name, setName] = useState(space?.name ?? '');
  const [color, setColor] = useState<SpaceColor>(space?.color ?? 'lavender');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);

  const save = async () => {
    if (writing.current) return;
    writing.current = true;
    setSaving(true);
    setError(undefined);
    try {
      const saved = await services.store.spaces.save(space?.id ?? null, name, color);
      await refresh();
      onSaved(saved);
    } catch (e) {
      setError(e instanceof SpaceNameError ? s.invalidName : s.saveFailed);
    } finally {
      writing.current = false;
      setSaving(false);
    }
  };

  return (
    <BottomSheet visible avoidKeyboard title={space ? s.editSpace : s.newSpace} onClose={() => { if (!writing.current) onClose(); }} testID="space-form">
      <Field label={s.name} error={error}>
        <TextInput style={inputStyle} accessibilityLabel={s.name} value={name} onChangeText={setName} testID="space-name" />
      </Field>
      <Field label={s.color}>
        <ChipRow accessibilityLabel={s.color} chips={SPACE_COLORS.map((key) => ({
          key, label: s.colors[key], swatch: theme.spaceColors[key], selected: color === key,
          onPress: () => setColor(key), testID: `space-colour-${key}`,
        }))} />
      </Field>
      <Button variant="secondary" label={strings.common.cancel} onPress={onClose} disabled={saving} />
      <Button label={space ? s.save : s.create} onPress={save} disabled={saving} testID="save-space" />
    </BottomSheet>
  );
}
