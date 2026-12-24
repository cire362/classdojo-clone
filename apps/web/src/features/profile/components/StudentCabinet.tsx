import { Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { GearSixIcon, PaintBrushIcon } from '@phosphor-icons/react';
import { NextDeadlines, fetchDeadlines } from '../../assignments';
import { LevelUpOverlay, PartPreview, fetchStudentProfile } from '../../hero';
import { HomePoints } from '../../home';
import { NextLessons, fetchSchedule } from '../../schedule';
import { StudentSchoolGoal } from '../../schoolpoints';
import { ProfileView } from './ProfileView';
import { ErrorBox } from '../../../ui';
import { ProfileSkeleton } from './ProfileSkeleton';
import { pluralize, useLoad } from '../../../lib/hooks';
import { useNews } from '../../news';
import { useHeroes } from '../../auth';

export function StudentCabinet() {
  // Расписание и сроки грузятся вместе с профилем, чтобы не сдвигать готовую страницу; без них кабинет всё равно открывается
  const { data: loaded, error, reload } = useLoad(
    () => Promise.all([fetchStudentProfile(), fetchDeadlines().catch(() => []), fetchSchedule().catch(() => null)]),
    [],
  );
  const { news, markSeen } = useNews();
  const heroes = useHeroes();
  // Окно остаётся смонтированным после закрытия, чтобы доиграла анимация ухода
  const [levelUpUsed, setLevelUpUsed] = useState(false);
  if (news?.levelUp && !levelUpUsed) setLevelUpUsed(true);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!loaded) return <ProfileSkeleton />;
  const [data, deadlines, schedule] = loaded;

  const newIds = heroes ? news?.newPartIds ?? [] : [];
  return (
    <div className="space-y-6">
      {newIds.length > 0 && !news?.levelUp && (
        <Link
          to="/hero"
          className="card flex flex-wrap items-center gap-4 border-accent/60 bg-accent/15 p-4 transition hover:shadow-[var(--shadow-pop)] sm:flex-nowrap"
        >
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">
              {pluralize(newIds.length, 'Открылась', 'Открылись', 'Открылось')} {newIds.length}{' '}
              {pluralize(newIds.length, 'новая деталь', 'новые детали', 'новых деталей')}
            </span>
            <span className="block text-sm text-ink-soft">Загляни в конструктор и примерь их на своего героя.</span>
          </span>
          <span className="hidden gap-2 md:flex" aria-hidden>
            {newIds.slice(0, 4).map((id) => (
              <PartPreview key={id} partId={id} base={data.hero.parts} level={data.level.level} className="w-16 [&_figcaption]:hidden" />
            ))}
          </span>
          <span className="btn btn-primary w-full sm:w-auto">В конструктор</span>
        </Link>
      )}

      <NextLessons schedule={schedule} />

      <NextDeadlines deadlines={deadlines} />

      <ProfileView
        profile={data}
        isOwn
        actions={
          <>
            {heroes && (
              <Link to="/hero" className="btn btn-primary">
                <PaintBrushIcon size={20} weight="bold" /> Собрать героя
              </Link>
            )}
            {/* На широком экране настройки открываются из шапки */}
            <Link to="/settings" className="btn btn-secondary sm:hidden">
              <GearSixIcon size={20} /> Настройки
            </Link>
          </>
        }
      />

      {heroes && <Link to="/world" className="btn btn-secondary">В Сад маяков</Link>}

      <StudentSchoolGoal />

      <HomePoints path="/student/home" />

      {heroes && levelUpUsed && (
        <Suspense fallback={null}>
          <LevelUpOverlay
            open={!!news?.levelUp}
            level={news?.levelUp?.to ?? 1}
            hero={data.hero.parts}
            newPartIds={newIds}
            onClose={() => void markSeen('level')}
          />
        </Suspense>
      )}
    </div>
  );
}
