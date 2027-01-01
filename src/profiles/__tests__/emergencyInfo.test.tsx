import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import EmergencySettings from '../../../app/emergency-info';
import { makeCard } from '../../../test/fixtures';
import { strings } from '../../strings';
import { Card } from '../../cards/types';
import { clearEmergencyChoices, getEmergencyChoices, syncEmergencyProfile } from '../emergencyInfo';

const mockNative = { canNotify: jest.fn(() => true), clear: jest.fn(async () => {}), write: jest.fn(async (_json: string) => {}) };
const mockSettings = {
  get: jest.fn(async () => enabledId),
  set: jest.fn(async (_key: string, id: string) => { enabledId = id; }),
  remove: jest.fn(async () => { enabledId = null; }),
  getNumber: jest.fn(async () => null),
};
const mockServices = { settings: mockSettings };
let enabledId: string | null;
let mockCards: Card[];
jest.mock('expo', () => {
  const real = jest.requireActual('expo');
  return {
    ...real,
    requireOptionalNativeModule: (module: string) => module === 'EmergencyInfo' ? {
      canNotify: () => mockNative.canNotify(),
      write: (json: string) => mockNative.write(json),
      clear: () => mockNative.clear(),
    } : real.requireOptionalNativeModule(module),
  };
});
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: false })),
  requestPermissionsAsync: jest.fn(),
}));
jest.mock('../../app/AppProvider', () => ({
  useApp: () => ({ cards: mockCards, services: mockServices }),
}));

const profile = makeCard({
  id: 'emergency-profile', name: 'Kai Example',
  profile: {
    template: 'medical', dateOfBirth: '1990-01-01', bloodGroup: 'O+',
    conditions: ['Asthma'], allergies: ['Pollen'], medications: ['Private medication'],
    address: 'Private address', email: 'private@example.test',
    emergencyContacts: [
      { name: 'First Contact', phone: '5550101', relationship: 'Friend' },
      { name: 'Second Contact', phone: '5550102', relationship: 'Sibling' },
    ],
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  enabledId = null;
  mockNative.canNotify.mockReturnValue(true);
  mockCards = [profile];
});

test('previews several profiles and publishes only their explicitly selected fields', async () => {
  mockCards.push({ ...profile, id: 'second-profile', name: 'Sam Example' });
  await render(<EmergencySettings />);
  expect(screen.queryByTestId('emergency-enable')).toBeNull();
  expect(mockNative.write).not.toHaveBeenCalled();
  expect(screen.getByText(strings.emergency.warning)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('emergency-profile-emergency-profile'));
  expect(screen.queryByText('Email · private@example.test')).toBeNull();
  await fireEvent(screen.getByTestId('emergency-field-email'), 'valueChange', true);
  expect(screen.getByText('Email · private@example.test')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('emergency-profile-second-profile'));
  await fireEvent(screen.getByTestId('emergency-field-contact'), 'valueChange', false);
  await fireEvent.press(screen.getByTestId('emergency-enable'));
  await waitFor(() => expect(mockNative.write).toHaveBeenCalledTimes(1));
  expect(JSON.parse(mockNative.write.mock.calls[0][0])).toEqual([
    {
      name: 'Kai Example', bloodGroup: 'O+', conditions: ['Asthma'], allergies: ['Pollen'],
      contact: { name: 'First Contact', phone: '5550101' }, email: 'private@example.test',
    },
    { name: 'Sam Example', bloodGroup: 'O+', conditions: ['Asthma'], allergies: ['Pollen'] },
  ]);
  await fireEvent.press(screen.getByTestId('emergency-remove'));
  await waitFor(() => expect(mockNative.write).toHaveBeenCalledTimes(2));
  expect(JSON.parse(mockNative.write.mock.calls[1][0]).map(({ name }: { name: string }) => name)).toEqual(['Kai Example']);
  await fireEvent.press(screen.getByTestId('emergency-off'));
  await waitFor(() => expect(mockNative.clear).toHaveBeenCalledTimes(1));
  expect(enabledId).toBeNull();
});

test('migrates a prior choice and clears it immediately when its profile is deleted', async () => {
  enabledId = profile.id;
  await syncEmergencyProfile(mockSettings, [{ ...profile, name: 'Changed name' }]);
  expect(JSON.parse(mockNative.write.mock.calls[0][0])[0].name).toBe('Changed name');
  await syncEmergencyProfile(mockSettings, []);
  expect(mockNative.clear).toHaveBeenCalledTimes(1);
  expect(enabledId).toBeNull();
});

test('shows how to allow notifications and publishes nothing if permission is unavailable', async () => {
  mockNative.canNotify.mockReturnValue(false);
  await render(<EmergencySettings />);
  await fireEvent.press(screen.getByTestId('emergency-profile-emergency-profile'));
  await fireEvent.press(screen.getByTestId('emergency-enable'));
  expect(screen.getByText(strings.emergency.notifications)).toBeTruthy();
  expect(mockNative.write).not.toHaveBeenCalled();
  expect(enabledId).toBeNull();
});

test('restoring leaves the lock-screen choice off even when a profile with the same ID is present', async () => {
  enabledId = profile.id;
  await clearEmergencyChoices(mockSettings);
  await syncEmergencyProfile(mockSettings, [profile]);
  expect(mockNative.clear).toHaveBeenCalled();
  expect(mockNative.write).not.toHaveBeenCalled();
  expect(await getEmergencyChoices(mockSettings)).toEqual([]);
});

test('hiding profiles clears the public copy but retains the emergency choice', async () => {
  enabledId = profile.id;
  await syncEmergencyProfile(mockSettings, [], false);
  expect(mockNative.clear).toHaveBeenCalledTimes(1);
  expect(mockNative.write).not.toHaveBeenCalled();
  expect(enabledId).toBe(profile.id);
});
