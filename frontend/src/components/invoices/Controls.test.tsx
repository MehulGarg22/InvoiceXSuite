import { act, fireEvent, render, screen } from '@testing-library/react';
import { Notice, StatusDialog } from './Controls';
import { useTimedMessage } from './useTimedMessage';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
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

test('status dialog saves a changed status and displays dismissible errors', () => {
  const onSave = jest.fn().mockResolvedValue(undefined);
  const clearError = jest.fn();
  render(<StatusDialog name="Sample bill" currentStatus="draft" busy={false} error="Conflict"
    clearError={clearError} close={() => {}} onSave={onSave} />);
  const save = screen.getByRole('button', { name: 'Save status' }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Document status'), { target: { value: 'paid' } });
  expect(save.disabled).toBe(false);
  fireEvent.click(save);
  expect(onSave).toHaveBeenCalledWith('paid');
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
  expect(clearError).toHaveBeenCalledTimes(1);
});
