import { requireOptionalNativeModule } from 'expo';
import { Card } from '../cards/types';
import { Settings } from '../storage/settings';

interface EmergencyNative {
  canNotify(): boolean;
  write(json: string): Promise<void>;
  clear(): Promise<void>;
}

const native = requireOptionalNativeModule<EmergencyNative>('EmergencyInfo');
export const emergencyInfoAvailable = native !== null;
const KEY = 'emergencyProfile';

export function emergencyPreview(card: Card | undefined) {
  if (!card?.profile || !card.name.trim()) return null;
  const { bloodGroup, allergies, conditions, emergencyContacts } = card.profile;
  const first = emergencyContacts?.[0];
  return {
    name: card.name.trim(),
    bloodGroup: bloodGroup === 'unknown' ? '' : bloodGroup,
    allergies: allergies ?? [],
    conditions: conditions ?? [],
    ...(first && { contact: { name: first.name, phone: first.phone } }),
  };
}

export const getEmergencyProfile = (settings: Settings) => settings.get(KEY);
export const canNotifyEmergency = () => native?.canNotify() ?? false;

let tail = Promise.resolve();
function queue(work: () => Promise<void>) {
  const next = tail.then(work);
  tail = next.catch(() => {});
  return next;
}

export function setEmergencyProfile(settings: Settings, card: Card | null) {
  return queue(async () => {
    if (!native) return;
    const payload = emergencyPreview(card ?? undefined);
    if (!card || !payload) {
      await settings.remove(KEY);
      await native.clear();
      return;
    }
    await settings.set(KEY, card.id);
    try {
      await native.write(JSON.stringify(payload));
    } catch (error) {
      await settings.remove(KEY);
      await native.clear();
      throw error;
    }
  });
}

// Reads the option inside the same queue as the Settings write so a refresh can't
// publish an old choice after the user disables it.
export function syncEmergencyProfile(settings: Settings, cards: readonly Card[]) {
  return queue(async () => {
    if (!native) return;
    const id = await settings.get(KEY);
    const payload = emergencyPreview(cards.find((card) => card.id === id));
    if (payload) await native.write(JSON.stringify(payload));
    else {
      await native.clear();
      if (id) await settings.remove(KEY);
    }
  });
}
