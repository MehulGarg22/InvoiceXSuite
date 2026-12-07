import { act, fireEvent, render, screen } from '@testing-library/react';
import { Notice } from './Controls';
import { useTimedMessage } from './useTimedMessage';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('notification toast supports both manual cross dismissal and 6s auto-close', () => {
  function ToastHarness() {
    const [notice, setNotice] = useTimedMessage();
    return <>
      <button type="button" onClick={() => setNotice('Changes saved.')}>Notify</button>
      <Notice floating message={notice} onDismiss={() => setNotice('')} />
    </>;
  }
  render(<ToastHarness />);
  fireEvent.click(screen.getByRole('button', { name: 'Notify' }));
  expect(screen.getByRole('status').textContent).toContain('Changes saved.');
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
  expect(screen.queryByRole('status')).toBeNull();
  expect(jest.getTimerCount()).toBe(0);

  fireEvent.click(screen.getByRole('button', { name: 'Notify' }));
  expect(screen.getByRole('status').textContent).toContain('Changes saved.');
  act(() => jest.advanceTimersByTime(6000));
  expect(screen.queryByRole('status')).toBeNull();
});

test('error notice renders with alert role and dismiss button', () => {
  const dismiss = jest.fn();
  render(<Notice message="Save failed." kind="error" onDismiss={dismiss} />);
  expect(screen.getByRole('alert').textContent).toContain('Save failed.');
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
  expect(dismiss).toHaveBeenCalledTimes(1);
});
