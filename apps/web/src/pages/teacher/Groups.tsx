import { AttentionList } from '../../features/attention';
import { GroupsList } from '../../features/groups';
import { TodayLessons, fetchTeacherSchedule } from '../../features/schedule';
import { StreamsSection } from '../../features/streams';
import { MaterialsLink } from '../../features/materials';
import { useLoad } from '../../lib/hooks';

export function GroupsPage() {
  // Группы ждут расписание: иначе блок занятий сдвинул бы их под пальцем. Без него главная всё равно открывается
  const { data, loading } = useLoad(() => fetchTeacherSchedule(), []);
  return (
    <div className="space-y-8">
      <GroupsList today={<TodayLessons schedule={data} />} waiting={loading && !data} />
      <AttentionList />
      <StreamsSection />
      <MaterialsLink />
    </div>
  );
}
