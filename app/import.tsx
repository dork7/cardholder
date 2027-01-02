import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { clearEmergencyChoices } from '../src/profiles/emergencyInfo';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useApp } from '../src/app/AppProvider';
import { BackupError, BackupSnapshot, decodeBackup, looksLikeBackup } from '../src/backup/backupFile';
import { applySnapshot, findRestoreConflicts, RestoreConflict } from '../src/backup/backupService';
import { recordExport } from '../src/backup/lastExport';
import { DriveError, DriveFile } from '../src/backup/drive/driveApi';
import { ReadableRestore, ReadableTree } from '../src/backup/drive/readableRestore';
import { canRestoreFromDrive, driveRestore } from '../src/backup/drive/driveConnect';
import { strings } from '../src/strings';
import { formatDate } from '../src/time/dates';
import { Button } from '../src/ui/Button';
import { Field, useInputStyle } from '../src/ui/Field';
import { Panel, Screen } from '../src/ui/Surface';
import { Text } from '../src/ui/Text';
import { SPACE, TYPE, useTheme } from '../src/ui/theme';
import { LiveText } from '../src/ui/LiveText';
import { KeyboardAvoid } from '../src/ui/KeyboardAvoid';
import { notify } from '../src/ui/dialog';

type Step =
  | { kind: 'pick' }
  | { kind: 'drive'; files: DriveFile[] | null; readable: ReadableTree | null } // files null while the list loads
  | { kind: 'unlock'; fileName: string; bytes: Uint8Array }
  | { kind: 'choose'; snapshot: BackupSnapshot; conflicts: RestoreConflict[]; skipped: Skipped };

// What a readable Drive restore couldn't read (#183); nothing for a .cardholder file.
type Skipped = ReadableRestore['skipped'] | null;

