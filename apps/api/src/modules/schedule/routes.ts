import { LESSON_WEEKS, LESSONS_PER_DAY } from '@heroes/shared/schedule';
import { Hono } from 'hono';
import { z } from 'zod';
import { requireRole, requireSchoolRole, type AppEnv } from '../../platform/auth.js';
import { parse } from '../../platform/errors.js';
import { parentChild, teacherGroup } from '../access/index.js';
import {
  clearSchedule, groupSchedule, removeSlot, saveBells, saveSlot, schoolBells, studentSchedule, teacherSchedule,
} from './service.js';

const SlotBody = z.object({
  weekday: z.number().int().min(1).max(7),
  lesson: z.number().int().min(1).max(LESSONS_PER_DAY),
  week: z.enum(LESSON_WEEKS).default('EVERY'),
  subjectId: z.string().min(1).max(64),
  room: z.string().trim().max(40, 'Кабинет — до 40 символов').default(''),
});
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Время в формате ЧЧ:ММ');
const BellsBody = z.object({
  // Время одной длины, поэтому строки сравниваются как часы
  times: z.array(z.object({ start: time, end: time })).max(LESSONS_PER_DAY)
    .refine(
      (list) => list.every((t, i) => t.start < t.end && (i === 0 || list[i - 1].end <= t.start)),
      'Звонки идут по порядку: конец позже начала, следующее начало не раньше прошлого конца',
    ),
  evenFirst: z.boolean(),
});
const MANAGERS = requireSchoolRole('DIRECTOR', 'DEPUTY');

/** Расписание группы видят все её преподаватели, составляет создатель — как и список дисциплин. Роль — routes/teacher.ts */
export const teacherScheduleRoutes = new Hono<AppEnv>()
  .get('/schedule', async (c) => c.json(await teacherSchedule(c.get('user').teacherId!)))
  .get('/groups/:id/schedule', async (c) => {
    const group = await teacherGroup(c.get('user'), c.req.param('id'));
    return c.json(await groupSchedule(group.id));
  })
  .post('/groups/:id/schedule', async (c) => {
    const group = await teacherGroup(c.get('user'), c.req.param('id'), { owner: true, writable: true });
    return c.json(await saveSlot(group.id, parse(SlotBody, await c.req.json().catch(() => null))), 201);
  })
  .put('/groups/:id/schedule/:slotId', async (c) => {
    const group = await teacherGroup(c.get('user'), c.req.param('id'), { owner: true, writable: true });
    return c.json(await saveSlot(group.id, parse(SlotBody, await c.req.json().catch(() => null)), c.req.param('slotId')));
  })
  .delete('/groups/:id/schedule', async (c) => {
    const group = await teacherGroup(c.get('user'), c.req.param('id'), { owner: true, writable: true });
    return c.json(await clearSchedule(group.id));
  })
  .delete('/groups/:id/schedule/:slotId', async (c) => {
    const group = await teacherGroup(c.get('user'), c.req.param('id'), { owner: true, writable: true });
    return c.json(await removeSlot(group.id, c.req.param('slotId')));
  });

/** Расписание своей группы. Роль — routes/student.ts */
export const studentScheduleRoutes = new Hono<AppEnv>().get('/schedule', async (c) =>
  c.json(await studentSchedule(c.get('user').studentId!)),
);

/** Расписание группы ребёнка, чужой ребёнок — 404. Роль — routes/parent.ts */
export const parentScheduleRoutes = new Hono<AppEnv>().get('/children/:id/schedule', async (c) =>
  c.json(await studentSchedule(await parentChild(c.get('user').parentId!, c.req.param('id')))),
);

/** Звонки учреждения: видит вся администрация, меняют директор и заместитель */
export const adminScheduleRoutes = new Hono<AppEnv>()
  .use(requireRole('ADMIN'))
  .get('/bells', async (c) => c.json(await schoolBells(c.get('user').schoolId!)))
  .put('/bells', MANAGERS, async (c) => {
    return c.json(await saveBells(c.get('user').schoolId!, parse(BellsBody, await c.req.json().catch(() => null))));
  });
