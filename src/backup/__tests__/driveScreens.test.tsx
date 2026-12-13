import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, Platform } from 'react-native';
import DriveBackupScreen from '../../../app/drive-backup';
import ImportScreen from '../../../app/import';
import { strings } from '../../strings';
import { DriveError } from '../drive/driveApi';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn(), push: mockPush, dismissAll: jest.fn(), canDismiss: () => true, replace: jest.fn() }) }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-file-system', () => ({ File: class {} }));

const mockSettings = new Map<string, string>();
const mockServices = {
  noteEditors: { flushAll: async () => {} },
  settings: {
    get: async (key: string) => mockSettings.get(key) ?? null,
    getNumber: async () => null,
    set: async (key: string, value: string) => void mockSettings.set(key, value),
    remove: async (key: string) => void mockSettings.delete(key),
  },
};
jest.mock('../../app/AppProvider', () => ({ useApp: () => ({ services: mockServices, refresh: async () => {} }) }));

const mockController = {
  enable: jest.fn(), runNow: jest.fn(), reconnect: jest.fn(), setAllowMobileData: jest.fn(), disable: jest.fn(), switchMode: jest.fn(),
};
jest.mock('../androidAutoBackup', () => ({
  canDriveBackup: () => true,
  androidDriveBackup: () => mockController,
}));
const mockRestore = { listBackups: jest.fn(), download: jest.fn(), listReadable: jest.fn(), readReadable: jest.fn() };
const mockApply = jest.fn();
const mockConflicts = jest.fn();
jest.mock('../backupService', () => ({
  applySnapshot: (...args: unknown[]) => mockApply(...args),
  findRestoreConflicts: (...args: unknown[]) => mockConflicts(...args),
}));
jest.mock('../drive/driveConnect', () => ({ canRestoreFromDrive: () => true, driveRestore: () => mockRestore }));

const enabledConfig = (overrides = {}) => JSON.stringify({
  frequency: 'daily', allowMobileData: false, email: 'someone@example.com', folderId: 'f', files: ['a'],
  lastRun: Date.now(), problem: null, warnedAt: null, ...overrides,
});
const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

beforeEach(() => {
  jest.clearAllMocks();
  mockRestore.listReadable.mockResolvedValue(null);
  mockConflicts.mockResolvedValue([]);
  mockApply.mockResolvedValue({ added: 3, skipped: 0, notesAdded: 1, notesSkipped: 0 });
  mockSettings.clear();
  Platform.OS = 'android';
});

