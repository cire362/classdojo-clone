/**
 * Какие страницы (модули кода) нужны для адреса. Одна таблица для приложения (pages.ts)
 * и для раннего скрипта (early.ts), который заказывает код страницы ещё до запуска приложения.
 * Модуль без зависимостей: он встраивается в HTML.
 */
export const PAGE_MODULES = {
  admin: 'pages/admin/Admin.tsx',
  network: 'pages/network/Network.tsx',
  login: 'pages/Login.tsx',
  codeLogin: 'pages/CodeLogin.tsx',
  invite: 'pages/Invite.tsx',
  schoolJoin: 'pages/SchoolJoin.tsx',
  schoolNews: 'pages/SchoolNews.tsx',
  schoolMessages: 'pages/SchoolMessages.tsx',
  settings: 'pages/Settings.tsx',
  schedule: 'pages/Schedule.tsx',
  studentChat: 'pages/student/Chat.tsx',
  groups: 'pages/teacher/Groups.tsx',
  groupLayout: 'pages/teacher/GroupLayout.tsx',
  stream: 'pages/teacher/Stream.tsx',
  materials: 'pages/teacher/Materials.tsx',
  material: 'pages/teacher/Material.tsx',
  lesson: 'pages/teacher/Lesson.tsx',
  students: 'pages/teacher/Students.tsx',
  print: 'pages/teacher/Print.tsx',
  reasons: 'pages/teacher/Reasons.tsx',
  attendance: 'pages/teacher/Attendance.tsx',
  stats: 'pages/teacher/Stats.tsx',
  groupFeed: 'pages/teacher/Feed.tsx',
  groupCalendar: 'pages/teacher/Calendar.tsx',
  groupSchedule: 'pages/teacher/Schedule.tsx',
  groupWorks: 'pages/teacher/Works.tsx',
  groupAssignments: 'pages/teacher/Assignments.tsx',
  rewards: 'pages/teacher/Rewards.tsx',
  rewardRequests: 'pages/teacher/RewardRequests.tsx',
  messages: 'pages/teacher/Messages.tsx',
  studentView: 'pages/teacher/StudentView.tsx',
  cabinet: 'pages/student/Cabinet.tsx',
  myHero: 'pages/student/MyHero.tsx',
  studentWorld: 'pages/student/World.tsx',
  teacherWorld: 'pages/teacher/World.tsx',
  parentHome: 'pages/parent/ParentHome.tsx',
  studentFeed: 'pages/student/StudentFeed.tsx',
  studentCalendar: 'pages/student/Calendar.tsx',
  shop: 'pages/student/Shop.tsx',
  notifications: 'pages/student/Notifications.tsx',
  studentWorks: 'pages/student/Works.tsx',
  studentAssignments: 'pages/student/Assignments.tsx',
} as const;

export type PageKey = keyof typeof PAGE_MODULES;

const ROUTE_PAGES: [RegExp, PageKey[]][] = [
  [/^\/login$/, ['login']],
  [/^\/(q|join)$/, ['codeLogin']],
  [/^\/invite$/, ['invite']],
  [/^\/school-join$/, ['schoolJoin']],
  [/^\/school$/, ['schoolNews']],
  [/^\/school-messages$/, ['schoolMessages']],
  [/^\/chat$/, ['studentChat']],
  [/^\/$/, ['groups', 'cabinet', 'parentHome', 'admin', 'network']],
  [/^\/hero$/, ['myHero']],
  [/^\/world$/, ['studentWorld']],
  [/^\/g\/[^/]+\/world$/, ['groupLayout', 'teacherWorld']],
  [/^\/settings$/, ['settings']],
  [/^\/schedule$/, ['schedule']],
  [/^\/s\//, ['studentView']],
  [/^\/streams\/[^/]+$/, ['stream']],
  [/^\/materials$/, ['materials']],
  [/^\/materials\/[^/]+$/, ['material']],
  [/^\/g\/[^/]+\/print$/, ['print']],
  [/^\/g\/[^/]+\/attendance$/, ['groupLayout', 'attendance']],
  [/^\/g\/[^/]+\/students$/, ['groupLayout', 'students']],
  [/^\/g\/[^/]+\/reasons$/, ['groupLayout', 'reasons']],
  [/^\/g\/[^/]+\/stats$/, ['groupLayout', 'stats']],
  [/^\/g\/[^/]+\/feed$/, ['groupLayout', 'groupFeed']],
  [/^\/g\/[^/]+\/calendar$/, ['groupLayout', 'groupCalendar']],
  [/^\/g\/[^/]+\/schedule$/, ['groupLayout', 'groupSchedule']],
  [/^\/g\/[^/]+\/rewards$/, ['groupLayout', 'rewards']],
  [/^\/g\/[^/]+\/works$/, ['groupLayout', 'groupWorks']],
  [/^\/g\/[^/]+\/assignments(\/[^/]+)?$/, ['groupLayout', 'groupAssignments']],
  [/^\/shop$/, ['shop']],
  [/^\/notifications$/, ['notifications']],
  [/^\/reward-requests$/, ['rewardRequests']],
  [/^\/messages(\/|$)/, ['messages']],
  [/^\/feed$/, ['studentFeed']],
  [/^\/calendar$/, ['studentCalendar']],
  [/^\/works$/, ['studentWorks']],
  [/^\/assignments$/, ['studentAssignments']],
  [/^\/g\/[^/]+\/?$/, ['groupLayout', 'lesson']],
];

/** Главная у каждой роли своя; если роль известна (запомнена после входа), грузим только её страницу */
const HOME_BY_ROLE: Record<string, PageKey> = {
  ADMIN: 'admin', TEACHER: 'groups', STUDENT: 'cabinet', PARENT: 'parentHome', NETWORK: 'network',
};

export function pagesFor(pathname: string, role?: string | null): PageKey[] {
  if (pathname === '/' && role && HOME_BY_ROLE[role]) return [HOME_BY_ROLE[role]];
  return ROUTE_PAGES.find(([re]) => re.test(pathname))?.[1] ?? [];
}
