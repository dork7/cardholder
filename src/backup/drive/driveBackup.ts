import { CardStore } from '../../cards/cardStore';
import { DRIVE_BACKUPS_KEPT, DRIVE_FOLDER_NAME, DRIVE_OVERDUE_DAYS, MIN_DRIVE_PASSPHRASE_LENGTH } from '../../config';
import { NoteStore } from '../../notes/noteStore';
import { Settings } from '../../storage/settings';
import { BackupFrequency, backupInterval } from '../autoBackup';
import { encodeBackup } from '../backupFile';
import { buildSnapshot } from '../backupService';
import { recordExport } from '../lastExport';
import { DriveClient, DriveError, DriveFile } from './driveApi';
import { GoogleAuth } from './googleAuth';
import { emptyMirror, isMirrorState, mirrorLibrary, MirrorState } from './readableMirror';
import { ReadDeps, readReadableTree, ReadableTree, scanReadableTree } from './readableRestore';

// Automatic backup to the user's own Google Drive (ADR-0010). The same passphrase-encrypted file as
// the folder backup, uploaded to a visible "Doc Keeper Backups" folder. Runs on the shared background
// task; never fails silently: a streak of failures (or Wi-Fi never turning up) past
// DRIVE_OVERDUE_DAYS raises one notification.

// What the user needs to do about the last failed run, shown on the backup screens.
export type DriveProblem = 'reconnect' | 'full' | 'failed';

export interface DriveBackupConfig {
  frequency: BackupFrequency;
  allowMobileData: boolean;
  email: string;
  folderId: string;
  // 'encrypted' (default) uploads the passphrase-encrypted .cardholder file. 'readable' mirrors the
  // app's Spaces, documents and notes as plain folders and files (readableMirror.ts). A stored
  // setting without a mode loads as 'encrypted'.
  mode: 'encrypted' | 'readable';
  files: string[]; // Drive ids of the backups this setup uploaded, oldest first. Only these are ever deleted.
  // Readable mode: the Drive ids of the tree this setup made. Only these are ever changed.
  // Encrypted mode: Space folders left over from readable mode that couldn't be trashed yet (#184).
  mirror?: MirrorState;
  lastRun: number; // start of the last successful backup
  problem: DriveProblem | null;
  warnedAt: number | null; // the overdue notification for the current streak, so it is shown once
}

export type DriveSetup = { frequency: BackupFrequency; allowMobileData: boolean } &
  ({ mode?: 'encrypted'; passphrase: string } | { mode: 'readable' });

// The mode to switch an enabled setup to; encrypted needs its new passphrase.
export type ModeSwitch = { mode: 'encrypted'; passphrase: string } | { mode: 'readable' };

export type RunResult = 'done' | 'not-due' | 'waiting-for-wifi' | 'failed' | 'off';

interface Dependencies {
  store: CardStore;
  notes: NoteStore;
  settings: Settings;
  auth: GoogleAuth;
  // Builds a Drive client around a token source; the real one is createDriveClient with fetch.
  connect(token: (fresh: boolean) => Promise<string>): DriveClient;
  secret: { get(): Promise<string | null>; set(value: string | null): Promise<void> };
  schedule(): Promise<void>; // re-register the shared background task for whatever is switched on
  notifyOverdue(problem: DriveProblem | 'waiting-for-wifi'): Promise<void>;
  now?: () => number;
}

const KEY = 'driveBackup';
const DAY = 86_400_000;

export async function loadDriveBackup(settings: Settings): Promise<DriveBackupConfig | null> {
  const raw = await settings.get(KEY);
  if (!raw) return null;
  const config = JSON.parse(raw) as DriveBackupConfig;
  if (!['daily', 'weekly'].includes(config.frequency) || typeof config.folderId !== 'string' ||
      !Number.isFinite(config.lastRun) || !Array.isArray(config.files) || config.files.some((id) => typeof id !== 'string')) {
    throw new Error('Invalid Drive backup settings');
  }
  if (config.mode !== undefined && !['encrypted', 'readable'].includes(config.mode)) {
    throw new Error('Invalid Drive backup settings');
  }
  if (!config.mode) config.mode = 'encrypted';
  if (config.mirror !== undefined && !isMirrorState(config.mirror)) throw new Error('Invalid Drive backup settings');
  if (config.mode === 'readable' && config.mirror === undefined) config.mirror = emptyMirror();
  return config;
}

