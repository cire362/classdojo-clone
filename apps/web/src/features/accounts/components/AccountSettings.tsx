import { useAuth } from '../../auth';
import { PasswordCard } from './PasswordCard';

/** Настройки студента и родителя: свой логин и смена пароля */
export function AccountSettings() {
  const { user } = useAuth();
  const student = user?.role === 'STUDENT';
  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl">Настройки</h1>
        <p className="mt-2 text-ink-soft">Логин: <span className="break-all font-mono">{user?.login}</span></p>
      </div>
      <PasswordCard
        endpoint={student ? '/student/me/password' : '/parent/me/password'}
        forgot="Если он забыт, новый выдаст преподаватель."
        note={student ? 'QR-карточка для входа тоже перестанет работать, новую выпустит преподаватель.' : undefined}
      />
    </div>
  );
}
