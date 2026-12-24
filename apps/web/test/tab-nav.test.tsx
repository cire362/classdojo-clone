import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TabNav } from '../src/ui/TabNav';

afterEach(() => { vi.restoreAllMocks(); });

/** Лента видна на 0–300 px, вкладки по 100 px идут подряд и сдвигаются вместе с прокруткой */
function layout() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.tagName === 'NAV') return new DOMRect(0, 0, 300, 44);
    const nav = this.closest('nav')!;
    return new DOMRect([...nav.children].indexOf(this) * 100 - nav.scrollLeft, 0, 100, 44);
  });
}
const strip = (active: number) => (
  <TabNav label="Разделы" active={String(active)}>
    {[0, 1, 2, 3, 4, 5].map((i) => <button key={i} aria-current={i === active ? 'page' : undefined}>Раздел {i}</button>)}
  </TabNav>
);

it('открытая вкладка за краем экрана прокручивается на середину ленты', () => {
  layout();
  const view = render(strip(4));
  const nav = screen.getByRole('navigation', { name: 'Разделы' });
  expect(nav.scrollLeft).toBe(300);
  view.rerender(strip(2));
  expect(nav.scrollLeft).toBe(100);
});

it('видимая вкладка не двигает ленту', () => {
  layout();
  render(strip(2));
  expect(screen.getByRole('navigation', { name: 'Разделы' }).scrollLeft).toBe(0);
});
