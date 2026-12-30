import { useEffect, useState } from 'react';

const WAIT_MS = 300;

/** The value once it has stopped changing, so typing a word asks the server once and not per letter. */
export function useDebounced<T>(value: T): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), WAIT_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}
