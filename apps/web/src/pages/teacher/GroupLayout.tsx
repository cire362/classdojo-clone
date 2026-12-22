import { useParams } from 'react-router-dom';
import { GroupShell } from '../../features/groups';

/** key: при переходе между группами экран начинается заново, данные и выбор прежней группы не остаются */
export function GroupLayout() {
  return <GroupShell key={useParams().groupId} />;
}
