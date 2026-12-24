import { AccountSettings, TeacherSettings } from '../features/accounts';
import { useAuth } from '../features/auth';

export function SettingsPage() {
  const { user } = useAuth();
  return user?.role === 'TEACHER' ? <TeacherSettings /> : <AccountSettings />;
}
