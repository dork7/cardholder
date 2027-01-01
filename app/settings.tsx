import { visibleCards } from '../src/cards/visibleCards';
import * as Application from 'expo-application';
import { useFocusEffect, useRouter } from 'expo-router';
import { ReactNode, useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Platform, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { backupIsStale } from '../src/backup/autoBackup';
import { DriveProblem, loadDriveBackup } from '../src/backup/drive/driveBackup';
import { googleAuth } from '../src/backup/drive/googleAuth';
import { useApp } from '../src/app/AppProvider';
import { emergencyInfoAvailable } from '../src/profiles/emergencyInfo';
import { PEOPLE_ENABLED, PROFILES_ENABLED } from '../src/config';
import { ProblemsSettings } from '../src/diagnostics/ProblemsSettings';
import { WidgetSettings } from '../src/widget/WidgetSettings';
import { authenticate, deviceLockAvailable } from '../src/security/deviceAuth';
import { strings } from '../src/strings';
import { showError } from '../src/ui/errorAlert';
import { formatAgo } from '../src/time/dates';
import { canSelfUpdate, clearDownloads } from '../src/update/download';
import {
  cancelUpdateDownload,
  checkForUpdate,
  downloadUpdate,
  getUpdateState,
  installUpdate,
  refreshInstallPermission,
  useUpdateState,
} from '../src/update/updateStore';
import { Button } from '../src/ui/Button';
import { AppearanceToggle } from '../src/ui/AppearanceToggle';
import { TabBar } from '../src/ui/TabBar';
import { Panel, Screen } from '../src/ui/Surface';
import { Text } from '../src/ui/Text';
import { TRACKING, TYPE, useTheme } from '../src/ui/theme';
import { LiveText } from '../src/ui/LiveText';
import { ActionIconName, RetroIcon, RetroIconName } from '../src/ui/RetroIcon';

export default function SettingsScreen() {
  const {
    services,
    cards,
    appLock,
    setAppLock,
    cardBrightness,
    setCardBrightness,
    warnIdShare,
    setWarnIdShare,
  } = useApp();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [lastExportAt, setLastExportAt] = useState<number | null>(null);

  const [notesChangedAt, setNotesChangedAt] = useState<number | null>(null);
  const [documentsChangedAt, setDocumentsChangedAt] = useState<number | null>(null);
  const [deletedCount, setDeletedCount] = useState(0);
  const [staleBackup, setStaleBackup] = useState(false);
  const [backupFailed, setBackupFailed] = useState(false);
  const [driveProblem, setDriveProblem] = useState<DriveProblem | null>(null);

  // Re-read on focus, so coming back from an export shows the new date.
  useFocusEffect(
    useCallback(() => {
      backupIsStale(services.settings, services.store, services.notes).then(setStaleBackup).catch(() => {});
      services.settings.getNumber('autoBackupError').then((value) => setBackupFailed(value === 1)).catch(() => {});
      loadDriveBackup(services.settings).then((config) => setDriveProblem(config?.problem ?? null)).catch(() => {});
      services.settings.getNumber('lastExportAt').then(setLastExportAt).catch(() => {});
      services.notes?.lastChangeAt().then(setNotesChangedAt).catch(() => {});
      services.store.lastChangeAt().then(setDocumentsChangedAt).catch(() => {});
      services.store
        .listRecentlyDeleted()
        .then((deleted) => setDeletedCount(visibleCards(deleted).length))
        .catch(() => {});
    }, [services]),
  );

  const [changingLock, setChangingLock] = useState(false);
  // Both ways need the phone's own lock: turning it on proves it works, turning it off proves it's you.
  const toggleLock = async (on: boolean) => {
    setChangingLock(true);
    try {
      if (on && !(await deviceLockAvailable())) {
        Alert.alert(strings.settings.noDeviceLock);
        return;
      }
      const result = await authenticate(on ? strings.lock.confirmOn : strings.lock.confirmOff, strings.common.cancel);
      if (result === 'success' || (!on && result === 'no-device-lock')) await setAppLock(on);
      else if (result === 'no-device-lock') Alert.alert(strings.settings.noDeviceLock);
    } catch (e) {
      console.warn('Changing the app lock failed', e);
      showError('appLock', e);
    } finally {
      setChangingLock(false);
    }
  };

  return (
    <Screen style={{ paddingTop: insets.top }}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.screenTitle, { color: theme.text }]} accessibilityRole="header">{strings.settings.title}</Text>
        <Section icon="appearance" title={strings.home.appearance}>
          <View style={styles.row}>
            <Text style={[styles.body, styles.rowText, { color: theme.muted }]}>{strings.home.appearanceHint}</Text>
            <AppearanceToggle />
          </View>
        </Section>
        <Section title={strings.tip.title}>
          <Text style={[styles.body, { color: theme.text }]}>{strings.tip.body}</Text>
          <Button variant="secondary" label={strings.tip.title}
            onPress={() => router.push('/tip')} testID="open-tip" />
        </Section>
        <Section icon="lock" title={strings.settings.security}>
          <SwitchRow
            label={strings.settings.appLock}
            hint={strings.settings.appLockHint}
            value={appLock}
            onChange={(on) => void toggleLock(on)}
            disabled={changingLock}
            testID="app-lock-switch"
          />
          <SwitchRow
            label={strings.settings.warnIdShare}
            hint={strings.settings.warnIdShareHint}
            value={warnIdShare}
            onChange={(on) => void setWarnIdShare(on).catch(() => {})}
            testID="warn-id-share-switch"
          />
        </Section>
        <Section icon="present" title={strings.settings.cardView}>
          <SwitchRow
            label={strings.settings.fullBrightness}
            hint={strings.settings.fullBrightnessHint}
            value={cardBrightness}
            onChange={(on) => void setCardBrightness(on).catch(() => {})}
            testID="card-brightness-switch"
          />
        </Section>
        <Section title={strings.tagsScreen.title}>
          <Button
            variant="secondary"
            label={strings.tagsScreen.manage}
            onPress={() => router.push('/tags')}
            testID="manage-tags"
          />
        </Section>
        {PEOPLE_ENABLED && <Section title={strings.people.title}>
          <Button variant="secondary" label={strings.people.manage} onPress={() => router.push('/people')} testID="manage-people" />
        </Section>}
        <Section title={strings.recentlyDeleted.title}>
          <Text style={[styles.caption, { color: theme.muted }]}>{strings.recentlyDeleted.intro}</Text>
          <Button
            variant="secondary"
            label={strings.recentlyDeleted.entry(deletedCount)}
            onPress={() => router.push('/recently-deleted')}
            testID="recently-deleted"
          />
        </Section>
        <Section icon="backup" title={strings.settings.backup}>
          <Text style={[styles.body, { color: theme.muted }]} testID="last-backup">
            {lastExportAt === null
              ? strings.settings.neverBackedUp
              : strings.settings.lastBackup(formatAgo(lastExportAt, Date.now()))}
          </Text>
          {lastExportAt !== null && notesChangedAt !== null && notesChangedAt > lastExportAt && (
            <Text style={[styles.caption, { color: theme.muted }]}>{strings.notes.changesSinceBackup}</Text>
          )}
          {lastExportAt !== null && documentsChangedAt !== null && documentsChangedAt > lastExportAt && (
            <Text style={[styles.caption, { color: theme.muted }]}>{strings.settings.documentsChangedSinceBackup}</Text>
          )}
          {staleBackup && <Text style={[styles.body, { color: theme.text }]}>{strings.autoBackup.stale}</Text>}
          {backupFailed && <Text style={[styles.body, { color: theme.text }]}>{strings.autoBackup.runFailed}</Text>}
          {driveProblem && <Text style={[styles.body, { color: theme.text }]}>{strings.driveBackup.problem[driveProblem]}</Text>}
          {Platform.OS === 'ios' && <Text style={[styles.caption, { color: theme.muted }]}>{strings.autoBackup.ios}</Text>}
          <Button icon="backup" label={strings.settings.exportBackup} onPress={() => router.push('/export')} />
          <Button icon="import" variant="secondary" label={strings.settings.importBackup} onPress={() => router.push('/import')} />
          <Button variant="secondary" label={strings.verify.title} onPress={() => router.push('/verify-backup')} />
          {Platform.OS === 'android' && googleAuth.isAvailable() && <Button variant="secondary" label={strings.driveBackup.title} onPress={() => router.push('/drive-backup')} testID="drive-backup" />}
          {Platform.OS === 'android' && <Button variant="secondary" label={strings.autoBackup.title} onPress={() => router.push('/auto-backup')} />}
        </Section>
        {PROFILES_ENABLED && emergencyInfoAvailable && <Section title={strings.emergency.title}>
          <Button variant="secondary" label={strings.emergency.settings} onPress={() => router.push('/emergency-info')} />
        </Section>}
        {canSelfUpdate && <UpdateSection />}
        {Platform.OS === 'android' && <Section title={strings.widget.title}><WidgetSettings /></Section>}
        <Section title={strings.report.title}>
          <Button variant="secondary" label={strings.feedback.open} onPress={() => router.push('/feedback')} />
          <ProblemsSettings />
        </Section>
        <Section title={strings.settings.about}>
          <Text style={[styles.body, { color: theme.text }]}>{strings.promise}</Text>
          <Button variant="secondary" label={strings.settings.privacyPolicy} onPress={() => router.push('/privacy')} />
          <Text style={[styles.caption, { color: theme.muted }]}>
            {strings.settings.version(Application.nativeApplicationVersion ?? '')}
          </Text>
        </Section>
      </ScrollView>
      <TabBar active="settings" />
    </Screen>
  );
}

