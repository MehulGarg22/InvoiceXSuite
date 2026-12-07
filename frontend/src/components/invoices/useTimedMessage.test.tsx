import { act, renderHook } from '@testing-library/react';
import { useTimedMessage } from './useTimedMessage';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('notifications expire after exactly six seconds', () => {
  const { result } = renderHook(useTimedMessage);
  act(() => result.current[1]('Saved.'));
  act(() => jest.advanceTimersByTime(5999));
  expect(result.current[0]).toBe('Saved.');
  act(() => jest.advanceTimersByTime(1));
  expect(result.current[0]).toBe('');
});

test('repeating a notification restarts its timer and an old timer cannot clear a newer message', () => {
  const { result, unmount } = renderHook(useTimedMessage);
  act(() => result.current[1]('Saved.'));
  act(() => jest.advanceTimersByTime(4000));
  act(() => result.current[1]('Saved.'));
  act(() => jest.advanceTimersByTime(4000));
  expect(result.current[0]).toBe('Saved.');
  act(() => result.current[1]('Exported.'));
  act(() => jest.advanceTimersByTime(5999));
  expect(result.current[0]).toBe('Exported.');
  unmount();
  expect(jest.getTimerCount()).toBe(0);
});