export const driveProblemFor = (error: unknown): DriveProblem =>
  error instanceof DriveError ? error.kind === 'auth' ? 'reconnect' : error.kind === 'quota' ? 'full' : 'failed' : 'failed';

export const isStrongEnough = (passphrase: string) => [...passphrase].length >= MIN_DRIVE_PASSPHRASE_LENGTH;

// One queue for setup, scheduled runs and turning off in this JS runtime.
let pending: Promise<unknown> = Promise.resolve();
function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const result = pending.then(work);
  pending = result.catch(() => {});
  return result;
}

export function createDriveBackup(deps: Dependencies) {
  const { settings, auth, secret } = deps;
  const now = deps.now ?? Date.now;
  const persist = (config: DriveBackupConfig) => settings.set(KEY, JSON.stringify(config));

  // interactive: the first token may show Google's account chooser. Later tokens never do.
  const tokens = (interactive: boolean) => {
    let last: string | null = null;
    let first = true;
    return async (fresh: boolean) => {
      if (fresh && last) await auth.clearToken(last);
      const result = await auth.authorize(interactive && first);
      first = false;
      if (result.status === 'ok') return (last = result.accessToken);
      throw new DriveError(result.status === 'cancelled' ? 'cancelled' : result.status === 'unavailable' ? 'unavailable' : 'auth');
    };
  };

  const folderFor = async (drive: DriveClient) =>
    (await drive.findFolder(DRIVE_FOLDER_NAME)) ?? drive.createFolder(DRIVE_FOLDER_NAME);

  // Moves a recorded id to Drive's trash. One Drive no longer has needs nothing more.
  const gone = (error: unknown) => { if (!(error instanceof DriveError && error.kind === 'not-found')) throw error; };
  const trash = (drive: DriveClient, id: string) => drive.trash(id).catch(gone);

  // Trashes the recorded Space folders (and so everything the readable mirror made), saving after
  // each, and drops the mirror once none is left. Stops at the first failure.
  async function trashMirror(drive: DriveClient, config: DriveBackupConfig) {
    const mirror = config.mirror;
    if (!mirror) return;
    for (const [id, space] of Object.entries(mirror.spaces)) {
      await trash(drive, space.folderId);
      delete mirror.spaces[id];
      await persist(config);
    }
    delete config.mirror;
    await persist(config);
  }

  // Deletes this setup's recorded encrypted files past `keep`, oldest first, saving after each.
  async function prune(drive: DriveClient, config: DriveBackupConfig, keep: number) {
    while (config.files.length > keep) {
      await drive.remove(config.files[0]).catch(gone);
      config.files.shift();
      await persist(config);
    }
  }

  // Saves a successful full backup started at `at`.
  async function succeeded(config: DriveBackupConfig, at: number) {
    config.lastRun = at;
    config.problem = null;
    config.warnedAt = null;
    await persist(config);
  }

  // One backup run: the encrypted file (pruning this setup's older ones), or the readable mirror.
  // Ownership is saved before pruning, so a failed delete is retried after the next upload. What a
  // mode switch couldn't clean up of the old mode (encrypted files, or the readable tree) goes too.
  async function upload(drive: DriveClient, config: DriveBackupConfig, passphrase: string | null) {
    if (!(await drive.folderExists(config.folderId))) {
      // Keep the readable mirror's IDs so the run can recover items moved out before deletion.
      config.folderId = await folderFor(drive);
      config.files = [];
      if (config.mode === 'encrypted') config.mirror = undefined;
    }
    const at = now(); // Snapshot start, so edits made during the upload still count as new changes.
    if (config.mode === 'readable') {
      const mirror = config.mirror ??= emptyMirror();
      await mirrorLibrary(drive, config.folderId, mirror, deps, () => persist(config));
    } else {
      if (!passphrase) throw new Error('Drive backup passphrase unavailable');
      const bytes = await encodeBackup(await buildSnapshot(deps.store, at, deps.notes), passphrase);
      const id = await drive.upload(config.folderId, `DocKeeper-${new Date(at).toISOString().slice(0, 10)}-${at}.cardholder`, bytes);
      config.files.push(id);
    }
    await succeeded(config, at);
    await recordExport(settings, at);
    await prune(drive, config, config.mode === 'readable' ? 0 : DRIVE_BACKUPS_KEPT);
    if (config.mode === 'encrypted') await trashMirror(drive, config);
  }

  // Encrypted to readable: the full tree first; only then are the encrypted files deleted and the
  // passphrase forgotten. A tree that fails partway is trashed (best effort) and nothing else changes.
  async function toReadable(drive: DriveClient, config: DriveBackupConfig) {
    if (!(await drive.folderExists(config.folderId))) {
      // The user deleted or trashed the folder: its encrypted files went with it.
      config.folderId = await folderFor(drive);
      config.files = [];
    }
    const mirror = emptyMirror();
    const at = now();
    const switched: DriveBackupConfig = { ...config, mode: 'readable', mirror };
    try {
      await mirrorLibrary(drive, config.folderId, mirror, deps, async () => {});
      await succeeded(switched, at);
    } catch (error) {
      for (const space of Object.values(mirror.spaces)) await trash(drive, space.folderId).catch(() => {});
      throw error;
    }
    await recordExport(settings, at);
    await secret.set(null).catch(() => {});
    // Encrypted files left by a failed delete are deleted by the next run.
    await prune(drive, switched, 0).catch(() => {});
  }

  // Readable to encrypted: the encrypted file first; only then is the readable tree trashed. The top
  // folder stays: it holds the encrypted file now. A failure after the upload removes the file.
  async function toEncrypted(drive: DriveClient, config: DriveBackupConfig, passphrase: string) {
    if (!(await drive.folderExists(config.folderId))) {
      config.folderId = await folderFor(drive);
      config.mirror = emptyMirror();
    }
    const at = now();
    const bytes = await encodeBackup(await buildSnapshot(deps.store, at, deps.notes), passphrase);
    const id = await drive.upload(config.folderId, `DocKeeper-${new Date(at).toISOString().slice(0, 10)}-${at}.cardholder`, bytes);
    const switched: DriveBackupConfig = { ...config, mode: 'encrypted', files: [id] };
    try {
      await secret.set(passphrase);
      await succeeded(switched, at);
    } catch (error) {
      await secret.set(null).catch(() => {});
      await persist(config).catch(() => {});
      await drive.remove(id).catch(() => {});
      throw error;
    }
    await recordExport(settings, at);
    // Space folders left by a failed trash are trashed by the next run.
    await trashMirror(drive, switched).catch(() => {});
  }

  // Past the overdue mark without a successful backup: warn once per streak.
  async function checkOverdue(config: DriveBackupConfig, reason: DriveProblem | 'waiting-for-wifi') {
    if (config.warnedAt !== null || now() - config.lastRun < DRIVE_OVERDUE_DAYS * DAY) return;
    config.warnedAt = now();
    await persist(config);
    await deps.notifyOverdue(reason).catch(() => {});
  }

  async function run(force: boolean, interactive: boolean): Promise<RunResult> {
    const config = await loadDriveBackup(settings);
    if (!config) return 'off';
    if (!force && now() - config.lastRun < backupInterval(config.frequency) * 60_000) return 'not-due';
    if (!config.allowMobileData && !auth.isOnUnmeteredNetwork()) {
      await checkOverdue(config, 'waiting-for-wifi');
      return 'waiting-for-wifi';
    }
    try {
      const passphrase = config.mode === 'encrypted' ? await secret.get() : null;
      await upload(deps.connect(tokens(interactive)), config, passphrase);
      return 'done';
    } catch (error) {
      if (error instanceof DriveError && error.kind === 'cancelled') throw error;
      config.problem = driveProblemFor(error);
      await persist(config);
      await checkOverdue(config, config.problem);
      return 'failed';
    }
  }

  return {
    // Shows Google's account chooser, then saves the first backup before reporting success.
    // Resolves 'cancelled' when the user backs out of the chooser; nothing is switched on then.
    // Readable mode needs no passphrase: it builds the folder tree instead.
    enable: (setup: DriveSetup) => exclusive(async () => {
      const passphrase = setup.mode === 'readable' ? null : setup.passphrase;
      if (passphrase !== null && !isStrongEnough(passphrase)) throw new Error('Drive backup passphrase too short');
      if (await loadDriveBackup(settings)) throw new Error('Turn off Drive backup before changing setup');
      const drive = deps.connect(tokens(true));
      let config: DriveBackupConfig | null = null;
      try {
        const email = await drive.userEmail();
        config = {
          frequency: setup.frequency, allowMobileData: setup.allowMobileData, email,
          folderId: await folderFor(drive), files: [], lastRun: 0, problem: null, warnedAt: null,
          ...(passphrase === null ? { mode: 'readable' as const, mirror: emptyMirror() } : { mode: 'encrypted' as const }),
        };
        if (passphrase !== null) await secret.set(passphrase);
        await upload(drive, config, passphrase);
        await deps.schedule();
        return 'enabled' as const;
      } catch (error) {
        // A readable setup that failed partway: what it made goes to Drive's trash (best effort).
        for (const space of Object.values(config?.mirror?.spaces ?? {})) await drive.trash(space.folderId).catch(() => {});
        await settings.remove(KEY);
        await secret.set(null);
        if (error instanceof DriveError && error.kind === 'cancelled') return 'cancelled' as const;
        throw error;
      }
    }),
    // Scheduled and catch-up runs: no UI, only when due.
    run: () => exclusive(() => run(false, false)),
    // "Back up now" from the backup screen.
    runNow: () => exclusive(() => run(true, false)),
    // After access was removed in the Google account: the account chooser again, then a backup.
    reconnect: () => exclusive(() => run(true, true)),
    // Switches an enabled setup to the other mode with a full backup in the new one, then removes the
    // old mode's files. A failure before the new backup is complete leaves the old mode as it was.
    switchMode: (target: ModeSwitch) => exclusive(async () => {
      if (target.mode === 'encrypted' && !isStrongEnough(target.passphrase)) throw new Error('Drive backup passphrase too short');
      const config = await loadDriveBackup(settings);
      if (!config) throw new Error('Drive backup is off');
      if (config.mode === target.mode) throw new Error(`Drive backup is already ${target.mode}`);
      const drive = deps.connect(tokens(false));
      if (target.mode === 'readable') await toReadable(drive, config);
      else await toEncrypted(drive, config, target.passphrase);
      return 'switched' as const;
    }),
    setAllowMobileData: (allow: boolean) => exclusive(async () => {
      const config = await loadDriveBackup(settings);
      if (config) await persist({ ...config, allowMobileData: allow });
    }),
    // deleteBackups: also remove this setup's files (and the folder, once empty) from Drive. The
    // readable tree goes to Drive's trash, and so does its top folder.
    disable: (deleteBackups: boolean) => exclusive(async () => {
      const config = await loadDriveBackup(settings);
      if (config) {
        const drive = deps.connect(tokens(deleteBackups));
        if (deleteBackups) {
          await prune(drive, config, 0);
          await trashMirror(drive, config);
          if (await drive.folderExists(config.folderId) && (await drive.list(config.folderId)).length === 0) {
            if (config.mode === 'readable') await trash(drive, config.folderId);
            else await drive.remove(config.folderId);
          }
        }
        await drive.revoke();
      }
      await settings.remove(KEY);
      await secret.set(null);
      await deps.schedule();
    }),
  };
}

