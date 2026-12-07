import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { newDraft } from '../../models/invoice';
import { downloadBlob, pdfName, revisions, uploadExport } from '../../services/api';
import { capturePdf } from './preview';
import { ExportDialog } from './ExportDialog';

jest.mock('./preview', () => ({ capturePdf: jest.fn() }));
jest.mock('../../services/api', () => ({ downloadBlob: jest.fn(), errorText: String, pdfName: jest.fn(() => 'test.pdf'), revisions: { create: jest.fn() }, uploadExport: jest.fn() }));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
const originalGmailAccount = process.env.REACT_APP_GMAIL_ACCOUNT;
const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share');
const originalCanShare = Object.getOwnPropertyDescriptor(navigator, 'canShare');
function nativeShare(share: jest.Mock | undefined, canShare: jest.Mock | undefined) {
  Object.defineProperty(navigator, 'share', { configurable: true, value: share });
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare });
}
beforeEach(() => {
  jest.clearAllMocks();
  process.env.REACT_APP_GMAIL_ACCOUNT = ' official.sender+invoices@example.test '; 
  (pdfName as jest.Mock).mockReset().mockReturnValue('test.pdf');
  (capturePdf as jest.Mock).mockReset().mockImplementation(async snapshot => ({ snapshot, blob: new Blob(['pdf'], { type: 'application/pdf' }), blankPages: [], pageCount: 1 }));
  (revisions.create as jest.Mock).mockReset().mockResolvedValue({ id: 'revision-test' });
  (uploadExport as jest.Mock).mockReset().mockResolvedValue(undefined);
  nativeShare(undefined, undefined);
  jest.spyOn(window, 'open').mockImplementation(() => null);
});
afterEach(() => {
  jest.restoreAllMocks();
  if (originalGmailAccount === undefined) delete process.env.REACT_APP_GMAIL_ACCOUNT;
  else process.env.REACT_APP_GMAIL_ACCOUNT = originalGmailAccount;
  if (originalShare) Object.defineProperty(navigator, 'share', originalShare);
  else delete (navigator as Partial<Navigator>).share;
  if (originalCanShare) Object.defineProperty(navigator, 'canShare', originalCanShare);
  else delete (navigator as Partial<Navigator>).canShare;
});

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

const shareActions = ['Send via Gmail', 'Send on WhatsApp'] as const;

test.each(['Send on WhatsApp'] as const)('%s waits for saving and shares the generated PDF File when supported', async action => {
  let finish!: () => void;
  const beforeExport = jest.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  const share = jest.fn().mockResolvedValue(undefined), canShare = jest.fn().mockReturnValue(true);
  nativeShare(share, canShare);
  const snapshot = newDraft().snapshot;
  render(<ExportDialog invoiceId="test" name="Test" snapshot={snapshot} images={{}} ready close={() => {}} beforeExport={beforeExport} />);
  const button = screen.getByRole('button', { name: action });
  expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  expect(button.querySelector('svg')?.getAttribute('focusable')).toBe('false');
  expect(button.querySelector('img')).toBeNull();
  fireEvent.click(button);
  expect(beforeExport).toHaveBeenCalledTimes(1);
  expect(capturePdf).not.toHaveBeenCalled(); expect(share).not.toHaveBeenCalled();
  finish();
  await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
  const file = share.mock.calls[0][0].files[0];
  expect(file).toBeInstanceOf(File); expect(file.name).toBe('test.pdf'); expect(file.type).toBe('application/pdf'); expect(file.size).toBe(3);
  expect(canShare).toHaveBeenCalledWith({ files: [file] });
  expect(capturePdf).toHaveBeenCalledWith(snapshot, {}); expect(pdfName).toHaveBeenCalledWith('Test');
  expect(share).toHaveBeenCalledWith(expect.objectContaining({ title: 'Test', text: expect.stringContaining('Document: Test') }));
  expect(downloadBlob).not.toHaveBeenCalled(); expect(window.open).not.toHaveBeenCalled();
  expect(revisions.create).not.toHaveBeenCalled(); expect(uploadExport).not.toHaveBeenCalled();
});

