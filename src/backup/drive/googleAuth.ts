import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

// Play services authorization for Drive backup and Picker (modules/google-drive-auth, ADR-0010).
// Uses drive.file for app-created backups and files explicitly selected in Picker.
export type AuthResult =
  | { status: 'ok'; accessToken: string }
  | { status: 'needs-consent' } // never granted, or the user removed access in their Google account
  | { status: 'cancelled' } // the user closed the account chooser or the consent screen
  | { status: 'unavailable' }; // no Play services, or not Android

type PickerResult = { status: 'ok'; accessToken: string; fileIds: string[] } | { status: 'cancelled' };

export interface GoogleAuth {
  isAvailable(): boolean;
  isOnUnmeteredNetwork(): boolean;
  // interactive: may show the account chooser and consent screen. Silent calls never show UI.
  authorize(interactive: boolean): Promise<AuthResult>;
  clearToken(token: string): Promise<void>;
}

interface Native {
  isAvailable(): boolean;
  isOnUnmeteredNetwork(): boolean;
  authorize(interactive: boolean): Promise<{ status: string; accessToken?: string }>;
  pickFiles?(): Promise<{ status: string; accessToken?: string; fileIds?: string[] }>;
  clearToken(token: string): Promise<void>;
}

const native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('GoogleDriveAuth') : null;

export const googleAuth: GoogleAuth = {
  isAvailable: () => {
    try {
      return native?.isAvailable() ?? false;
    } catch {
      return false;
    }
  },
  isOnUnmeteredNetwork: () => native?.isOnUnmeteredNetwork() ?? false,
  async authorize(interactive) {
    if (!native) return { status: 'unavailable' };
    const result = await native.authorize(interactive);
    if (result.status === 'ok' && result.accessToken) return { status: 'ok', accessToken: result.accessToken };
    if (result.status === 'cancelled') return { status: 'cancelled' };
    return { status: 'needs-consent' };
  },
  clearToken: async (token) => { await native?.clearToken(token); },
};

export const canPickDriveFiles = () => typeof native?.pickFiles === 'function' && googleAuth.isAvailable();

export async function pickDriveFiles(): Promise<PickerResult> {
  const result = await native?.pickFiles?.();
  if (result?.status === 'cancelled') return { status: 'cancelled' };
  if (result?.status !== 'ok' || !result.accessToken || !result.fileIds) throw new Error('Drive Picker authorization failed');
  return { status: 'ok', accessToken: result.accessToken, fileIds: result.fileIds };
}