// Restoring on a new phone: no setup needed, only the account chooser. Reads encrypted .cardholder
// files and the readable folder tree (readableRestore.ts), which needs no passphrase.
export function createDriveRestore(deps: Pick<Dependencies, 'auth' | 'connect'> & ReadDeps) {
  // The first token may show the account chooser. If Drive refuses that token (turning backup off
  // revokes access, but Play services can still hand back the cached token), the one retry may show
  // the chooser and consent too. Every later token is silent, so a refusal never loops on UI.
  let interactive = 2;
  let last: string | null = null;
  const drive = deps.connect(async (fresh) => {
    if (fresh && last) await deps.auth.clearToken(last);
    const ask = interactive === 2 || (fresh && interactive === 1);
    interactive = ask ? interactive - 1 : 0;
    const result = await deps.auth.authorize(ask);
    if (result.status === 'ok') return (last = result.accessToken);
    throw new DriveError(result.status === 'cancelled' ? 'cancelled' : result.status === 'unavailable' ? 'unavailable' : 'auth');
  });
  const client = () => drive;
  return {
    // Newest first. Only .cardholder files in the backup folder; [] when there is no folder.
    async listBackups(): Promise<DriveFile[]> {
      const folder = await client().findFolder(DRIVE_FOLDER_NAME);
      if (!folder) return [];
      return (await client().list(folder)).filter((file) => file.name.endsWith('.cardholder'));
    },
    download: (id: string) => client().download(id),
    // The readable tree in the backup folder; null when there is none.
    async listReadable(): Promise<ReadableTree | null> {
      const folder = await client().findFolder(DRIVE_FOLDER_NAME);
      return folder ? scanReadableTree(client(), folder) : null;
    },
    // The tree as a backup snapshot for the usual restore step, with what couldn't be read.
    readReadable: (tree: ReadableTree) => readReadableTree(client(), tree, { renderCover: deps.renderCover, now: deps.now }),
  };
}
