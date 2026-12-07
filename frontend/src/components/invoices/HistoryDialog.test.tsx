import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { invoiceSchema, newDraft } from '../../models/invoice';
import { revisions } from '../../services/api';
import { HistoryDialog } from './HistoryDialog';

jest.mock('./branding', () => ({ useBranding: () => ({ images: {}, ready: true }) }));
jest.mock('./preview', () => ({ PdfViewer: () => null, usePreview: () => ({ pending: false }) }));
jest.mock('../../services/api', () => ({
  downloadBlob: jest.fn(), errorText: String, exportsApi: { list: jest.fn(), delete: jest.fn() },
  invoices: { create: jest.fn() }, originals: { list: jest.fn(), delete: jest.fn() },
  revisions: { list: jest.fn(), create: jest.fn(), restore: jest.fn() },
}));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

test('saves a new immutable revision directly inside Document history', async () => {
  const draft = newDraft();
  const record = invoiceSchema.parse({ ...draft, id: 'doc-1', version: 1, createdAt: '2026-12-07T00:00:00Z', updatedAt: '2026-12-07T00:00:00Z' });
  const { exportsApi, originals } = jest.requireMock('../../services/api');
  (revisions.list as jest.Mock).mockResolvedValue([]);
  (exportsApi.list as jest.Mock).mockResolvedValue([]);
  (originals.list as jest.Mock).mockResolvedValue([]);
  (revisions.create as jest.Mock).mockResolvedValue({
    id: 'rev-1', name: 'Revision 1', createdAt: '2026-12-07T01:00:00Z', snapshot: draft.snapshot,
  });

  render(<MemoryRouter><HistoryDialog owner="owner-a" record={record} current={draft.snapshot} close={() => {}} restored={() => {}} /></MemoryRouter>);
  const saveButton = await screen.findByRole('button', { name: 'Save revision' });
  await waitFor(() => expect((saveButton as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(saveButton);
  await screen.findByText('Revision saved.');
  expect(revisions.create).toHaveBeenCalledWith('doc-1', expect.objectContaining({ snapshot: draft.snapshot }));
  expect(screen.getByRole('combobox', { name: 'Revision' })).toBeTruthy();
});

test.each(['export', 'source'])('%s file deletion requires a modal confirmation', async type => {
  const draft = newDraft();
  const record = invoiceSchema.parse({ ...draft, id: 'doc-1', version: 1, createdAt: '2026-12-07T00:00:00Z', updatedAt: '2026-12-07T00:00:00Z' });
  const { exportsApi, originals } = jest.requireMock('../../services/api');
  const file = { id: 'file-1', filename: 'example.pdf', label: '', pageCount: 1, status: 'complete' };
  (revisions.list as jest.Mock).mockResolvedValue([]);
  exportsApi.list.mockResolvedValue(type === 'export' ? [file] : []);
  originals.list.mockResolvedValue(type === 'source' ? [file] : []);
  const api = type === 'export' ? exportsApi : originals;
  api.delete.mockReset().mockRejectedValueOnce(new Error('Try again.')).mockResolvedValue(undefined);
  render(<MemoryRouter><HistoryDialog owner="owner-a" record={record} current={draft.snapshot} close={() => {}} restored={() => {}} /></MemoryRouter>);
  const open = await screen.findByRole('button', { name: type === 'export' ? 'Delete PDF' : 'Delete original' });
  fireEvent.click(open); expect(api.delete).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
  expect(api.delete).not.toHaveBeenCalled();
  fireEvent.click(open);
  fireEvent.click(screen.getByRole('button', { name: 'Delete file' }));
  expect((await within(screen.getByRole('alertdialog')).findByRole('alert')).textContent).toContain('Try again.');
  fireEvent.click(screen.getByRole('button', { name: 'Delete file' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(api.delete).toHaveBeenLastCalledWith('doc-1', 'file-1');
  expect(screen.queryByRole('button', { name: type === 'export' ? 'Delete PDF' : 'Delete original' })).toBeNull();
});
