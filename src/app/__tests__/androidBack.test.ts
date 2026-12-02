import { handleAndroidBack } from '../androidBack';

const actions = () => ({ home: jest.fn(), hint: jest.fn(), exit: jest.fn() });

test('pushed screens and modals go to the navigator; orphaned deep links return Home', () => {
  const a = actions();
  const previous = { current: 0 };
  expect(handleAndroidBack('/card/1', true, 10000, previous, a)).toBe(false);
  expect(handleAndroidBack('/card/1', false, 10000, previous, a)).toBe(true);
  expect(a.home).toHaveBeenCalledTimes(1);
});

test('other tabs return Home before the exit gesture', () => {
  for (const tab of ['/documents', '/notes', '/spaces']) {
    const a = actions();
    expect(handleAndroidBack(tab, false, 10000, { current: 0 }, a)).toBe(true);
    expect(a.home).toHaveBeenCalledTimes(1);
    expect(a.exit).not.toHaveBeenCalled();
  }
});

test('Home requires two presses inside two seconds and resets after timeout', () => {
  const a = actions();
  const previous = { current: 0 };
  handleAndroidBack('/', false, 10000, previous, a);
  expect(a.hint).toHaveBeenCalledTimes(1);
  expect(a.exit).not.toHaveBeenCalled();
  handleAndroidBack('/', false, 12001, previous, a);
  expect(a.hint).toHaveBeenCalledTimes(2);
  handleAndroidBack('/', false, 13000, previous, a);
  expect(a.exit).toHaveBeenCalledTimes(1);
});
