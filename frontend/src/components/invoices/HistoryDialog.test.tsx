import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { invoiceSchema, newDraft } from '../../models/invoice';
import { revisions } from '../../services/api';
import { HistoryDialog } from './HistoryDialog';

jest.mock('./branding', () => ({ useBranding: () => ({ images: {}, ready: true }) }));
jest.mock('./preview', () => ({ PdfViewer: () => null, usePreview: () => ({ pending: false }) }));
jest.mock('../../services/api', () => ({
  downloadBlob: jest.fn(), errorText: String, exportsApi: { list: jest.fn() },
  invoices: { create: jest.fn() }, originals: { list: jest.fn() },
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
