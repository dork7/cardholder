import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useApp } from '../src/app/AppProvider';
import { Person } from '../src/cards/types';
import { PERSON_NAME_MAX_LENGTH } from '../src/config';
import { personName } from '../src/people/names';
import { profileOf } from '../src/profiles/profile';
import { ProfileCard, ProfileCardView } from '../src/profiles/ProfileCard';
import { drawCard } from '../src/profiles/drawCard';
import { fieldsOf } from '../src/cards/batch';
import { strings } from '../src/strings';
import { Button } from '../src/ui/Button';
import { Field, useInputStyle } from '../src/ui/Field';
import { KeyboardAvoid } from '../src/ui/KeyboardAvoid';
import { Panel, Screen } from '../src/ui/Surface';
import { Text } from '../src/ui/Text';
import { SPACE, TYPE, useTheme } from '../src/ui/theme';
import { dialog } from '../src/ui/dialog';

export default function PeopleScreen() {
  const { cards, people, services, refresh } = useApp();
  const router = useRouter();
  const theme = useTheme();
  const inputStyle = useInputStyle();
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const redrawView = useRef<ProfileCardView>(null);
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const photoLoad = useRef<Promise<string | null> | null>(null);
  const start = (person?: Person) => {
    setEditing(person?.id ?? 'new'); setName(person?.name ?? ''); setError(null);
    const profile = person && profileOf(cards, person.id);
    setProfilePhoto(null);
    photoLoad.current = profile ? services.store.loadImage(profile.id, 'profilePhoto').catch(() => null) : null;
    if (photoLoad.current) void photoLoad.current.then(setProfilePhoto);
  };
  const save = async () => {
    const trimmed = personName(name);
    if (!trimmed) { setError(strings.people.invalidName); return; }
    setBusy(true);
    try {
      if (editing === 'new') await services.store.createPerson(trimmed);
      else if (editing) {
        const profile = profileOf(cards, editing);
        if (profile) {
          if (photoLoad.current) setProfilePhoto(await photoLoad.current);
          // Let the edited name reach the capture view before drawing its new front.
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          const front = await drawCard(redrawView);
          await services.store.renamePerson(editing, trimmed);
          await services.store.update(profile.id, { ...fieldsOf(profile), name: trimmed }, { front });
        } else await services.store.renamePerson(editing, trimmed);
      }
      await refresh();
      setEditing(null);
    } catch { setError(strings.people.changeFailed); }
    finally { setBusy(false); }
  };
  const remove = (person: Person) => dialog.alert(strings.people.deleteTitle(person.name),
    profileOf(cards, person.id) ? strings.people.deleteWithProfileBody : strings.people.deleteBody, [
    { text: strings.common.cancel, style: 'cancel' },
    { text: strings.common.delete, style: 'destructive', onPress: () => {
      setBusy(true);
      void services.store.removePerson(person.id).then(refresh).catch(() => Alert.alert(strings.people.changeFailed)).finally(() => setBusy(false));
    } },
  ]);
  const editor = <View style={styles.editor}>
    <Field label={strings.people.name} error={error ?? undefined}>
      <TextInput value={name} onChangeText={(value) => { setName(value); setError(null); }}
        maxLength={PERSON_NAME_MAX_LENGTH} autoFocus autoCorrect={false} autoCapitalize="words" accessibilityLabel={strings.people.name} style={inputStyle} testID="person-name" />
    </Field>
    <View style={styles.actions}>
      <Button variant="secondary" label={strings.common.cancel} onPress={() => setEditing(null)} disabled={busy} />
      <Button label={editing === 'new' ? strings.people.create : strings.people.save} onPress={() => void save()} disabled={busy} testID="save-person" />
    </View>
  </View>;
  const editingProfile = editing && editing !== 'new' ? profileOf(cards, editing) : null;
  return <Screen>
    <KeyboardAvoid>
    {editingProfile?.profile && <View style={styles.capture} pointerEvents="none">
      <ProfileCard ref={redrawView} name={personName(name) ?? name} profile={editingProfile.profile} photo={profilePhoto} now={new Date()} />
    </View>}
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Panel style={styles.panel}>{editing === 'new' ? editor :
        <Button label={strings.people.create} onPress={() => start()} testID="add-person" />}</Panel>
      {people.length === 0 && <Text style={{ color: theme.muted, fontSize: TYPE.body }}>{strings.people.empty}</Text>}
      {people.map((person) => <Panel key={person.id} style={styles.panel}>
        {editing === person.id ? editor : <>
          <Text accessibilityRole="header" style={{ color: theme.text, fontSize: TYPE.section, fontWeight: '700' }}>{person.name}</Text>
          <Text style={{ color: theme.muted, fontSize: TYPE.secondary }}>{strings.people.count(cards.filter((card) => card.personId === person.id).length)}</Text>
          <ProfileButton profileId={profileOf(cards, person.id)?.id} onOpen={(id) => router.push(`/card/${id}`)}
            onCreate={() => router.push(`/profile/new?person=${person.id}`)} personId={person.id} />
          <View style={styles.actions}>
            <Button variant="secondary" label={strings.people.rename} onPress={() => start(person)} testID={`rename-person-${person.id}`} />
            <Button variant="danger" label={strings.common.delete} onPress={() => remove(person)} disabled={busy} testID={`delete-person-${person.id}`} />
          </View>
        </>}
      </Panel>)}
    </ScrollView>
    </KeyboardAvoid>
  </Screen>;
}

// A Person has at most one profile: open it, or start one for them.
function ProfileButton({ profileId, personId, onOpen, onCreate }: { profileId?: string; personId: string; onOpen(id: string): void; onCreate(): void }) {
  return profileId
    ? <Button variant="secondary" label={strings.profiles.open} onPress={() => onOpen(profileId)} testID={`open-profile-${personId}`} />
    : <Button variant="secondary" label={strings.profiles.create} onPress={onCreate} testID={`create-profile-${personId}`} />;
}

const styles = StyleSheet.create({
  content: { padding: SPACE.lg, gap: SPACE.lg },
  panel: { padding: SPACE.lg, gap: SPACE.md },
  editor: { gap: SPACE.md },
  actions: { flexDirection: 'row', gap: SPACE.sm },
  capture: { position: 'absolute', top: -10000 },
});
