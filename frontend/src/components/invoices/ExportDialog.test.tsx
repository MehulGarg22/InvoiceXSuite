import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { newDraft } from '../../models/invoice';
import { downloadBlob } from '../../services/api';
import { capturePdf } from './preview';
import { ExportDialog } from './ExportDialog';

jest.mock('./preview', () => ({ capturePdf: jest.fn() }));
jest.mock('../../services/api', () => ({ downloadBlob: jest.fn(), errorText: String, pdfName: () => 'test.pdf', revisions: {}, uploadExport: jest.fn() }));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
beforeEach(() => jest.clearAllMocks());

test('waits for a successful save before rendering or downloading an export', async () => {
  let finish!: () => void;
  const beforeExport = jest.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  (capturePdf as jest.Mock).mockResolvedValue({ blob: new Blob(['pdf']), blankPages: [] });
  render(<ExportDialog invoiceId="test" name="Test" snapshot={newDraft().snapshot} images={{}} ready close={() => {}} beforeExport={beforeExport} />);
  fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
  expect(beforeExport).toHaveBeenCalledTimes(1);
  expect(capturePdf).not.toHaveBeenCalled();
  expect(downloadBlob).not.toHaveBeenCalled();
  finish();
  await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(1));
});

test('a failed save blocks PDF download and explains the error', async () => {
  render(<ExportDialog invoiceId="test" name="Test" snapshot={newDraft().snapshot} images={{}} ready close={() => {}}
    beforeExport={async () => { throw new Error('Resolve the save conflict.'); }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
  await screen.findByRole('alert');
  expect(capturePdf).not.toHaveBeenCalled(); expect(downloadBlob).not.toHaveBeenCalled();
});
