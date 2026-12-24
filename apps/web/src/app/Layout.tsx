import { Suspense, useLayoutEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { ChunkErrorBoundary } from '../ui/ChunkErrorBoundary';
import { BellIcon, ChatsCircleIcon, EnvelopeSimpleIcon, GearSixIcon, GiftIcon, MegaphoneIcon, SignOutIcon, StarIcon } from '@phosphor-icons/react';
import { useAuth, useHeroes, useTerms } from '../features/auth';
import { useNews } from '../features/news';
import { CountBadge, useNotifications } from '../features/notifications';
import { pluralize } from '../lib/hooks';
import { Skeleton } from '../ui';
import { TabNav } from '../ui/TabNav';
import { useToast } from '../ui/Toast';

export function Logo({ compact = false, hideNameOnMobile = false }: { compact?: boolean; hideNameOnMobile?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="flex size-9 items-center justify-center rounded-full bg-accent text-on-accent">
        <StarIcon size={20} weight="fill" />
      </span>
      {!compact && <span className={`font-display text-[17px] font-semibold tracking-tight ${hideNameOnMobile ? 'hidden sm:inline' : ''}`}>Герои класса</span>}
    </span>
  );
}

/**
 * Новая страница открывается сверху. Сам браузер оставил бы прежнюю прокрутку, и заголовок оказался бы под шапкой.
 * «Назад» возвращает на прежнее место, а по ссылке с якорем место выбирает сама страница
 */
function useScrollToTop() {
  const { pathname, hash } = useLocation();
  const type = useNavigationType();
  useLayoutEffect(() => {
    if (type !== 'POP' && !hash) document.documentElement.scrollTop = 0;
    // Только при смене страницы: якорь и параметры внутри неё прокрутку не трогают
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const location = useLocation();
  useScrollToTop();
  const { news } = useNews();
  const { counts } = useNotifications();
  const terms = useTerms();
  const heroes = useHeroes();
  // Лента и ящик учреждения: у семей всегда, у студентов — только в колледже и вузе, школьник их не видит
  const adultStudent = user?.role === 'STUDENT' && terms.kind !== 'SCHOOL';
  const readsSchool = user?.role === 'TEACHER' || user?.role === 'PARENT' || adultStudent;
  const writesSchool = user?.role === 'PARENT' || adultStudent;
  // У студента на телефоне в шапке уже пять значков: там настройки открываются из профиля
  const hasSettings = user?.role === 'TEACHER' || user?.role === 'PARENT' || user?.role === 'STUDENT';
  const navClass = ({ isActive }: { isActive: boolean }) => `tab ${isActive ? 'active' : ''}`;
  const newCount = news?.newPartIds.length ?? 0;
  const heroLink = (
    <NavLink to="/hero" className={navClass}>
      Конструктор
      {newCount > 0 && (
        <span className="chip min-w-6 justify-center bg-accent px-1.5 text-xs text-on-accent">
          {newCount}
          <span className="sr-only"> {pluralize(newCount, 'новая деталь', 'новые детали', 'новых деталей')}</span>
        </span>
      )}
    </NavLink>
  );
  const shopLink = (
    <NavLink to="/shop" className={navClass}>
      Награды
      <CountBadge count={counts.rewards} label={pluralize(counts.rewards, 'выданная награда', 'выданные награды', 'выданных наград')} />
    </NavLink>
  );
  const worksLink = (
    <NavLink to="/works" className={navClass}>
      Мои работы
      <CountBadge count={counts.works} label={pluralize(counts.works, 'новое решение', 'новых решения', 'новых решений')} />
    </NavLink>
  );
  const assignmentsLink = (
    <NavLink to="/assignments" className={navClass}>
      Задания
      <CountBadge count={counts.assignments} label="новых" />
    </NavLink>
  );
  const calendarLink = (
    <NavLink to="/calendar" className={navClass}>
      Календарь
    </NavLink>
  );
  const scheduleLink = (
    <NavLink to="/schedule" className={navClass}>
      Расписание
    </NavLink>
  );
  const feedLink = (
    <NavLink to="/feed" className={navClass}>
      Лента
      <CountBadge count={counts.feed} label="новых записей" />
    </NavLink>
  );
  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-clip">
      <header className="no-print sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center gap-x-2 gap-y-1 py-1 px-4 sm:px-6">
          <Link to="/" className="min-w-0 shrink-0" aria-label="Герои класса — главная">
            <Logo hideNameOnMobile />
          </Link>
          <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1">
            {user?.role === 'TEACHER' && (
              <NavLink to="/reward-requests" className={({ isActive }) => `icon-btn relative w-auto gap-1 px-2.5 ${isActive ? 'bg-surface-2 text-ink' : ''}`} title="Запросы наград">
                <GiftIcon size={22} aria-hidden />
                <span className="sr-only">Запросы наград</span>
                <CountBadge count={counts.rewards} label={pluralize(counts.rewards, 'ожидающий запрос', 'ожидающих запроса', 'ожидающих запросов')} />
              </NavLink>
            )}
            {user?.role === 'STUDENT' && (
              <NavLink to="/notifications" className={({ isActive }) => `icon-btn relative w-auto gap-1 px-2.5 ${isActive ? 'bg-surface-2 text-ink' : ''}`} title="Уведомления">
                <BellIcon size={22} aria-hidden />
                <span className="sr-only">Уведомления</span>
                <CountBadge count={counts.feed + counts.rewards} label={pluralize(counts.feed + counts.rewards, 'непрочитанное уведомление', 'непрочитанных уведомления', 'непрочитанных уведомлений')} />
              </NavLink>
            )}
            {readsSchool && (
              <NavLink
                to="/school"
                className={({ isActive }) => `icon-btn relative w-auto gap-1 px-2.5 ${isActive ? 'bg-surface-2 text-ink' : ''}`}
                title={`Новости ${terms.org.one.gen}`}
              >
                <MegaphoneIcon size={22} aria-hidden />
                <span className="sr-only">Новости {terms.org.one.gen}</span>
                <CountBadge count={counts.school} label="новых записей" />
              </NavLink>
            )}
            {writesSchool && (
              <NavLink
                to="/school-messages"
                className={({ isActive }) => `icon-btn relative w-auto gap-1 px-2.5 ${isActive ? 'bg-surface-2 text-ink' : ''}`}
                title={`Письмо в ${terms.org.one.acc}`}
              >
                <EnvelopeSimpleIcon size={22} aria-hidden />
                <span className="sr-only">Письмо в {terms.org.one.acc}</span>
                <CountBadge count={counts.schoolInbox} label="новых ответов" />
              </NavLink>
            )}
            {adultStudent && (
              <NavLink
                to="/chat"
                className={({ isActive }) => `icon-btn relative w-auto gap-1 px-2.5 ${isActive ? 'bg-surface-2 text-ink' : ''}`}
                title="Сообщения"
              >
                <ChatsCircleIcon size={22} aria-hidden />
                <span className="sr-only">Сообщения</span>
                <CountBadge count={counts.messages} label="новых сообщений" />
              </NavLink>
            )}
            {user?.role === 'TEACHER' && (
              <NavLink
                to="/messages"
                className={({ isActive }) => `icon-btn relative w-auto gap-1 px-2.5 ${isActive ? 'bg-surface-2 text-ink' : ''}`}
                title="Сообщения"
              >
                <ChatsCircleIcon size={22} aria-hidden />
                <span className="sr-only">Сообщения</span>
                <CountBadge count={counts.messages} label="новых сообщений" />
              </NavLink>
            )}
            {hasSettings ? (
              <NavLink
                to="/settings"
                className={({ isActive }) =>
                  `min-h-11 items-center gap-2 rounded-full px-3 text-sm font-medium transition hover:bg-surface-2 hover:text-ink ${
                    user.role === 'STUDENT' ? 'hidden sm:inline-flex' : 'inline-flex'
                  } ${isActive ? 'bg-surface-2 text-ink' : 'text-ink-soft'}`
                }
                title="Настройки"
              >
                <span className={`hidden max-w-[22ch] truncate ${user.role === 'STUDENT' ? 'md:block' : 'sm:block'}`}>{user.name}</span>
                <GearSixIcon size={22} aria-hidden />
                <span className="sr-only">Настройки</span>
              </NavLink>
            ) : (
              <span className="hidden max-w-[22ch] truncate text-sm font-medium text-ink-soft sm:block">{user?.name}</span>
            )}
            <button
              className="icon-btn"
              aria-label="Выйти"
              title="Выйти"
              onClick={async () => {
                try {
                  await logout();
                  navigate('/login');
                } catch (err) {
                  toast({ text: `Выйти не получилось. ${(err as Error).message}`, tone: 'error' });
                }
              }}
            >
              <SignOutIcon size={22} />
            </button>
          </div>
        </div>
        {user?.role === 'STUDENT' && (
          <TabNav label="Разделы" active={location.pathname} className="relative mx-auto w-full min-w-0 max-w-7xl px-4 pb-2 sm:px-6">
            <NavLink to="/" end className={navClass}>
              {heroes ? 'Мой герой' : 'Профиль'}
            </NavLink>
            {heroes && heroLink}
            {heroes && shopLink}
            {feedLink}
            {worksLink}
            {assignmentsLink}
            {scheduleLink}
            {calendarLink}
          </TabNav>
        )}
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <ChunkErrorBoundary resetKey={location.pathname}>
        <Suspense
          fallback={
            <div className="space-y-4" role="status" aria-label="Загрузка">
              <Skeleton className="h-10 w-64" />
              <Skeleton className="h-48" />
            </div>
          }
        >
          <Outlet />
        </Suspense>
        </ChunkErrorBoundary>
      </main>
    </div>
  );
}
