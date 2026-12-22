import { Component, type ReactNode } from 'react';
import { WarningIcon } from '@phosphor-icons/react';

/** Так Chrome, Firefox и Safari сообщают, что код страницы не загрузился; остальные ошибки — сбой самой страницы */
const CHUNK_ERROR = /dynamically imported module|importing a module script failed|unable to preload/i;

type Failure = 'network' | 'bug';
const HINT: Record<Failure, string> = {
  network: 'Похоже, пропал интернет или сайт обновился. Когда связь появится, обновите страницу.',
  bug: 'На странице произошла ошибка. Обновите её, а если не поможет, откройте другой раздел и сообщите администрации.',
};

/**
 * Если страница не открылась (не загрузился её код или в ней ошибка), показываем понятное
 * сообщение вместо пустого экрана. resetKey — сбрасывает ошибку при переходе на другую страницу.
 */
export class ChunkErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { failed: Failure | null }> {
  state = { failed: null };

  static getDerivedStateFromError(error: unknown): { failed: Failure } {
    return { failed: CHUNK_ERROR.test(String((error as Error)?.message)) ? 'network' : 'bug' };
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: null });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto flex max-w-md flex-col items-start gap-3 rounded-2xl border border-line bg-surface p-5">
        <span className="flex items-center gap-2 font-semibold">
          <WarningIcon size={22} weight="bold" /> Не удалось загрузить страницу
        </span>
        <p className="text-sm text-ink-soft">{HINT[this.state.failed]}</p>
        <button className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>
          Обновить
        </button>
      </div>
    );
  }
}