test.each(shareActions)('%s downloads and opens an encoded message when file sharing is unsupported', async action => {
  const share = jest.fn(), canShare = jest.fn().mockReturnValue(false);
  nativeShare(share, canShare);
  const snapshot = newDraft().snapshot;
  snapshot.metadata.invoiceNumber = 'INV & 42'; snapshot.recipient.clientName = 'Example Client';
  render(<ExportDialog invoiceId="test" name={'Test & Co\nInvoice?#'} snapshot={snapshot} images={{}} ready close={() => {}} beforeExport={async () => {}} />);
  fireEvent.click(screen.getByRole('button', { name: action }));
  await screen.findByText(/Attach the downloaded PDF/);
  expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'test.pdf'); expect(share).not.toHaveBeenCalled();
  expect(window.open).toHaveBeenCalledWith(expect.any(String), '_blank', 'noopener,noreferrer');
  const url = new URL((window.open as jest.Mock).mock.calls[0][0]);
  const email = action === 'Send via Gmail';
  expect(url.origin).toBe(email ? 'https://mail.google.com' : 'https://wa.me');
  if (email) {
    expect(url.pathname).toBe('/mail/');
    expect(url.searchParams.get('authuser')).toBe('official.sender+invoices@example.test');
    expect(url.searchParams.get('view')).toBe('cm'); expect(url.searchParams.get('fs')).toBe('1');
    expect(url.searchParams.get('su')).toBe('Test & Co Invoice?#');
    expect(url.searchParams.has('to')).toBe(false);
    expect(canShare).not.toHaveBeenCalled();
  }
  const summary = url.searchParams.get(email ? 'body' : 'text');
  expect(summary).toContain('Document: Test & Co Invoice?#'); expect(summary).toContain('Document number: INV & 42');
  expect(summary).toContain('Client: Example Client'); expect(summary).toContain('PDF: test.pdf');
  expect(screen.getByRole('link', { name: email ? 'Open Gmail' : 'Open WhatsApp' }).getAttribute('href')).toBe(url.href);
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
  expect(screen.queryByText(/Attach the downloaded PDF/)).toBeNull(); expect(screen.queryByRole('link')).toBeNull();
});

test.each(shareActions)('%s blocks sharing, downloading, and opening apps when saving fails', async action => {
  const share = jest.fn(), canShare = jest.fn().mockReturnValue(true);
  nativeShare(share, canShare);
  render(<ExportDialog invoiceId="test" name="Test" snapshot={newDraft().snapshot} images={{}} ready close={() => {}}
    beforeExport={async () => { throw new Error('Resolve the save conflict.'); }} />);
  fireEvent.click(screen.getByRole('button', { name: action }));
  await screen.findByRole('alert');
  expect(capturePdf).not.toHaveBeenCalled(); expect(pdfName).not.toHaveBeenCalled();
  expect(canShare).not.toHaveBeenCalled(); expect(share).not.toHaveBeenCalled();
  expect(downloadBlob).not.toHaveBeenCalled(); expect(window.open).not.toHaveBeenCalled();
});

test.each(shareActions)('%s blocks PDFs with blank pages before file sharing or fallback', async action => {
  (capturePdf as jest.Mock).mockResolvedValue({ blob: new Blob(['pdf']), blankPages: [1] });
  const share = jest.fn(); nativeShare(share, jest.fn().mockReturnValue(true));
  render(<ExportDialog invoiceId="test" name="Test" snapshot={newDraft().snapshot} images={{}} ready close={() => {}} beforeExport={async () => {}} />);
  fireEvent.click(screen.getByRole('button', { name: action }));
  await screen.findByRole('alert'); expect(screen.getByText('Error: Review blank PDF pages before exporting.')).toBeTruthy();
  expect(pdfName).not.toHaveBeenCalled(); expect(share).not.toHaveBeenCalled(); expect(downloadBlob).not.toHaveBeenCalled(); expect(window.open).not.toHaveBeenCalled();
});