describe('Drive backup screen', () => {
  const fill = async (passphrase: string, confirmation = passphrase) => {
    await fireEvent.changeText(await screen.findByTestId('drive-passphrase'), passphrase);
    await fireEvent.changeText(screen.getByTestId('drive-confirm'), confirmation);
  };

  test('a passphrase under 12 characters is refused before Google is asked', async () => {
    await render(<DriveBackupScreen />);
    await fill('too short');
    await act(async () => fireEvent.press(screen.getByTestId('drive-enable')));
    expect(screen.getByText(strings.driveBackup.tooShort(12))).toBeTruthy();
    expect(mockController.enable).not.toHaveBeenCalled();
  });

  test('turning on passes the chosen setup and shows the account afterwards', async () => {
    mockController.enable.mockImplementation(async () => { mockSettings.set('driveBackup', enabledConfig()); return 'enabled'; });
    await render(<DriveBackupScreen />);
    await act(async () => fireEvent(screen.getByTestId('drive-mobile-data'), 'valueChange', true));
    await fill('correct horse battery');
    await act(async () => fireEvent.press(screen.getByTestId('drive-enable')));
    expect(mockController.enable).toHaveBeenCalledWith({ frequency: 'daily', allowMobileData: true, mode: 'encrypted', passphrase: 'correct horse battery' });
    expect(alert).toHaveBeenCalledWith(strings.driveBackup.saved);
    expect(screen.getByTestId('drive-status')).toHaveTextContent(strings.driveBackup.on('daily', 'someone@example.com'));
  });

  test('offers an encrypted file or readable folders, encrypted first with its passphrase', async () => {
    await render(<DriveBackupScreen />);
    expect(await screen.findByTestId('drive-mode-encrypted')).toHaveTextContent(`${strings.driveBackup.modeEncrypted}${strings.autoBackup.selected}`);
    expect(screen.getByTestId('drive-mode-readable')).toHaveTextContent(strings.driveBackup.modeReadable);
    expect(screen.getByText(strings.driveBackup.encryptedHint)).toBeTruthy();
    expect(screen.queryByText(strings.driveBackup.readableWarning)).toBeNull();
    expect(screen.getByTestId('drive-passphrase')).toBeTruthy();
  });

  test('readable folders shows the warning, asks for no passphrase and turns on readable mode', async () => {
    mockController.enable.mockImplementation(async () => { mockSettings.set('driveBackup', enabledConfig({ mode: 'readable', files: [] })); return 'enabled'; });
    await render(<DriveBackupScreen />);
    await act(async () => fireEvent.press(await screen.findByTestId('drive-mode-readable')));
    expect(screen.getByTestId('drive-mode-readable')).toHaveTextContent(`${strings.driveBackup.modeReadable}${strings.autoBackup.selected}`);
    expect(screen.getByText(strings.driveBackup.readableWarning)).toBeTruthy();
    expect(screen.queryByText(strings.driveBackup.encryptedHint)).toBeNull();
    expect(screen.queryByTestId('drive-passphrase')).toBeNull();
    expect(screen.queryByTestId('drive-confirm')).toBeNull();
    await act(async () => fireEvent.press(screen.getByTestId('drive-enable')));
    expect(mockController.enable).toHaveBeenCalledWith({ frequency: 'daily', allowMobileData: false, mode: 'readable' });
    expect(alert).toHaveBeenCalledWith(strings.driveBackup.savedReadable);
    expect(screen.getByTestId('drive-mode')).toHaveTextContent(strings.driveBackup.modeOn.readable);
  });

  test('an existing setup says which kind of backup it makes', async () => {
    mockSettings.set('driveBackup', enabledConfig());
    await render(<DriveBackupScreen />);
    expect(await screen.findByTestId('drive-mode')).toHaveTextContent(strings.driveBackup.modeOn.encrypted);
    expect(screen.queryByTestId('drive-mode-readable')).toBeNull();
  });

  test('Add from Drive is offered only in readable mode and opens file review', async () => {
    mockSettings.set('driveBackup', enabledConfig({ mode: 'readable', files: [] }));
    await render(<DriveBackupScreen />);
    await fireEvent.press(await screen.findByTestId('add-from-drive'));
    expect(mockPush).toHaveBeenCalledWith('/batch-add?source=drive');
  });

  test('closing the account chooser changes nothing', async () => {
    mockController.enable.mockResolvedValue('cancelled');
    await render(<DriveBackupScreen />);
    await fill('correct horse battery');
    await act(async () => fireEvent.press(screen.getByTestId('drive-enable')));
    expect(alert).not.toHaveBeenCalled();
    expect(screen.getByTestId('drive-status')).toHaveTextContent(strings.driveBackup.off);
  });

  test('lost access offers reconnect instead of back up now', async () => {
    mockSettings.set('driveBackup', enabledConfig({ problem: 'reconnect' }));
    mockController.reconnect.mockImplementation(async () => { mockSettings.set('driveBackup', enabledConfig()); return 'done'; });
    await render(<DriveBackupScreen />);
    expect(await screen.findByText(strings.driveBackup.problem.reconnect)).toBeTruthy();
    expect(screen.queryByTestId('drive-now')).toBeNull();
    await act(async () => fireEvent.press(screen.getByTestId('drive-reconnect')));
    expect(screen.getByText(strings.driveBackup.backedUp)).toBeTruthy();
    expect(screen.getByTestId('drive-now')).toBeTruthy();
  });

  test('turning off asks whether to keep the Drive backups', async () => {
    mockSettings.set('driveBackup', enabledConfig());
    await render(<DriveBackupScreen />);
    await act(async () => fireEvent.press(await screen.findByTestId('drive-disable')));
    const buttons = alert.mock.calls[0][2]!;
    await act(async () => buttons.find((b) => b.text === strings.driveBackup.keep)!.onPress!());
    expect(mockController.disable).toHaveBeenCalledWith(false);
  });

  describe('switching the kind of backup', () => {
    test('an encrypted setup offers readable folders, and nothing changes until it is chosen', async () => {
      mockSettings.set('driveBackup', enabledConfig());
      await render(<DriveBackupScreen />);
      expect(await screen.findByTestId('drive-switch')).toHaveTextContent(strings.driveBackup.switchTo.readable);
      expect(screen.queryByText(strings.driveBackup.readableWarning)).toBeNull();
      expect(screen.queryByTestId('drive-switch-confirm')).toBeNull();
      expect(mockController.switchMode).not.toHaveBeenCalled();
    });

    test('to readable shows the warning first, then switches', async () => {
      mockSettings.set('driveBackup', enabledConfig());
      mockController.switchMode.mockImplementation(async () => { mockSettings.set('driveBackup', enabledConfig({ mode: 'readable', files: [] })); return 'switched'; });
      await render(<DriveBackupScreen />);
      await act(async () => fireEvent.press(await screen.findByTestId('drive-switch')));
      expect(screen.getByText(strings.driveBackup.readableWarning)).toBeTruthy();
      expect(screen.getByText(strings.driveBackup.switchBody.readable)).toBeTruthy();
      expect(screen.queryByTestId('drive-switch-passphrase')).toBeNull();
      expect(mockController.switchMode).not.toHaveBeenCalled();
      await act(async () => fireEvent.press(screen.getByTestId('drive-switch-confirm')));
      expect(mockController.switchMode).toHaveBeenCalledWith({ mode: 'readable' });
      expect(alert).toHaveBeenCalledWith(strings.driveBackup.switched.readable);
      expect(screen.getByTestId('drive-mode')).toHaveTextContent(strings.driveBackup.modeOn.readable);
      expect(screen.getByTestId('drive-switch')).toHaveTextContent(strings.driveBackup.switchTo.encrypted);
    });

    test('backing out of the switch changes nothing', async () => {
      mockSettings.set('driveBackup', enabledConfig());
      await render(<DriveBackupScreen />);
      await act(async () => fireEvent.press(await screen.findByTestId('drive-switch')));
      await act(async () => fireEvent.press(screen.getByTestId('drive-switch-cancel')));
      expect(screen.queryByText(strings.driveBackup.readableWarning)).toBeNull();
      expect(screen.getByTestId('drive-switch')).toBeTruthy();
      expect(mockController.switchMode).not.toHaveBeenCalled();
    });

    test('to encrypted asks for a passphrase and its confirmation', async () => {
      mockSettings.set('driveBackup', enabledConfig({ mode: 'readable', files: [] }));
      mockController.switchMode.mockImplementation(async () => { mockSettings.set('driveBackup', enabledConfig()); return 'switched'; });
      await render(<DriveBackupScreen />);
      await act(async () => fireEvent.press(await screen.findByTestId('drive-switch')));
      expect(screen.getByText(strings.driveBackup.password(12))).toBeTruthy();
      expect(screen.getByText(strings.driveBackup.switchBody.encrypted)).toBeTruthy();
      const passphrase = screen.getByTestId('drive-switch-passphrase');
      const confirmation = screen.getByTestId('drive-switch-confirmation');

      await fireEvent.changeText(passphrase, 'too short');
      await fireEvent.changeText(confirmation, 'too short');
      await act(async () => fireEvent.press(screen.getByTestId('drive-switch-confirm')));
      expect(screen.getByText(strings.driveBackup.tooShort(12))).toBeTruthy();

      await fireEvent.changeText(passphrase, 'correct horse battery');
      await fireEvent.changeText(confirmation, 'correct horse batteries');
      await act(async () => fireEvent.press(screen.getByTestId('drive-switch-confirm')));
      expect(screen.getByText(strings.export.mismatch)).toBeTruthy();
      expect(mockController.switchMode).not.toHaveBeenCalled();

      await fireEvent.changeText(confirmation, 'correct horse battery');
      await act(async () => fireEvent.press(screen.getByTestId('drive-switch-confirm')));
      expect(mockController.switchMode).toHaveBeenCalledWith({ mode: 'encrypted', passphrase: 'correct horse battery' });
      expect(alert).toHaveBeenCalledWith(strings.driveBackup.switched.encrypted);
      expect(screen.getByTestId('drive-mode')).toHaveTextContent(strings.driveBackup.modeOn.encrypted);
      expect(screen.queryByTestId('drive-switch-passphrase')).toBeNull();
    });

    test('a failed switch says the backup is unchanged', async () => {
      mockSettings.set('driveBackup', enabledConfig());
      mockController.switchMode.mockRejectedValue(new DriveError('network'));
      await render(<DriveBackupScreen />);
      await act(async () => fireEvent.press(await screen.findByTestId('drive-switch')));
      await act(async () => fireEvent.press(screen.getByTestId('drive-switch-confirm')));
      expect(screen.getByText(strings.driveBackup.switchFailed)).toBeTruthy();
      expect(screen.getByTestId('drive-mode')).toHaveTextContent(strings.driveBackup.modeOn.encrypted);
      expect(alert).not.toHaveBeenCalled();
    });

    test('turning off readable backup says the folders go to Drive\'s trash', async () => {
      mockSettings.set('driveBackup', enabledConfig({ mode: 'readable', files: [] }));
      await render(<DriveBackupScreen />);
      await act(async () => fireEvent.press(await screen.findByTestId('drive-disable')));
      expect(alert.mock.calls[0][1]).toBe(strings.driveBackup.disableBodyReadable);
      const buttons = alert.mock.calls[0][2]!;
      await act(async () => buttons.find((b) => b.text === strings.driveBackup.remove)!.onPress!());
      expect(mockController.disable).toHaveBeenCalledWith(true);
    });
  });
});

