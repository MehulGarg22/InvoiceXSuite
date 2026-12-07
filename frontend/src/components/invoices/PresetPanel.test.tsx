import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { presetSchema } from '../../models/invoice';
import { PresetPanel } from './Editor';

jest.mock('./Workspace', () => ({ templateNames: {} }));
jest.mock('./preview', () => ({}));
jest.mock('./ExportDialog', () => ({}));
jest.mock('./HistoryDialog', () => ({}));
jest.mock('./ImportDialog', () => ({}));
jest.mock('./Fields', () => ({}));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
test('preset deletion requires confirmation and retains the dialog on failure for retry', async () => {
  const preset = presetSchema.parse({ id: 'example', name: 'Example letterhead', createdAt: '2026-12-07T00:00:00Z' });
  const remove = jest.fn().mockRejectedValueOnce(new Error('Please retry.')).mockResolvedValue(undefined);
  render(<PresetPanel values={[preset]} busy={false} apply={() => {}} save={() => {}} remove={remove} />);
  const open = () => fireEvent.click(screen.getByRole('button', { name: 'Delete preset Example letterhead' }));
  open(); expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('alertdialog')).toBeNull(); expect(remove).not.toHaveBeenCalled();
  open();
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete preset' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Please retry.');
  fireEvent.click(screen.getByRole('button', { name: 'Delete preset' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(remove).toHaveBeenCalledTimes(2); expect(remove).toHaveBeenLastCalledWith(preset);
});
