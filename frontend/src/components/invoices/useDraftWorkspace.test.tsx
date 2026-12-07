import { act, renderHook } from '@testing-library/react';
import { invoiceSchema, newDraft } from '../../models/invoice';
import { ApiError, invoices } from '../../services/api';
import { useDraftWorkspace } from './useDraftWorkspace';
import { useAutosave } from './useAutosave';

jest.mock('../../services/api', () => ({
  ApiError: jest.requireActual('../../services/api').ApiError,
  invoices: { get: jest.fn(), update: jest.fn() }, errorText: String,
}));
const record = invoiceSchema.parse({ ...newDraft(), id: 'autosave-test', version: 1, createdAt: '2026-12-07T00:00:00Z', updatedAt: '2026-12-07T00:00:00Z' });
beforeEach(() => {
  jest.clearAllMocks(); localStorage.clear();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  (invoices.get as jest.Mock).mockResolvedValue(record);
  (invoices.update as jest.Mock).mockImplementation(async (_id, version, draft) => ({ ...record, ...draft, version: version + 1 }));
});
afterEach(() => jest.useRealTimers());

test('autosave saves the latest dirty draft at two minutes without resetting when typing', async () => {
  jest.useFakeTimers();
  const { result, unmount } = renderHook(() => {
    const draft = useDraftWorkspace('test-owner', record.id);
    useAutosave(() => { if (draft.dirty && !draft.conflict && !draft.offline) void draft.save(); });
    return draft;
  });
  await act(async () => { await (invoices.get as jest.Mock).mock.results[0].value; });
  act(() => result.current.change(value => ({ ...value, name: 'First edit' })));
  act(() => jest.advanceTimersByTime(60000));
  act(() => result.current.change(value => ({ ...value, name: 'Latest edit' })));
  act(() => jest.advanceTimersByTime(59999));
  expect(invoices.update).not.toHaveBeenCalled();
  await act(async () => { jest.advanceTimersByTime(1); });
  expect(invoices.update).toHaveBeenCalledTimes(1);
  expect(invoices.update).toHaveBeenCalledWith(record.id, 1, expect.objectContaining({ name: 'Latest edit' }));
  expect(result.current.dirty).toBe(false);
  await act(async () => { jest.advanceTimersByTime(120000); });
  expect(invoices.update).toHaveBeenCalledTimes(1);
  const clearInterval = jest.spyOn(window, 'clearInterval');
  unmount(); expect(clearInterval).toHaveBeenCalledTimes(1); clearInterval.mockRestore();
});

test('serializes competing saves and preserves edits made while saving', async () => {
  let finish!: (value: unknown) => void;
  (invoices.update as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const { result } = renderHook(() => useDraftWorkspace('test-owner', record.id));
  await act(async () => { await (invoices.get as jest.Mock).mock.results[0].value; });
  act(() => result.current.change(value => ({ ...value, name: 'First edit' })));
  let first!: ReturnType<typeof result.current.save>;
  act(() => { first = result.current.save(); });
  act(() => result.current.change(value => ({ ...value, name: 'Second edit' })));
  let second!: ReturnType<typeof result.current.save>;
  act(() => { second = result.current.save(); });
  expect(invoices.update).toHaveBeenCalledTimes(1);
  await act(async () => { finish({ ...record, name: 'First edit', version: 2 }); await Promise.all([first, second]); });
  expect(invoices.update).toHaveBeenCalledTimes(2);
  expect(invoices.update).toHaveBeenLastCalledWith(record.id, 2, expect.objectContaining({ name: 'Second edit' }));
  expect(result.current.state?.draft.name).toBe('Second edit');
  expect(result.current.dirty).toBe(false);
});

test('save conflicts reject the save and keep local edits for resolution', async () => {
  const { result } = renderHook(() => useDraftWorkspace('test-owner', record.id));
  await act(async () => { await (invoices.get as jest.Mock).mock.results[0].value; });
  act(() => result.current.change(value => ({ ...value, name: 'My edits' })));
  const conflict = new ApiError(409, 'Changed elsewhere.');
  (invoices.update as jest.Mock).mockRejectedValueOnce(conflict);
  (invoices.get as jest.Mock).mockResolvedValueOnce({ ...record, version: 2 });
  await act(async () => { await expect(result.current.save()).rejects.toBe(conflict); });
  expect(result.current.conflict?.version).toBe(2);
  expect(result.current.state?.draft.name).toBe('My edits');
  await expect(result.current.save()).rejects.toThrow('Resolve the save conflict');
  expect(invoices.update).toHaveBeenCalledTimes(1);
});

test('offline edits remain cached and are not sent to the API', async () => {
  const { result } = renderHook(() => useDraftWorkspace('test-owner', record.id));
  await act(async () => { await (invoices.get as jest.Mock).mock.results[0].value; });
  act(() => result.current.change(value => ({ ...value, name: 'Offline edit' })));
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
  await expect(result.current.save()).rejects.toThrow('offline');
  expect(invoices.update).not.toHaveBeenCalled();
  expect(localStorage.getItem('invoice-ledger:draft:test-owner:' + record.id)).toContain('Offline edit');
});

test('applyAndSave persists a status update in one step without losing version synchronization', async () => {
  const { result } = renderHook(() => useDraftWorkspace('test-owner', record.id));
  await act(async () => { await (invoices.get as jest.Mock).mock.results[0].value; });
  await act(async () => {
    await result.current.applyAndSave(current => ({
      ...current,
      snapshot: { ...current.snapshot, metadata: { ...current.snapshot.metadata, status: 'paid' } },
    }));
  });
  expect(invoices.update).toHaveBeenCalledWith(record.id, 1, expect.objectContaining({
    snapshot: expect.objectContaining({ metadata: expect.objectContaining({ status: 'paid' }) }),
  }));
  expect(result.current.state?.draft.snapshot.metadata.status).toBe('paid');
  expect(result.current.state?.record.version).toBe(2);
  expect(result.current.dirty).toBe(false);
});
