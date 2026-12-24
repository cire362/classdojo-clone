import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { MotionGlobalConfig } from 'motion/react';
import { presenceConfig } from '../src/lib/presence';

// Анимации в тестах не нужны: элементы появляются и исчезают сразу
MotionGlobalConfig.skipAnimations = true;
presenceConfig.skipExit = true;

// Стилей в тестах нет, а от них зависят имена элементов: браузер отделяет пробелом блоки, и блоком становится всё,
// что лежит во flex или вынесено из потока. Без этого правила имя кнопки «Маша всего 10» читалось бы «Машавсего10»
const layout = document.createElement('style');
layout.textContent = `
  .block, .sr-only, .absolute, :is(.flex, .inline-flex, .btn, .icon-btn, .chip, .tab) > * { display: block }
  [hidden] { display: none !important }
`;
document.head.append(layout);

// jsdom не реализует matchMedia и scrollIntoView
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }) as MediaQueryList;
}
Element.prototype.scrollIntoView = function () {};

afterEach(() => cleanup());
