import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useApp } from '../src/app/AppProvider';
import { BackupError, BackupSnapshot, decodeBackup, looksLikeBackup } from '../src/backup/backupFile';
import { applySnapshot, findRestoreConflicts, RestoreConflict } from '../src/backup/backupService';
import { recordExport } from '../src/backup/lastExport';
import { strings } from '../src/strings';
import { Button } from '../src/ui/Button';
import { Field, useInputStyle } from '../src/ui/Field';
import { Panel, Screen } from '../src/ui/Surface';
import { Text } from '../src/ui/Text';
import { TYPE, useTheme } from '../src/ui/theme';
import { LiveText } from '../src/ui/LiveText';
import { KeyboardAvoid } from '../src/ui/KeyboardAvoid';

type Step =
  | { kind: 'pick' }
  | { kind: 'unlock'; fileName: string; bytes: Uint8Array }
  | { kind: 'choose'; snapshot: BackupSnapshot; conflicts: RestoreConflict[] };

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

  const restore = async (snapshot: BackupSnapshot, replacements: ReadonlySet<string>) => {
    try {
      const result = await applySnapshot(services.store, snapshot, replacements, services.notes);
      // A restored phone already has a backup: the file we just imported.
      if ((await services.settings.getNumber('lastExportAt')) === null) {
        await recordExport(services.settings, snapshot.exportedAt);
      }
      await refresh();
      Alert.alert(strings.import.done(result.added, result.skipped, result.notesAdded, result.notesSkipped));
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

  const unlock = () => {
    if (step.kind !== 'unlock' || passphrase.length === 0) return;
    return run(async () => {
      try {
        const snapshot = await decodeBackup(step.bytes, passphrase);
        const conflicts = await findRestoreConflicts(services.store, snapshot, services.notes);
        if (conflicts.length) {
          setPassphrase('');
          setSelected(new Set());
          setStep({ kind: 'choose', snapshot, conflicts });
        } else {
          await restore(snapshot, new Set());
        }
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
                  <Button label={strings.import.restore} onPress={() => run(() => restore(step.snapshot, selected))} />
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

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, paddingBottom: 32 },
  group: { padding: 16, gap: 20 },
  body: { fontSize: TYPE.body },
  busy: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, minHeight: 48 },
});
