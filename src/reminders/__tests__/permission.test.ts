import * as Notifications from 'expo-notifications';
import { Alert, Linking } from 'react-native';
import { explainReminderPermission } from '../scheduler';
import { strings } from '../../strings';

jest.mock('../../ui/dialog', () => require('../../../test/dialogAsAlert').dialogAsAlert());

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(), requestPermissionsAsync: jest.fn(),
}));

const permissions = Notifications as jest.Mocked<typeof Notifications>;
const permission = (status: string, canAskAgain = true) => ({ status, canAskAgain }) as never;

beforeEach(() => jest.clearAllMocks());

test('granted permission does not show an explanation', async () => {
  permissions.getPermissionsAsync.mockResolvedValue(permission('granted'));
  const alert = jest.spyOn(Alert, 'alert');
  expect(await explainReminderPermission()).toBe(true);
  expect(alert).not.toHaveBeenCalled();
  alert.mockRestore();
});

test('Allow explains before asking and returns the system result', async () => {
  permissions.getPermissionsAsync.mockResolvedValue(permission('denied'));
  permissions.requestPermissionsAsync.mockResolvedValue(permission('granted'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => { buttons?.find((b) => b.text === strings.reminders.allow)?.onPress?.(); });
  expect(await explainReminderPermission()).toBe(true);
  expect(permissions.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  alert.mockRestore();
});

test('system denial leaves the reminder unscheduled', async () => {
  permissions.getPermissionsAsync.mockResolvedValue(permission('denied'));
  permissions.requestPermissionsAsync.mockResolvedValue(permission('denied'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => { buttons?.find((b) => b.text === strings.reminders.allow)?.onPress?.(); });
  expect(await explainReminderPermission()).toBe(false);
  alert.mockRestore();
});

test('permanent denial offers Settings instead of another system prompt', async () => {
  permissions.getPermissionsAsync.mockResolvedValue(permission('denied', false));
  const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => { buttons?.find((b) => b.text === strings.reminders.openSettings)?.onPress?.(); });
  expect(await explainReminderPermission()).toBe(false);
  expect(settings).toHaveBeenCalledTimes(1);
  expect(permissions.requestPermissionsAsync).not.toHaveBeenCalled();
  alert.mockRestore(); settings.mockRestore();
});

test('Not now suppresses another explanation in the same session', async () => {
  permissions.getPermissionsAsync.mockResolvedValue(permission('undetermined'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => { buttons?.find((b) => b.text === strings.reminders.notNow)?.onPress?.(); });
  expect(await explainReminderPermission()).toBe(false);
  expect(await explainReminderPermission()).toBe(false);
  expect(alert).toHaveBeenCalledTimes(1);
  expect(permissions.requestPermissionsAsync).not.toHaveBeenCalled();
  alert.mockRestore();
});
