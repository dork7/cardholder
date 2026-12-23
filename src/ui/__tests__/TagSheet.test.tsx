import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { TagSheet } from '../TagSheet';

test('replace mode preselects saved tags and permits removing them all', async () => {
  const apply = jest.fn();
  await render(<TagSheet visible title="Edit tags" existing={['Family', 'Insurance']}
    selected={['Family']} mode="replace" onApply={apply} onClose={() => {}} />);
  await waitFor(() => expect(screen.getByTestId('tag-option-Family').props.accessibilityState).toEqual({ selected: true }));
  await fireEvent.press(screen.getByTestId('tag-option-Family'));
  expect(screen.getByTestId('tag-option-Family').props.accessibilityState).toEqual({ selected: false });
  await fireEvent.press(screen.getByTestId('tag-sheet-apply'));
  expect(apply).toHaveBeenCalledWith([]);
});

test('add mode starts empty and returns only chosen tags', async () => {
  const apply = jest.fn();
  await render(<TagSheet visible title="Add tags" existing={['Family']}
    onApply={apply} onClose={() => {}} />);
  await fireEvent.press(screen.getByTestId('tag-option-Family'));
  await fireEvent.press(screen.getByTestId('tag-sheet-apply'));
  expect(apply).toHaveBeenCalledWith(['Family']);
});
