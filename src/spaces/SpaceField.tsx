import { useState } from 'react';
import { strings } from '../strings';
import { Chip, ChipRow } from '../ui/ChipRow';
import { Field } from '../ui/Field';
import { useTheme } from '../ui/theme';
import { SpaceForm } from './SpaceForm';
import { SpaceId } from './spaces';
import { spaceTint, useSpaces } from './useSpaces';

export function SpaceField({ value, onChange }: { value?: SpaceId; onChange(id: SpaceId): void }) {
  const [creating, setCreating] = useState(false);
  const spaces = useSpaces();
  const theme = useTheme();
  const selected = spaces.find(value).id;
  const choices: Chip[] = spaces.all.map((space) => ({
    key: space.id, label: space.name, swatch: spaceTint(space, theme),
    selected: selected === space.id, onPress: () => onChange(space.id), testID: `assign-space-${space.id}`,
  }));
  choices.push({ key: 'new', label: strings.spaces.newSpace, onPress: () => setCreating(true), testID: 'assign-new-space' });
  return <Field label={strings.spaces.label}>
    <ChipRow accessibilityLabel={strings.spaces.label} chips={choices} />
    {creating && <SpaceForm onClose={() => setCreating(false)} onSaved={(space) => {
      onChange(space.id);
      setCreating(false);
    }} />}
  </Field>;
}