export default function ImportScreen() {
  const { services, refresh } = useApp();
  const router = useRouter();
  const theme = useTheme();
  const inputStyle = useInputStyle();
  const [step, setStep] = useState<Step>({ kind: 'pick' });
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [driveAvailable] = useState(() => Platform.OS === 'android' && canRestoreFromDrive());
  const drive = useRef<ReturnType<typeof driveRestore> | null>(null);

  const pickFile = async () => {
    setError(null);
    let result: DocumentPicker.DocumentPickerResult;
    try {
      // Any type: .cardholder has no registered MIME type, so filtering would hide the backups.
      result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
    } catch {
      setError(strings.import.failed);
      return;
    }
    if (result.canceled) return;
    const asset = result.assets[0];
    const file = new File(asset.uri);
    try {
      setPassphrase('');
      const bytes = await file.bytes();
      // Say so straight away, not after the user has typed a passphrase (#98).
      if (!looksLikeBackup(bytes)) setError(strings.import.errors['not-a-backup']);
      else setStep({ kind: 'unlock', fileName: asset.name, bytes });
    } catch {
      setError(strings.import.failed);
    } finally {
      try {
        file.delete();
      } catch {
        // The picker's cache copy; the OS clears it eventually.
      }
    }
  };

  const restore = async (snapshot: BackupSnapshot, replacements: ReadonlySet<string>, skipped: Skipped) => {
    try {
      await clearEmergencyChoices(services.settings);
      const result = await applySnapshot(services.store, snapshot, replacements, services.notes);
      // A restored phone already has a backup: the file we just imported.
      if ((await services.settings.getNumber('lastExportAt')) === null) {
        await recordExport(services.settings, snapshot.exportedAt);
      }
      await refresh();
      const done = strings.import.done(result.added, result.skipped, result.notesAdded, result.notesSkipped);
      const notRead = skippedMessage(skipped);
      // Anything not restored needs reading, so it stays a dialog; a clean restore is a notice.
      if (notRead) Alert.alert(done, notRead);
      else notify(done);
      // Nothing to pop when Import is the only screen (a backup opened from outside the app).
      if (router.canDismiss()) router.dismissAll();
      else router.replace('/');
    } catch (e) {
      console.warn('Import failed', e);
      Alert.alert(strings.import.failed);
    }
  };

  const run = async (action: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  // Restore from Google Drive (ADR-0010): the account chooser, then the backups in its folder.
  const openDrive = async () => {
    setError(null);
    setStep({ kind: 'drive', files: null, readable: null });
    const source = driveRestore();
    drive.current = source;
    try {
      // The encrypted files and the readable folder tree, whichever this account has.
      const files = await source.listBackups();
      setStep({ kind: 'drive', files, readable: await source.listReadable() });
    } catch (e) {
      setStep({ kind: 'pick' });
      if (e instanceof DriveError && e.kind === 'cancelled') return;
      setError(driveFailure(e));
    }
  };

  const pickDriveFile = (file: DriveFile) => {
    const source = drive.current;
    if (!source) return;
    return run(async () => {
      try {
        const bytes = await source.download(file.id);
        setPassphrase('');
        setStep({ kind: 'unlock', fileName: driveLabel(file), bytes });
      } catch (e) {
        setError(driveFailure(e));
      }
    });
  };

  // The readable folders: no passphrase, straight to the usual conflicts and restore.
  const pickReadable = (tree: ReadableTree) => {
    const source = drive.current;
    if (!source) return;
    return run(async () => {
      let read: ReadableRestore;
      try {
        read = await source.readReadable(tree);
      } catch (e) {
        setError(e instanceof BackupError ? strings.import.errors[e.code] : driveFailure(e));
        return;
      }
      try {
        await proceed(read.snapshot, read.skipped);
      } catch {
        setError(strings.import.failed);
      }
    });
  };

  // A checked snapshot: ask about items already on the phone, or restore straight away.
  const proceed = async (snapshot: BackupSnapshot, skipped: Skipped) => {
    const conflicts = await findRestoreConflicts(services.store, snapshot, services.notes);
    if (conflicts.length) {
      setPassphrase('');
      setSelected(new Set());
      setStep({ kind: 'choose', snapshot, conflicts, skipped });
    } else {
      await restore(snapshot, new Set(), skipped);
    }
  };

  const unlock = () => {
    if (step.kind !== 'unlock' || passphrase.length === 0) return;
    return run(async () => {
      try {
        await proceed(await decodeBackup(step.bytes, passphrase), null);
      } catch (e) {
        setError(e instanceof BackupError ? strings.import.errors[e.code] : strings.import.failed);
      }
    });
  };

  const toggleReplacement = (key: string) => setSelected((previous) => {
    const next = new Set(previous);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  const readable = step.kind === 'drive' ? step.readable : null;

  const busyRow = (
    <View style={styles.busy}>
      <ActivityIndicator color={theme.accent} />
      <LiveText style={[styles.body, { color: theme.muted }]}>{strings.import.working}</LiveText>
    </View>
  );

  return (
    <Screen>
      <KeyboardAvoid>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {step.kind === 'pick' && <Button icon="import" label={strings.import.pickFile} onPress={pickFile} testID="import-pick" />}
          {step.kind === 'pick' && driveAvailable &&
            <Button icon="backup" variant="secondary" label={strings.driveBackup.restore} onPress={openDrive} testID="import-drive" />}

          {step.kind === 'drive' && (
            step.files === null || busy ? (
              <View style={styles.busy}>
                <ActivityIndicator color={theme.accent} />
                <LiveText style={[styles.body, { color: theme.muted }]}>
                  {step.files === null ? strings.driveBackup.restoreLoading : strings.import.working}
                </LiveText>
              </View>
            ) : (
              <>
                {step.files.length === 0 && !step.readable &&
                  <Text style={[styles.body, { color: theme.text }]}>{strings.driveBackup.restoreNone}</Text>}
                {readable && <Button variant="secondary" label={strings.driveBackup.restoreReadable(readable.documents)}
                  onPress={() => pickReadable(readable)} testID="import-drive-readable" />}
                {step.files.map((file) => (
                  <Button key={file.id} variant="secondary" label={driveLabel(file)} onPress={() => pickDriveFile(file)} testID={`import-drive-${file.id}`} />
                ))}
                <Button icon="import" variant="secondary" label={strings.import.pickFile} onPress={pickFile} />
              </>
            )
          )}

          {step.kind === 'unlock' && (
            <>
              <Panel style={styles.group}>
                <Text style={[styles.body, { color: theme.text }]}>{strings.import.fileChosen(step.fileName)}</Text>
                <Field label={strings.import.passphrase}>
                  <TextInput
                    value={passphrase}
                    onChangeText={setPassphrase}
                    onSubmitEditing={unlock}
                    returnKeyType="done"
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    accessibilityLabel={strings.import.passphrase}
                    style={inputStyle}
                    testID="import-passphrase"
                  />
                </Field>
              </Panel>
              {busy ? (
                busyRow
              ) : (
                <>
                  <Button label={strings.import.unlock} onPress={unlock} disabled={passphrase.length === 0} testID="import-unlock" />
                  <Button icon="import" variant="secondary" label={strings.import.pickFile} onPress={pickFile} />
                </>
              )}
            </>
          )}

          {step.kind === 'choose' && (
            <>
              {busy ? (
                busyRow
              ) : (
                <>
                  {skippedMessage(step.skipped) &&
                    <Text style={[styles.body, { color: theme.danger }]} testID="import-skipped">{skippedMessage(step.skipped)}</Text>}
                  <Text style={[styles.body, { color: theme.text }]}>{strings.import.conflictHint}</Text>
                  <Button variant="secondary" label={strings.import.replaceAll} onPress={() => setSelected(new Set(step.conflicts.map(({ key }) => key)))} />
                  {step.conflicts.map(({ key, kind, currentName, backupName }) => (
                    <Panel style={styles.group} key={key}>
                      <Text style={styles.body}>{strings.import.conflictNames(strings.import.conflictKind[kind], currentName, backupName)}</Text>
                      <Button
                        variant="secondary"
                        label={selected.has(key) ? strings.import.keepCurrent : strings.import.replaceOne}
                        accessibilityLabel={selected.has(key) ? strings.import.keepNamed(currentName) : strings.import.replaceNamed(currentName)}
                        onPress={() => toggleReplacement(key)}
                      />
                    </Panel>
                  ))}
                  {selected.size > 0 && <Text style={[styles.body, { color: theme.danger }]}>{strings.import.replacementWarning(selected.size)}</Text>}
                  <Button variant="secondary" label={strings.common.cancel} onPress={() => setStep({ kind: 'pick' })} />
                  <Button label={strings.import.restore} onPress={() => run(() => restore(step.snapshot, selected, step.skipped))} />
                </>
              )}
            </>
          )}

          {error && (
            <LiveText style={[styles.body, { color: theme.danger }]} testID="import-error">
              {error}
            </LiveText>
          )}
        </ScrollView>
      </KeyboardAvoid>
    </Screen>
  );
}

// Auth refusals ask the user to allow access; everything else blames the connection.
const driveFailure = (e: unknown) =>
  e instanceof DriveError && e.kind === 'auth' ? strings.driveBackup.restoreAuthFailed : strings.driveBackup.restoreFailed;

const skippedMessage = (skipped: Skipped) =>
  skipped && skipped.documents.length + skipped.notes.length > 0 ? strings.driveBackup.restoreSkipped(
    skipped.documents.length, skipped.documents.join(', '), skipped.notes.length, skipped.notes.join(', ')) : null;

const driveLabel = (file: DriveFile) =>
  strings.driveBackup.restoreItem(formatDate(Date.parse(file.createdTime)), `${Math.max(0.1, file.size / 1_048_576).toFixed(1)} MB`);

const styles = StyleSheet.create({
  content: { padding: SPACE.lg, gap: SPACE.lg, paddingBottom: SPACE.xxl },
  group: { padding: SPACE.lg, gap: 20 },
  body: { fontSize: TYPE.body },
  busy: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACE.md, minHeight: 48 },
});
