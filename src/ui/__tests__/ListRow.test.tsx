import { fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';
import { ListRow, RowSupport } from '../ListRow';

test('the whole row is one button named by its title; the trailing control is a separate button', async () => {
  const open = jest.fn();
  const pin = jest.fn();
  await render(<ListRow title="Passport" supporting={<RowSupport>ID · Expires in 9 days</RowSupport>} onPress={open}
    trailing={<Pressable accessibilityRole="button" accessibilityLabel="Pin" onPress={pin}><Text>P</Text></Pressable>} />);
  expect(screen.getByText('ID · Expires in 9 days')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Passport' }));
  expect(open).toHaveBeenCalledTimes(1);
  expect(pin).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Pin' }));
  expect(pin).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledTimes(1);
});

test('a row is at least 56 dp tall, and a selected row says so', async () => {
  await render(<ListRow title="Visa" selected accessibilityState={{ selected: true }} onPress={() => {}} testID="row" />);
  expect(screen.getByTestId('row')).toHaveStyle({ minHeight: 56 });
  expect(screen.getByRole('button', { name: 'Visa', selected: true })).toBeTruthy();
});
