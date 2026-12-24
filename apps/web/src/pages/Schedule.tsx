import { useAuth } from '../features/auth';
import { FamilyWeek, TeacherWeek } from '../features/schedule';

/** Расписание на неделю: у преподавателя по всем группам, у студента своей группы */
export function SchedulePage() {
  const { user } = useAuth();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl sm:text-3xl">Расписание</h1>
      {user?.role === 'TEACHER' ? <TeacherWeek /> : <FamilyWeek />}
    </div>
  );
}
