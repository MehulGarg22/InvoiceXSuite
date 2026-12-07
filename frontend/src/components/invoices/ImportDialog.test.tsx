import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { snapshotSchema } from '../../models/invoice';
import { createAsset, importer } from '../../services/api';
import { extractPdfImages } from './pdfImages';
import { ImportDialog } from './ImportDialog';

jest.mock('./pdfImages', () => ({ extractPdfImages: jest.fn() }));
jest.mock('./PdfRegionPicker', () => ({ PdfRegionPicker: () => null }));
jest.mock('../../services/api', () => ({ createAsset: jest.fn(), importer: { attach: jest.fn() }, errorText: String }));
const review = { issuer: {}, recipient: {}, metadata: {}, lineItems: [], warnings: [], unclassified: [] };
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  URL.createObjectURL = jest.fn(() => 'blob:synthetic-preview'); URL.revokeObjectURL = jest.fn();
});
beforeEach(() => {
  jest.clearAllMocks();
  (importer.attach as jest.Mock).mockResolvedValue({ original: { filename: 'test.pdf' }, review });
  (extractPdfImages as jest.Mock).mockResolvedValue({ images: [{ id: 'image', page: 1, file: new File(['image'], 'image.png', { type: 'image/png' }) }], warnings: [] });
});

test('reviews extracted PDF images and uploads selected branding before applying the draft', async () => {
  const apply = jest.fn(), close = jest.fn();
  (createAsset as jest.Mock).mockResolvedValue({ id: 'new-logo', kind: 'logo' });
  render(<ImportDialog invoiceId="test" snapshot={snapshotSchema.parse({ signatureAssetId: 'existing-signature' })} apply={apply} close={close} />);
  fireEvent.change(screen.getByLabelText('Attach a PDF, DOCX or text file'), { target: { files: [new File(['pdf'], 'test.pdf', { type: 'application/pdf' })] } });
  await screen.findByRole('heading', { name: 'Extracted images' });
  expect(createAsset).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Use image 1 as'), { target: { value: 'logo' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply reviewed fields' }));
  await waitFor(() => expect(apply).toHaveBeenCalledTimes(1));
  expect(apply.mock.calls[0][0].logoAssetId).toBe('new-logo');
  expect(apply.mock.calls[0][0].issuer.logoAssetId).toBe('new-logo');
  expect(apply.mock.calls[0][0].signatureAssetId).toBe('existing-signature');
  expect(close).toHaveBeenCalledTimes(1);
});

test('a branding upload failure leaves the review open without applying partial changes', async () => {
  const apply = jest.fn(), close = jest.fn();
  (createAsset as jest.Mock).mockRejectedValue(new Error('Upload failed.'));
  render(<ImportDialog invoiceId="test" snapshot={snapshotSchema.parse({})} apply={apply} close={close} />);
  fireEvent.change(screen.getByLabelText('Attach a PDF, DOCX or text file'), { target: { files: [new File(['pdf'], 'test.pdf', { type: 'application/pdf' })] } });
  await screen.findByRole('heading', { name: 'Extracted images' });
  fireEvent.change(screen.getByLabelText('Use image 1 as'), { target: { value: 'signature' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply reviewed fields' }));
  await screen.findByRole('alert');
  expect(apply).not.toHaveBeenCalled(); expect(close).not.toHaveBeenCalled();
});
