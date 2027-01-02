import { useFocusEffect } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useCallback, useRef, useState } from 'react';
import { AppState, Linking, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useApp } from '../src/app/AppProvider';
import {
  canNotifyEmergency, defaultEmergencyFields, EmergencyChoice, EmergencyField, emergencyFields,
  emergencyPreview, getEmergencyChoices, setEmergencyChoices,
} from '../src/profiles/emergencyInfo';
import { strings } from '../src/strings';
import { Button } from '../src/ui/Button';
import { ChipRow } from '../src/ui/ChipRow';
import { LiveText } from '../src/ui/LiveText';
import { Panel, Screen } from '../src/ui/Surface';
import { Text } from '../src/ui/Text';
import { SPACE, TYPE, useTheme } from '../src/ui/theme';

const s = strings.emergency;
const labels: Record<EmergencyField, string> = {
  bloodGroup: strings.profiles.bloodGroup, allergies: strings.profiles.allergies,
  conditions: strings.profiles.conditions, contact: s.contact,
  dateOfBirth: strings.profiles.dateOfBirth, address: strings.profiles.address, email: strings.profiles.email,
};

export default function EmergencySettings() {
  const { services, cards } = useApp();
  const theme = useTheme();
  const profiles = cards.filter((card) => card.profile !== undefined);
  const [saved, setSaved] = useState<EmergencyChoice[]>([]);
  const [draft, setDraft] = useState<EmergencyChoice[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const [permission, setPermission] = useState(canNotifyEmergency);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const writing = useRef(false);
  const selected = draft.find((choice) => choice.id === selectedId) ?? draft[0];
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);

  useFocusEffect(useCallback(() => {
    let live = true;
    setPermission(canNotifyEmergency());
    void getEmergencyChoices(services.settings).then((choices) => {
      if (!live || writing.current) return;
      setSaved(choices);
      setDraft(choices);
      setLoaded(true);
    }).catch(() => { if (live) setFailed(true); });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setPermission(canNotifyEmergency());
    });
    return () => { live = false; sub.remove(); };
  }, [services]));

  const publish = async (choices: EmergencyChoice[], after: () => void, askPermission = false) => {
    if (!loaded || writing.current) return;
    writing.current = true;
    setBusy(true);
    setFailed(false);
    try {
      if (askPermission && choices.length && !canNotifyEmergency()) {
        const current = await Notifications.getPermissionsAsync();
        if (!current.granted && current.canAskAgain) await Notifications.requestPermissionsAsync();
        const allowed = canNotifyEmergency();
        setPermission(allowed);
        if (!allowed) return;
      }
      await setEmergencyChoices(services.settings, choices, profiles);
      setSaved(choices);
      after();
    } catch {
      setFailed(true);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };

  const remove = (id: string) => {
    const remaining = draft.filter((choice) => choice.id !== id);
    if (saved.some((choice) => choice.id === id)) {
      void publish(saved.filter((choice) => choice.id !== id), () => setDraft(remaining));
    } else setDraft(remaining);
  };

  const toggleField = (field: EmergencyField) => {
    setDraft((choices) => choices.map((choice) => choice.id === selected?.id ? {
      ...choice,
      fields: choice.fields.includes(field) ? choice.fields.filter((value) => value !== field) : [...choice.fields, field],
    } : choice));
  };

  return <Screen>
    <ScrollView contentContainerStyle={styles.content}>
      <Text>{s.warning}</Text>
      {!profiles.length && <Text style={{ color: theme.muted }}>{s.empty}</Text>}
      <ChipRow accessibilityLabel={s.pick} chips={profiles.map((profile) => {
        const included = draft.some((choice) => choice.id === profile.id);
        return {
          key: profile.id, label: profile.name, selected: selected?.id === profile.id,
          testID: `emergency-profile-${profile.id}`, onPress: () => {
            if (!loaded || busy) return;
            setSelectedId(profile.id);
            if (!included) setDraft((choices) => [...choices, { id: profile.id, fields: defaultEmergencyFields }]);
          },
        };
      })} />
      {selected && <Panel style={styles.panel}>
        <Text accessibilityRole="header" style={styles.heading}>{s.fieldsFor(profiles.find((card) => card.id === selected.id)?.name ?? '')}</Text>
        {emergencyFields.map((field) => <View key={field} style={styles.field}>
          <Text style={styles.fieldLabel}>{labels[field]}</Text>
          <Switch accessibilityLabel={labels[field]} value={selected.fields.includes(field)} disabled={busy}
            onValueChange={() => toggleField(field)} trackColor={{ true: theme.accent }} testID={`emergency-field-${field}`} />
        </View>)}
        <Button variant="secondary" label={s.remove} disabled={busy} onPress={() => remove(selected.id)} testID="emergency-remove" />
      </Panel>}
      {draft.length > 0 && <Text accessibilityRole="header" style={styles.heading}>{s.preview}</Text>}
      {draft.map((choice) => {
        const data = emergencyPreview(profiles.find((card) => card.id === choice.id), choice.fields);
        if (!data) return null;
        return <Panel key={choice.id} style={styles.panel}>
          <Text accessibilityRole="header" style={styles.heading}>{data.name}</Text>
          {!!data.bloodGroup && <Text>{labels.bloodGroup} · {data.bloodGroup}</Text>}
          {data.allergies.length > 0 && <Text>{labels.allergies} · {data.allergies.join(', ')}</Text>}
          {data.conditions.length > 0 && <Text>{labels.conditions} · {data.conditions.join(', ')}</Text>}
          {data.contact && <Text>{s.contact} · {data.contact.name} · {data.contact.phone}</Text>}
          {data.dateOfBirth && <Text>{labels.dateOfBirth} · {data.dateOfBirth}</Text>}
          {data.address && <Text>{labels.address} · {data.address}</Text>}
          {data.email && <Text>{labels.email} · {data.email}</Text>}
        </Panel>;
      })}
      {!permission && <>
        <Text style={{ color: theme.muted }}>{s.notifications}</Text>
        <Button variant="secondary" label={s.openSettings} onPress={() => void Linking.openSettings()} />
      </>}
      {failed && <LiveText style={{ color: theme.danger }}>{s.failed}</LiveText>}
      <View style={styles.actions}>
        {saved.length > 0 && <Button variant="secondary" label={s.off} disabled={busy} testID="emergency-off"
          onPress={() => void publish([], () => setDraft([]))} />}
        {!!draft.length && <Button label={saved.length ? s.save : s.enable} disabled={!changed || !loaded || busy}
          testID="emergency-enable" onPress={() => void publish(draft, () => {}, true)} />}
      </View>
    </ScrollView>
  </Screen>;
}

const styles = StyleSheet.create({
  content: { padding: SPACE.lg, gap: SPACE.lg },
  panel: { padding: SPACE.lg, gap: SPACE.sm },
  heading: { fontSize: TYPE.section, fontWeight: '700' },
  actions: { gap: SPACE.sm },
  field: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: SPACE.md },
  fieldLabel: { flex: 1 },
});
