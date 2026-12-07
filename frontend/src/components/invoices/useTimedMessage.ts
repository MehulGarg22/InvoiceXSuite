import { useCallback, useEffect, useState } from 'react';

export const notificationDuration = 6000;
export function useTimedMessage() {
  const [message, setMessage] = useState({ text: '' });
  const update = useCallback((text: string) => setMessage({ text }), []);
  useEffect(() => {
    if (!message.text) return;
    const timer = window.setTimeout(() => setMessage(current => current === message ? { text: '' } : current), notificationDuration);
    return () => window.clearTimeout(timer);
  }, [message]);
  return [message.text, update] as const;
}
