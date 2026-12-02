import { useFocusEffect } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useCallback, useRef, useState } from 'react';
import { AppState, Linking, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useApp } from '../src/app/AppProvider';
import { canNotifyEmergency, emergencyPreview, getEmergencyProfile, setEmergencyProfile } from '../src/profiles/emergencyInfo';
import { strings } from '../src/strings';
import { Button } from '../src/ui/Button';
import { ChipRow } from '../src/ui/ChipRow';
import { LiveText } from '../src/ui/LiveText';
import { Panel, Screen } from '../src/ui/Surface';
import { Text } from '../src/ui/Text';
import { TYPE, useTheme } from '../src/ui/theme';

const s = strings.emergency;

export default function EmergencySettings() {
  const { services, cards } = useApp();
  const theme = useTheme();
  const profiles = cards.filter((card) => card.profile !== undefined);
  const [enabled, setEnabled] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [permission, setPermission] = useState(canNotifyEmergency);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const writing = useRef(false);
  const current = profiles.find((card) => card.id === (enabled ?? chosen)) ?? profiles[0];
  const data = emergencyPreview(current);

  useFocusEffect(useCallback(() => {
    let live = true;
    const update = () => {
      setPermission(canNotifyEmergency());
      void getEmergencyProfile(services.settings).then((id) => {
        if (!live || writing.current) return;
        setEnabled(id);
        setLoaded(true);
      }).catch(() => { if (live) setFailed(true); });
    };
    update();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') update(); });
    return () => { live = false; sub.remove(); };
  }, [services]) );

  const toggle = async (on: boolean) => {
    if (!loaded || writing.current || (on && !data)) return;
    writing.current = true;
    setBusy(true);
    setFailed(false);
    try {
      if (on && !canNotifyEmergency()) {
        const currentPermissions = await Notifications.getPermissionsAsync();
        if (!currentPermissions.granted && currentPermissions.canAskAgain) await Notifications.requestPermissionsAsync();
        if (!canNotifyEmergency()) { setPermission(false); return; }
        setPermission(true);
      }
      await setEmergencyProfile(services.settings, on ? current : null);
      setEnabled(on ? current.id : null);
    } catch {
      setFailed(true);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };

  return <Screen>
    <ScrollView contentContainerStyle={styles.content}>
      <Text>{s.warning}</Text>
      {!profiles.length && <Text style={{ color: theme.muted }}>{s.empty}</Text>}
      {!enabled && profiles.length > 0 && <ChipRow accessibilityLabel={s.pick} chips={profiles.map((profile) => ({
        key: profile.id, label: profile.name, selected: current?.id === profile.id, onPress: () => setChosen(profile.id),
      }))} />}
      {data && <Panel style={styles.preview}>
        <Text accessibilityRole="header" style={styles.heading}>{s.preview}</Text>
        <Text>{data.name}</Text>
        {!!data.bloodGroup && <Text>{strings.profiles.bloodGroup} · {data.bloodGroup}</Text>}
        {data.allergies.length > 0 && <Text>{strings.profiles.allergies} · {data.allergies.join(', ')}</Text>}
        {data.conditions.length > 0 && <Text>{strings.profiles.conditions} · {data.conditions.join(', ')}</Text>}
        {data.contact && <Text>{s.contact} · {data.contact.name} · {data.contact.phone}</Text>}
      </Panel>}
      <View style={styles.toggle}>
        <Text style={styles.label}>{s.enable}</Text>
        <Switch accessibilityLabel={s.enable} value={!!enabled} disabled={!loaded || busy || (!data && !enabled)}
          onValueChange={toggle} trackColor={{ true: theme.accent }} testID="emergency-enable" />
      </View>
      {!permission && <>
        <Text style={{ color: theme.muted }}>{s.notifications}</Text>
        <Button variant="secondary" label={s.openSettings} onPress={() => void Linking.openSettings()} />
      </>}
      {failed && <LiveText style={{ color: theme.danger }}>{s.failed}</LiveText>}
    </ScrollView>
  </Screen>;
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16 },
  preview: { padding: 16, gap: 8 },
  heading: { fontSize: TYPE.section, fontWeight: '700' },
  toggle: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  label: { flex: 1, fontWeight: '600' },
});