test('canceling native sharing does not download or open a fallback app', async () => {
  const share = jest.fn().mockRejectedValue(Object.assign(new Error('Canceled'), { name: 'AbortError' }));
  nativeShare(share, jest.fn().mockReturnValue(true));
  render(<ExportDialog invoiceId="test" name="Test" snapshot={newDraft().snapshot} images={{}} ready close={() => {}} beforeExport={async () => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Send on WhatsApp' }));
  await waitFor(() => expect((screen.getByRole('button', { name: 'Send on WhatsApp' }) as HTMLButtonElement).disabled).toBe(false));
  expect(share).toHaveBeenCalledTimes(1); expect(screen.queryByRole('alert')).toBeNull();
  expect(downloadBlob).not.toHaveBeenCalled(); expect(window.open).not.toHaveBeenCalled();
});

test('expired native share activation falls back to downloading the PDF and opening WhatsApp', async () => {
  nativeShare(jest.fn().mockRejectedValue(Object.assign(new Error('Activation expired'), { name: 'NotAllowedError' })), jest.fn().mockReturnValue(true));
  render(<ExportDialog invoiceId="test" name="Test" snapshot={newDraft().snapshot} images={{}} ready close={() => {}} beforeExport={async () => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Send on WhatsApp' }));
  await screen.findByText(/Attach the downloaded PDF/);
  expect(downloadBlob).toHaveBeenCalledTimes(1); expect(window.open).toHaveBeenCalledWith(expect.stringContaining('https://wa.me/?text='), '_blank', 'noopener,noreferrer');
});

test('missing sharing APIs and blocked app opening leave a usable attachment reminder and app link', async () => {
  (window.open as jest.Mock).mockImplementation(() => { throw new Error('Blocked'); });
  render(<ExportDialog invoiceId="test" name="Test" snapshot={newDraft().snapshot} images={{}} ready close={() => {}} beforeExport={async () => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Send on WhatsApp' }));
  await screen.findByText(/Attach the downloaded PDF/);
  expect(downloadBlob).toHaveBeenCalledTimes(1); expect(screen.getByRole('link', { name: 'Open WhatsApp' })).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('download and archive retain their shared capture and existing archive metadata', async () => {
  const beforeExport = jest.fn().mockResolvedValue(undefined), snapshot = newDraft().snapshot;
  render(<ExportDialog invoiceId="test" name="Test" snapshot={snapshot} images={{}} ready close={() => {}} beforeExport={beforeExport} />);
  fireEvent.change(screen.getByLabelText('Archive label'), { target: { value: 'Client copy' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save exact PDF to archive' }));
  await screen.findByText('PDF archived.');
  expect(revisions.create).toHaveBeenCalledWith('test', expect.objectContaining({ name: 'PDF export', snapshot }));
  expect(uploadExport).toHaveBeenCalledWith('test', expect.objectContaining({ revisionId: 'revision-test', filename: 'test.pdf', label: 'Client copy', pageCount: 1 }), expect.any(Blob));
  fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
  await screen.findByText('PDF downloaded.');
  expect(beforeExport).toHaveBeenCalledTimes(2); expect(capturePdf).toHaveBeenCalledTimes(1);
  expect(downloadBlob).toHaveBeenCalledTimes(1); expect(uploadExport).toHaveBeenCalledTimes(1);
});

test('a share error preserves pending archive retry identity and its locked label', async () => {
  const beforeExport = jest.fn().mockResolvedValue(undefined);
  (uploadExport as jest.Mock).mockRejectedValueOnce(new Error('Archive upload failed.')).mockResolvedValue(undefined);
  render(<ExportDialog invoiceId="test" name="Test" snapshot={newDraft().snapshot} images={{}} ready close={() => {}} beforeExport={beforeExport} />);
  fireEvent.click(screen.getByRole('button', { name: 'Save exact PDF to archive' }));
  await screen.findByRole('button', { name: 'Retry archive upload' });
  const identity = (revisions.create as jest.Mock).mock.calls[0][1].id;
  beforeExport.mockRejectedValueOnce(new Error('Save failed.'));
  fireEvent.click(screen.getByRole('button', { name: 'Send via Gmail' }));
  await screen.findByText('Error: Save failed.');
  expect((screen.getByLabelText('Archive label') as HTMLInputElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Retry archive upload' }));
  await screen.findByText('PDF archived.');
  expect((revisions.create as jest.Mock).mock.calls[1][1].id).toBe(identity);
  expect(downloadBlob).not.toHaveBeenCalled(); expect(window.open).not.toHaveBeenCalled();
});

test('Gmail targets only the configured sender and recipient even when native file sharing is supported', async () => {
  const share = jest.fn(), canShare = jest.fn().mockReturnValue(true), beforeExport = jest.fn().mockResolvedValue(undefined);
  nativeShare(share, canShare);
  const snapshot = newDraft().snapshot;
  snapshot.recipient.email = ' client+invoices@example.test ';
  snapshot.issuer.email = 'different.issuer@example.test';
  render(<ExportDialog invoiceId="test" name="Invoice & details" snapshot={snapshot} images={{}} ready close={() => {}} beforeExport={beforeExport} />);
  const button = screen.getByRole('button', { name: 'Send via Gmail' });
  expect(button.querySelectorAll('svg path')).toHaveLength(5); expect(button.querySelector('img')).toBeNull();
  expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  fireEvent.click(button);
  await screen.findByText(/Attach the downloaded PDF/);
  expect(beforeExport).toHaveBeenCalledTimes(1); expect(capturePdf).toHaveBeenCalledWith(snapshot, {}); expect(pdfName).toHaveBeenCalledWith('Invoice & details');
  expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'test.pdf');
  expect(window.open).toHaveBeenCalledWith(expect.stringContaining('https://mail.google.com/mail/?authuser='), '_blank', 'noopener,noreferrer');
  const url = new URL((window.open as jest.Mock).mock.calls[0][0]);
  expect(url.searchParams.getAll('authuser')).toEqual(['official.sender+invoices@example.test']);
  expect(url.searchParams.get('to')).toBe('client+invoices@example.test');
  expect(url.searchParams.get('su')).toBe('Invoice & details'); expect(url.searchParams.get('body')).toContain('PDF: test.pdf');
  expect((downloadBlob as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan((window.open as jest.Mock).mock.invocationCallOrder[0]);
  expect(share).not.toHaveBeenCalled(); expect(canShare).not.toHaveBeenCalled();
  expect(screen.queryByRole('combobox')).toBeNull(); expect(screen.queryByRole('listbox')).toBeNull();
  expect(screen.getByRole('link', { name: 'Open Gmail' }).getAttribute('href')).toBe(url.href);
});

test.each([undefined, '', '   \n  '])('missing Gmail configuration (%s) blocks opening any signed-in account', async account => {
  if (account === undefined) delete process.env.REACT_APP_GMAIL_ACCOUNT; else process.env.REACT_APP_GMAIL_ACCOUNT = account;
  const beforeExport = jest.fn().mockResolvedValue(undefined), share = jest.fn(), canShare = jest.fn().mockReturnValue(true);
  nativeShare(share, canShare);
  render(<ExportDialog invoiceId="test" name="Test" snapshot={newDraft().snapshot} images={{}} ready close={() => {}} beforeExport={beforeExport} />);
  fireEvent.click(screen.getByRole('button', { name: 'Send via Gmail' }));
  const alert = await screen.findByRole('alert'); expect(alert.textContent).toContain('REACT_APP_GMAIL_ACCOUNT');
  expect(beforeExport).toHaveBeenCalledTimes(1); expect(capturePdf).toHaveBeenCalledTimes(1); expect(pdfName).toHaveBeenCalledWith('Test');
  expect(downloadBlob).not.toHaveBeenCalled(); expect(window.open).not.toHaveBeenCalled(); expect(share).not.toHaveBeenCalled(); expect(canShare).not.toHaveBeenCalled();
  expect(screen.queryByRole('link')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' })); expect(screen.queryByRole('alert')).toBeNull();
});

test.each(['0', 'sender@example.test,other@example.test'])('invalid single-account Gmail configuration (%s) cannot select a different account', async account => {
  process.env.REACT_APP_GMAIL_ACCOUNT = account;
  render(<ExportDialog invoiceId="test" name="Test" snapshot={newDraft().snapshot} images={{}} ready close={() => {}} beforeExport={async () => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Send via Gmail' }));
  await screen.findByRole('alert'); expect(downloadBlob).not.toHaveBeenCalled(); expect(window.open).not.toHaveBeenCalled();
});

test('missing Gmail configuration does not prevent WhatsApp fallback', async () => {
  delete process.env.REACT_APP_GMAIL_ACCOUNT;
  render(<ExportDialog invoiceId="test" name="Test" snapshot={newDraft().snapshot} images={{}} ready close={() => {}} beforeExport={async () => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Send on WhatsApp' }));
  await screen.findByText(/Attach the downloaded PDF/);
  expect(window.open).toHaveBeenCalledWith(expect.stringContaining('https://wa.me/?text='), '_blank', 'noopener,noreferrer');
  expect(downloadBlob).toHaveBeenCalledTimes(1); expect(screen.queryByRole('alert')).toBeNull();
});
