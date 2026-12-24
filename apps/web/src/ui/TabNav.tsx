import { useLayoutEffect, useRef, type ReactNode } from 'react';

/** Вкладки страницы: на телефоне лента, от планшета перенос на вторую строку, потому что мышью ленту листать неудобно */
const PAGE_TABS = '-mx-4 px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 md:flex-wrap md:gap-x-0.5 md:[&_.tab]:px-3';

/**
 * Лента вкладок. Открытую вкладку, которая не поместилась, прокручивает на середину: иначе после перехода по ссылке
 * или обновления страницы не видно, какой раздел открыт. active меняется вместе с открытой вкладкой и составом ленты
 */
export function TabNav({ label, active, className = PAGE_TABS, children }: {
  label: string;
  active: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = ref.current;
    const tab = nav?.querySelector('[aria-current="page"]');
    if (!nav || !tab) return;
    const box = nav.getBoundingClientRect();
    const own = tab.getBoundingClientRect();
    if (own.left >= box.left && own.right <= box.right) return;
    // Двигаем только саму ленту: scrollIntoView сдвинул бы и страницу
    nav.scrollLeft += own.left + own.width / 2 - (box.left + box.width / 2);
  }, [active]);
  return (
    <nav ref={ref} aria-label={label} className={`flex gap-1 overflow-x-auto ${className}`}>
      {children}
    </nav>
  );
}
