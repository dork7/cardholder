import { fireEvent, render, screen } from '@testing-library/react-native';
import { act } from 'react';
import { createUndo } from '../../app/undo';
import { strings } from '../../strings';
import { UndoBar } from '../UndoBar';

test('a removal offers Undo; a notice names its own action or shows none', async () => {
  const undo = createUndo();
  const view = jest.fn(async () => {});
  await render(<UndoBar undo={undo} />);
  await act(async () => undo.offer({ message: 'Deleted Passport', undo: async () => {} }));
  expect(screen.getByRole('button', { name: strings.undo.undo })).toBeTruthy();
  await act(async () => undo.offer({ message: 'Saved 1 document to Personal', action: { label: 'View' }, undo: view }));
  await fireEvent.press(screen.getByRole('button', { name: 'View' }));
  expect(view).toHaveBeenCalled();
  await act(async () => undo.offer({ message: 'Saved 5 documents to Personal', action: null, undo: async () => {} }));
  expect(screen.getByText('Saved 5 documents to Personal')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
  undo.end();
});