// Android copies from GitHub Releases update from here. Nothing is fetched until the user taps Check.
function UpdateSection() {
  const theme = useTheme();
  const update = useUpdateState();

  // An APK left from an earlier visit (installed, or never installed) is only wasted space.
  useEffect(() => {
    if (getUpdateState().status === 'idle') clearDownloads();
  }, []);
  // Coming back from Android's "Install unknown apps" page brings the app to the foreground; it doesn't
  // refocus the screen, so listen for that.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => next === 'active' && refreshInstallPermission());
    return () => sub.remove();
  }, []);

  const failure = 'failure' in update && update.failure;
  const notes = 'manifest' in update ? update.manifest.releaseNotes : '';
  return (
    <Section title={strings.update.title}>
      {update.status === 'available' || update.status === 'downloading' || update.status === 'ready' ? (
        <Text style={[styles.body, { color: theme.text }]} testID="update-version">
          {update.status === 'ready'
            ? strings.update.ready(update.manifest.versionName)
            : strings.update.available(update.manifest.versionName)}
        </Text>
      ) : (
        <Text style={[styles.caption, { color: theme.muted }]}>{strings.update.about}</Text>
      )}
      {notes !== '' && (
        <View style={styles.notes} testID="update-notes">
          <Text style={[styles.caption, { color: theme.muted, fontWeight: '700' }]}>{strings.update.whatsNew}</Text>
          <Text style={[styles.caption, { color: theme.text }]}>{notes}</Text>
        </View>
      )}
      {update.status === 'up-to-date' && (
        <LiveText style={[styles.body, { color: theme.text }]} testID="update-current">
          {strings.update.upToDate}
        </LiveText>
      )}
      {failure && (
        <LiveText style={[styles.caption, { color: theme.danger }]} testID="update-failed">
          {strings.update.failed[failure]}
        </LiveText>
      )}
      {update.status === 'available' ? (
        <Button
          label={strings.update.download(update.manifest.size === null ? null : Math.round(update.manifest.size / 1_000_000))}
          onPress={() => void downloadUpdate()}
          testID="download-update"
        />
      ) : update.status === 'downloading' ? (
        <>
          <Text style={[styles.body, { color: theme.text }]} accessibilityLiveRegion="polite" testID="update-progress">
            {strings.update.downloading(update.progress === null ? null : Math.round(update.progress * 100))}
          </Text>
          <Button variant="secondary" label={strings.update.stop} onPress={cancelUpdateDownload} testID="stop-update" />
        </>
      ) : update.status === 'ready' ? (
        <>
          {update.needsPermission && (
            <Text style={[styles.caption, { color: theme.muted }]} testID="update-permission">
              {strings.update.permissionHint}
            </Text>
          )}
          <Button label={strings.update.install} onPress={installUpdate} testID="install-update" />
          <Text style={[styles.caption, { color: theme.muted }]}>{strings.update.keepsCards}</Text>
        </>
      ) : (
        <Button
          variant="secondary"
          label={update.status === 'checking' ? strings.update.checking : strings.update.check}
          onPress={() => void checkForUpdate()}
          disabled={update.status === 'checking'}
          testID="check-update"
        />
      )}
    </Section>
  );
}

