import { useEffect, useState } from 'react';
import { dateKey } from '../../../lib/hooks';

/** Сегодняшний день и минуты от полуночи: экран, открытый весь день, сам переходит к следующему занятию */
export function useNow() {
  const [at, setAt] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setAt(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return { today: dateKey(at), now: at.getHours() * 60 + at.getMinutes() };
}
