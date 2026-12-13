import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { presetSchema } from '../../models/invoice';
import { assets, createAsset, presets } from '../../services/api';
import { DefaultProfileDialog } from './DefaultProfileDialog';
import { defaultProfileName } from './defaultProfile';

jest.mock('../../services/api', () => ({ assets: { list: jest.fn(), download: jest.fn(), delete: jest.fn() }, presets: { list: jest.fn(), create: jest.fn() }, createAsset: jest.fn(), errorText: String }));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  URL.createObjectURL = jest.fn(() => 'blob:profile-preview'); URL.revokeObjectURL = jest.fn();
});
beforeEach(() => {
  jest.clearAllMocks(); localStorage.clear();
  (presets.list as jest.Mock).mockResolvedValue([]); (assets.list as jest.Mock).mockResolvedValue([]);
  (assets.download as jest.Mock).mockResolvedValue(new Blob(['image']));
  (createAsset as jest.Mock).mockResolvedValue({ id: 'logo', kind: 'logo', name: 'logo.png', status: 'complete' });
  (presets.create as jest.Mock).mockImplementation(async data => presetSchema.parse({ ...data, id: 'saved', createdAt: '2026-01-01T00:00:00Z' }));
});
const templates = { 'advocate-expense-bill': 'Advocate expense bill', 'classic-tax': 'Classic tax invoice', 'modern-saas': 'Modern service invoice', minimalist: 'Minimalist', 'compact-freelance': 'Compact', 'detailed-ledger': 'Detailed' };
async function open(edit = true) {
  render(<DefaultProfileDialog owner="owner-test" templates={templates} close={() => {}} />);
  await waitFor(() => expect((screen.getByRole('button', { name: 'Edit profile' }) as HTMLButtonElement).disabled).toBe(false));
  if (edit) fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
}
test('edits letterhead, completes branding upload, and persists the default preset', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('Advocate / business name'), { target: { value: 'Example Advocate' } });
  fireEvent.change(screen.getByLabelText('Designation'), { target: { value: 'Advocate' } });
  fireEvent.change(screen.getByLabelText('Default template'), { target: { value: 'classic-tax' } });
  fireEvent.change(screen.getByLabelText('Stamp lines (up to 8, one per line)'), { target: { value: 'Example Firm\nAdvocate' } });
  fireEvent.change(screen.getByLabelText('Upload logo'), { target: { files: [new File(['image'], 'logo.png', { type: 'image/png' })] } });
  await waitFor(() => expect((screen.getByLabelText('Saved logo') as HTMLSelectElement).value).toBe('logo'));
  fireEvent.submit(screen.getByRole('button', { name: 'Save default profile' }).closest('form')!);
  await screen.findByText('Default profile saved. It will apply to newly created bills on your signed-in devices.');
  expect(presets.create).toHaveBeenCalledWith(expect.objectContaining({ name: defaultProfileName, template: 'classic-tax', logoAssetId: 'logo',
    issuer: expect.objectContaining({ businessName: 'Example Advocate', name: 'Example Advocate', designation: 'Advocate', logoAssetId: 'logo', stampLines: ['Example Firm', 'Advocate'] }) }));
  expect(localStorage.getItem('invoice-ledger:default-profile:owner-test')).toBe('saved');
  expect((screen.getByRole('group', { name: 'Letterhead details' }) as HTMLFieldSetElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: 'Save default profile' }) as HTMLButtonElement).disabled).toBe(true);
});
test('invalid profile values surface an error without leaving the form busy', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('logo width (pt)'), { target: { value: '601' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Save default profile' }).closest('form')!);
  await screen.findByRole('alert'); expect(presets.create).not.toHaveBeenCalled();
  await waitFor(() => expect((screen.getByRole('button', { name: 'Save default profile' }) as HTMLButtonElement).disabled).toBe(false));
});


test('opens locked, blocks saving and uploads, then enables every field after explicit Edit', async () => {
  await open(false);
  const fields = screen.getByRole('group', { name: 'Letterhead details' }) as HTMLFieldSetElement;
  expect(fields.disabled).toBe(true);
  for (const field of fields.querySelectorAll('input, select, textarea')) expect(field.matches(':disabled')).toBe(true);
  const save = screen.getByRole('button', { name: 'Save default profile' }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  fireEvent.submit(save.closest('form')!); expect(presets.create).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Upload logo'), { target: { files: [new File(['image'], 'synthetic.png', { type: 'image/png' })] } });
  expect(createAsset).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  expect(fields.disabled).toBe(false); expect(save.disabled).toBe(false);
  for (const field of fields.querySelectorAll('input, select, textarea')) expect(field.matches(':disabled')).toBe(false);
});

test('deleting the selected saved logo clears the new-bill default after confirmation',async()=>{
  (assets.delete as jest.Mock).mockResolvedValue(undefined);
  await open();
  fireEvent.change(screen.getByLabelText('Upload logo'),{target:{files:[new File(['image'],'logo.png',{type:'image/png'})]}});
  fireEvent.click(await screen.findByRole('button',{name:'Delete saved logo'}));
  expect(assets.delete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Delete saved image'}));
  await waitFor(()=>expect((screen.getByLabelText('Saved logo') as HTMLSelectElement).value).toBe(''));
  fireEvent.click(screen.getByRole('button',{name:'Save default profile'}));
  await waitFor(()=>expect(presets.create).toHaveBeenCalledWith(expect.objectContaining({logoAssetId:null,issuer:expect.objectContaining({logoAssetId:null})})));
});