function Section({ title, icon, children }: { title: string; icon?: RetroIconName | ActionIconName; children: ReactNode }) {
  const theme = useTheme();
  return (
    <Panel style={styles.section}>
      <View style={styles.sectionHeading}>
        {icon && <RetroIcon name={icon} size={28} />}
        <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {children}
    </Panel>
  );
}

function SwitchRow(props: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={[styles.body, { color: theme.text }]}>{props.label}</Text>
        <Text style={[styles.caption, { color: theme.muted }]}>{props.hint}</Text>
      </View>
      <Switch
        value={props.value}
        onValueChange={props.onChange}
        disabled={props.disabled}
        trackColor={{ true: theme.accent, false: theme.rosette }}
        // Set the thumb too, or Android paints its own teal one: paper on light, ink on dark.
        thumbColor={props.value ? theme.onAccent : theme.bg}
        accessibilityLabel={props.label}
        accessibilityHint={props.hint}
        testID={props.testID}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, paddingBottom: 32 },
  section: { padding: 16, gap: 12 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: TYPE.section, fontWeight: '700', letterSpacing: TRACKING.tight },
  screenTitle: { fontSize: TYPE.title, fontWeight: '700', letterSpacing: TRACKING.tight },
  body: { fontSize: TYPE.body },
  caption: { fontSize: TYPE.secondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1, gap: 4 },
  notes: { gap: 4 },
});