describe('restore from Google Drive', () => {
  const file = { id: 'b1', name: 'DocKeeper-x.cardholder', size: 2_097_152, createdTime: '2026-11-20T10:00:00Z' };

  test('lists the backups and opens the chosen one for its passphrase', async () => {
    mockRestore.listBackups.mockResolvedValue([file]);
    mockRestore.download.mockResolvedValue(new Uint8Array([1]));
    await render(<ImportScreen />);
    await act(async () => fireEvent.press(screen.getByTestId('import-drive')));
    await act(async () => fireEvent.press(screen.getByTestId('import-drive-b1')));
    expect(mockRestore.download).toHaveBeenCalledWith('b1');
    expect(screen.getByTestId('import-passphrase')).toBeTruthy();
  });

  test('says so when the account has no backups', async () => {
    mockRestore.listBackups.mockResolvedValue([]);
    await render(<ImportScreen />);
    await act(async () => fireEvent.press(screen.getByTestId('import-drive')));
    expect(screen.getByText(strings.driveBackup.restoreNone)).toBeTruthy();
  });

  test('closing the account chooser returns quietly; a failure says what happened', async () => {
    mockRestore.listBackups.mockRejectedValueOnce(new DriveError('cancelled')).mockRejectedValueOnce(new DriveError('network'));
    await render(<ImportScreen />);
    await act(async () => fireEvent.press(screen.getByTestId('import-drive')));
    expect(screen.queryByTestId('import-error')).toBeNull();
    await act(async () => fireEvent.press(screen.getByTestId('import-drive')));
    expect(screen.getByTestId('import-error')).toHaveTextContent(strings.driveBackup.restoreFailed);
  });

  test('an auth failure says Google refused access; a network failure blames the connection', async () => {
    mockRestore.listBackups.mockRejectedValueOnce(new DriveError('auth')).mockRejectedValueOnce(new DriveError('network'));
    await render(<ImportScreen />);
    await act(async () => fireEvent.press(screen.getByTestId('import-drive')));
    expect(screen.getByTestId('import-error')).toHaveTextContent(strings.driveBackup.restoreAuthFailed);
    await act(async () => fireEvent.press(screen.getByTestId('import-drive')));
    expect(screen.getByTestId('import-error')).toHaveTextContent(strings.driveBackup.restoreFailed);
  });

  describe('the readable folder tree (#183)', () => {
    const tree = { spaces: [], documents: 3, notes: 1 };
    const snapshot = { formatVersion: 1, exportedAt: 1, cards: [], folders: [] };

    test('is offered beside the encrypted files, with its document count', async () => {
      mockRestore.listBackups.mockResolvedValue([file]);
      mockRestore.listReadable.mockResolvedValue(tree);
      await render(<ImportScreen />);
      await act(async () => fireEvent.press(screen.getByTestId('import-drive')));
      expect(screen.getByTestId('import-drive-b1')).toBeTruthy();
      expect(screen.getByTestId('import-drive-readable')).toHaveTextContent('Readable folders (3 documents)');
      expect(screen.queryByText(strings.driveBackup.restoreNone)).toBeNull();
    });

    test('restores without a passphrase, and says what it could not read', async () => {
      mockRestore.listBackups.mockResolvedValue([]);
      mockRestore.listReadable.mockResolvedValue({ ...tree, documents: 1 });
      mockRestore.readReadable.mockResolvedValue({ snapshot, skipped: { documents: ['Passport', 'Lease'], notes: [] } });
      await render(<ImportScreen />);
      await act(async () => fireEvent.press(screen.getByTestId('import-drive')));
      expect(screen.queryByText(strings.driveBackup.restoreNone)).toBeNull();
      expect(screen.getByTestId('import-drive-readable')).toHaveTextContent('Readable folders (1 document)');
      await act(async () => fireEvent.press(screen.getByTestId('import-drive-readable')));
      expect(screen.queryByTestId('import-passphrase')).toBeNull();
      expect(mockRestore.readReadable).toHaveBeenCalledWith({ ...tree, documents: 1 });
      expect(mockApply).toHaveBeenCalledWith(undefined, snapshot, new Set(), undefined);
      expect(alert).toHaveBeenCalledWith(strings.import.done(3, 0, 1, 0), "Couldn't restore 2 documents: Passport, Lease.");
    });

    test('items already on the phone get the usual conflict choice', async () => {
      mockRestore.listBackups.mockResolvedValue([]);
      mockRestore.listReadable.mockResolvedValue(tree);
      mockRestore.readReadable.mockResolvedValue({ snapshot, skipped: { documents: [], notes: ['Visa'] } });
      mockConflicts.mockResolvedValue([{ key: 'document:c1', kind: 'document', currentName: 'Old passport', backupName: 'Passport' }]);
      await render(<ImportScreen />);
      await act(async () => fireEvent.press(screen.getByTestId('import-drive')));
      await act(async () => fireEvent.press(screen.getByTestId('import-drive-readable')));
      expect(screen.getByText(strings.import.conflictHint)).toBeTruthy();
      expect(screen.getByTestId('import-skipped')).toHaveTextContent("Couldn't restore 1 note: Visa.");
      await act(async () => fireEvent.press(screen.getByLabelText(strings.import.replaceNamed('Old passport'))));
      await act(async () => fireEvent.press(screen.getByText(strings.import.restore)));
      expect(mockApply).toHaveBeenCalledWith(undefined, snapshot, new Set(['document:c1']), undefined);
    });

    test('a Drive failure while reading the folders says so', async () => {
      mockRestore.listBackups.mockResolvedValue([]);
      mockRestore.listReadable.mockResolvedValue(tree);
      mockRestore.readReadable.mockRejectedValue(new DriveError('network'));
      await render(<ImportScreen />);
      await act(async () => fireEvent.press(screen.getByTestId('import-drive')));
      await act(async () => fireEvent.press(screen.getByTestId('import-drive-readable')));
      expect(screen.getByTestId('import-error')).toHaveTextContent(strings.driveBackup.restoreFailed);
      expect(mockApply).not.toHaveBeenCalled();
    });
  });
});
