import { useEffect, useRef } from 'react';

export function useAutosave(action: () => void) {
  const latest = useRef(action); latest.current = action;
  useEffect(() => {
    const timer = window.setInterval(() => latest.current(), 120_000);
    return () => window.clearInterval(timer);
  }, []);
}
