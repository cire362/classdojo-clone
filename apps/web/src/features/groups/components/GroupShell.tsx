import { Suspense, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useParams } from 'react-router-dom';
import { ChunkErrorBoundary } from '../../../ui/ChunkErrorBoundary';
import {
  ArchiveIcon, ArrowLeftIcon, CalendarBlankIcon, CameraIcon, ChartBarIcon, ClipboardTextIcon, GiftIcon, ListChecksIcon,
  MegaphoneIcon, NotebookIcon, SparkleIcon, UsersThreeIcon,
} from '@phosphor-icons/react';
import { CardGridSkeleton, ErrorBox, Modal, Skeleton } from '../../../ui';
import { useToast } from '../../../ui/Toast';
import { exportUrl, longDate } from '../../../lib/files';
import { pluralize, useLoad } from '../../../lib/hooks';
import type { GroupCtx } from '../hooks/useGroup';
import { DeleteGroupForm } from './DeleteGroupForm';
import { fetchGroup, restoreGroup } from '../api';
import { HeroesProvider, useTerms } from '../../auth';
import { cap } from '@heroes/shared/terms';

const TABS = [
  { to: '', end: true, label: '', icon: SparkleIcon },
  { to: 'attendance', label: 'Отметка', icon: CameraIcon },
  { to: 'students', label: '', icon: UsersThreeIcon },
  { to: 'reasons', label: 'Причины', icon: ListChecksIcon },
  { to: 'stats', label: 'Статистика', icon: ChartBarIcon },
  { to: 'rewards', label: 'Награды', icon: GiftIcon },
  { to: 'feed', label: 'Лента', icon: MegaphoneIcon },
  { to: 'calendar', label: 'Календарь', icon: CalendarBlankIcon },
  { to: 'assignments', label: 'Задания', icon: ClipboardTextIcon },
  { to: 'world', label: 'Мир', icon: SparkleIcon },
  { to: 'works', label: 'Работы', icon: NotebookIcon },
];
/** Разделы, которых нет в группе без героев */
const HERO_TABS = ['rewards', 'world'];

export function GroupShell() {
  const t = useTerms();
  const toast = useToast();
  const { groupId } = useParams();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const location = useLocation();
  const { data, setData, error, loading, reload } = useLoad(() => fetchGroup(groupId!), [groupId]);

  if (error && !data) return <ErrorBox message={error} onRetry={reload} />;

  return (
    <div className="space-y-6">
      <div className="no-print space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/" className="icon-btn -ml-2" aria-label="Все группы">
            <ArrowLeftIcon size={22} />
          </Link>
          {data ? <h1 className="min-w-0 flex-1 text-2xl sm:text-3xl">{data.group.name}</h1> : <Skeleton className="h-9 w-48" />}
        </div>
        {data?.group.isOwner && (
          <>
            <button className="btn btn-danger btn-sm" onClick={() => setDeleteId(data.group.id)}>
              Удалить {t.group.one.acc}
            </button>
            {deleteId === data.group.id && (
              <Modal open title={`Удаление ${t.group.one.gen}`} onClose={() => setDeleteId(null)}>
                <DeleteGroupForm group={data.group} />
              </Modal>
            )}
          </>
        )}
        {data?.group.archivedAt && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface-2 px-4 py-3">
            <ArchiveIcon size={22} className="shrink-0" />
            {/* На узком экране кнопка уходит под текст, а не сжимает его в узкую колонку */}
            <p className="min-w-0 flex-1 basis-56 text-sm">
              <b>Группа в архиве</b> с {new Date(data.group.archivedAt).toLocaleDateString('ru-RU')}. Статистика, профили и
              Excel доступны, а начислять баллы и отмечать посещаемость нельзя.
              {data.group.filesExpireAt && (
                <>
                  {/* Дата по-русски уже кончается на «г.» */}
                  {' '}Фото и файлы группы удалятся <b>{longDate(data.group.filesExpireAt)}</b>{' '}
                  <a className="font-semibold underline" href={exportUrl(`/teacher/groups/${data.group.id}`)} download>
                    Скачать архив
                  </a>
                </>
              )}
            </p>
            {data.group.isOwner && (
              <button
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  try {
                    await restoreGroup(data.group.id);
                    await reload();
                  } catch (err) {
                    toast({ text: (err as Error).message, tone: 'error' });
                  }
                }}
              >
                Вернуть из архива
              </button>
            )}
          </div>
        )}
        <nav
          aria-label="Разделы группы"
          className="-mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"
        >
          {TABS.filter(({ to }) => !HERO_TABS.includes(to) || !data || data.group.heroes).map(({ to, end, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `tab ${isActive ? 'active' : ''}`}>
              <Icon size={18} weight="bold" />
              {to === '' ? cap(t.lesson.one.nom) : to === 'students' ? cap(t.student.many.nom) : label}
              {to === 'rewards' && data && data.pendingRewards > 0 && (
                <span className="chip min-w-6 justify-center bg-accent px-1.5 text-xs text-on-accent">
                  {data.pendingRewards}
                  <span className="sr-only"> {pluralize(data.pendingRewards, 'запрос', 'запроса', 'запросов')}</span>
                </span>
              )}
              {to === 'assignments' && data && data.pendingAnswers > 0 && (
                <span className="chip min-w-6 justify-center bg-accent px-1.5 text-xs text-on-accent">
                  {data.pendingAnswers}
                  <span className="sr-only"> {pluralize(data.pendingAnswers, 'ответ ждёт', 'ответа ждут', 'ответов ждут')} проверки</span>
                </span>
              )}
              {to === 'works' && data && data.pendingWorks > 0 && (
                <span className="chip min-w-6 justify-center bg-accent px-1.5 text-xs text-on-accent">
                  {data.pendingWorks}
                  <span className="sr-only"> {pluralize(data.pendingWorks, 'работа ждёт', 'работы ждут', 'работ ждут')} проверки</span>
                </span>
              )}
            </NavLink>
          ))}
        </nav>
      </div>
      {loading && !data ? (
        <CardGridSkeleton />
      ) : (
        data && (
          <ChunkErrorBoundary resetKey={location.pathname}>
            <Suspense fallback={<CardGridSkeleton />}>
              <HeroesProvider on={data.group.heroes}>
                <Outlet context={{ data, setData, reload } satisfies GroupCtx} />
              </HeroesProvider>
            </Suspense>
          </ChunkErrorBoundary>
        )
      )}
    </div>
  );
}
