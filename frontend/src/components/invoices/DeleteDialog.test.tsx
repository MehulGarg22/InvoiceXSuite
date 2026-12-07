import { act, fireEvent, render, screen } from '@testing-library/react';
import { DeleteDialog } from './Controls';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

test('names the target, describes permanence, and defaults to Cancel without deleting', () => {
  const close = jest.fn(), onConfirm = jest.fn();
  render(<DeleteDialog name="Example bill" description="The document will be deleted." close={close} onConfirm={onConfirm} />);
  const dialog = screen.getByRole('alertdialog', { name: 'Delete document' });
  expect(dialog.textContent).toContain('Example bill');
  expect(document.getElementById(dialog.getAttribute('aria-describedby')!)?.textContent).toContain('cannot be undone');
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
  expect(onConfirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(close).toHaveBeenCalledTimes(1);
  fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));
  expect(close).toHaveBeenCalledTimes(2);
  expect(onConfirm).not.toHaveBeenCalled();
});

test('runs confirmation once and locks dismissal during deletion', async () => {
  let finish!: () => void;
  const close = jest.fn(), onConfirm = jest.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  render(<DeleteDialog name="Example bill" description="Delete this bill." close={close} onConfirm={onConfirm} />);
  const confirm = screen.getByRole('button', { name: 'Delete document' });
  fireEvent.click(confirm); fireEvent.click(confirm);
  expect(onConfirm).toHaveBeenCalledTimes(1);
  for (const name of ['Cancel', 'Close dialog', 'Deleting…']) {
    expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true);
  }
  fireEvent(screen.getByRole('alertdialog'), new Event('cancel', { bubbles: true, cancelable: true }));
  expect(close).not.toHaveBeenCalled();
  await act(async () => finish());
  expect((screen.getByRole('button', { name: 'Delete document' }) as HTMLButtonElement).disabled).toBe(false);
});

test('returns focus to the trigger when dismissed', () => {
  const trigger = document.createElement('button'); document.body.appendChild(trigger); trigger.focus();
  const { unmount } = render(<DeleteDialog name="Example" description="Delete this item." close={() => {}} onConfirm={async () => {}} />);
  unmount(); expect(document.activeElement).toBe(trigger); trigger.remove();
});
