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

export const emergencyFields = ['bloodGroup', 'allergies', 'conditions', 'contact', 'dateOfBirth', 'address', 'email'] as const;
export type EmergencyField = typeof emergencyFields[number];
export type EmergencyChoice = { id: string; fields: readonly EmergencyField[] };
export const defaultEmergencyFields: readonly EmergencyField[] = ['bloodGroup', 'allergies', 'conditions', 'contact'];

export function emergencyPreview(card: Card | undefined, fields: readonly EmergencyField[]) {
  const profile = card?.profile;
  const name = card?.name.trim().slice(0, 80);
  if (!profile || !name) return null;
  const first = profile.emergencyContacts?.[0];
  const contactName = first?.name.trim().slice(0, 80);
  const phone = first?.phone.trim().slice(0, 40);
  const list = (field: 'allergies' | 'conditions') =>
    fields.includes(field) ? (profile[field] ?? []).slice(0, 12).map((value) => value.trim().slice(0, 100)).filter(Boolean) : [];
  return {
    name,
    bloodGroup: fields.includes('bloodGroup') && profile.bloodGroup !== 'unknown' ? profile.bloodGroup : '',
    allergies: list('allergies'),
    conditions: list('conditions'),
    ...(fields.includes('contact') && contactName && phone && { contact: { name: contactName, phone } }),
    ...(fields.includes('dateOfBirth') && profile.dateOfBirth && { dateOfBirth: profile.dateOfBirth.slice(0, 10) }),
    ...(fields.includes('address') && profile.address?.trim() && { address: profile.address.trim().slice(0, 500) }),
    ...(fields.includes('email') && profile.email?.trim() && { email: profile.email.trim().slice(0, 200) }),
  };
}

export async function getEmergencyChoices(settings: Settings): Promise<EmergencyChoice[]> {
  const saved = await settings.get(KEY);
  if (!saved) return [];
  // The first release stored the profile ID as a plain string.
  if (!saved.startsWith('[')) return [{ id: saved, fields: defaultEmergencyFields }];
  try {
    const choices: unknown = JSON.parse(saved);
    if (!Array.isArray(choices)) return [];
    return choices.flatMap((choice) => {
      if (typeof choice?.id !== 'string' || !Array.isArray(choice.fields)) return [];
      return [{ id: choice.id, fields: emergencyFields.filter((field) => choice.fields.includes(field)) }];
    });
  } catch {
    return [];
  }
}

export const canNotifyEmergency = () => native?.canNotify() ?? false;

let tail = Promise.resolve();
function queue(work: () => Promise<void>) {
  const next = tail.then(work);
  tail = next.catch(() => {});
  return next;
}

async function publish(settings: Settings, choices: readonly EmergencyChoice[], cards: readonly Card[]) {
  if (!native) return;
  const selected = choices.flatMap((choice) => {
    const payload = emergencyPreview(cards.find((card) => card.id === choice.id), choice.fields);
    return payload ? [{ choice, payload }] : [];
  });
  if (!selected.length) {
    await native.clear();
    await settings.remove(KEY);
    return;
  }
  try {
    await settings.set(KEY, JSON.stringify(selected.map(({ choice }) => choice)));
    await native.write(JSON.stringify(selected.map(({ payload }) => payload)));
  } catch (error) {
    await native.clear();
    await settings.remove(KEY);
    throw error;
  }
}

export function setEmergencyChoices(settings: Settings, choices: readonly EmergencyChoice[], cards: readonly Card[]) {
  return queue(() => publish(settings, choices, cards));
}

// Reads the option inside the same queue as Settings and restore so a refresh can't
// publish an old choice after the user removes it.
export function syncEmergencyProfile(settings: Settings, cards: readonly Card[], enabled = true) {
  return queue(async () => {
    // Remove the public copy while retaining the saved choices for re-enabling.
    if (!enabled) return native?.clear();
    if (native) await publish(settings, await getEmergencyChoices(settings), cards);
  });
}

export function clearEmergencyChoices(settings: Settings) {
  return setEmergencyChoices(settings, [], []);
}
