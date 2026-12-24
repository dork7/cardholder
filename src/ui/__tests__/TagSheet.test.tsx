import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { strings } from '../../strings';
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

test('a typed tag is applied without tapping Add first', async () => {
  const apply = jest.fn();
  await render(<TagSheet visible title="Add tags" existing={['Family']} onApply={apply} onClose={() => {}} />);
  await fireEvent.changeText(screen.getByTestId('tag-input'), 'Boat papers');
  expect(screen.getByTestId('tag-sheet-apply')).toHaveTextContent(strings.tags.apply(1));
  await fireEvent.press(screen.getByTestId('tag-sheet-apply'));
  expect(apply).toHaveBeenCalledWith(['Boat papers']);
});

test('a tag over 24 characters is refused, not cut short', async () => {
  const apply = jest.fn();
  await render(<TagSheet visible title="Edit tags" existing={[]} mode="replace" onApply={apply} onClose={() => {}} />);
  const input = screen.getByTestId('tag-input');
  expect(input.props.maxLength).toBeUndefined();
  await fireEvent.changeText(input, 'A tag name longer than twenty four');
  for (const button of ['tag-input-add', 'tag-sheet-apply']) {
    await fireEvent.press(screen.getByTestId(button));
    expect(screen.getByText(strings.edit.tagNameError)).toBeTruthy();
    expect(screen.getByTestId('tag-input').props.value).toBe('A tag name longer than twenty four');
  }
  expect(apply).not.toHaveBeenCalled();
});
