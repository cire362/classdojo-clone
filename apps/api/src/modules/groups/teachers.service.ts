import type { GroupTeacher, GroupTeachers } from '@heroes/shared/api';
import { prisma } from '../../platform/db.js';
import { HttpError, notFound } from '../../platform/errors.js';
import { lockGroup } from '../access/index.js';

const MAX_CO_TEACHERS = 10;

/** Преподаватели группы: владелец и соавторы */
export async function groupTeachers(groupId: string, me: string): Promise<GroupTeachers> {
  const group = await prisma.group.findUniqueOrThrow({
    where: { id: groupId },
    include: {
      teacher: { include: { account: { select: { login: true } } } },
      coTeachers: { orderBy: { createdAt: 'asc' }, include: { teacher: { include: { account: { select: { login: true } } } } } },
    },
  });
  const view = (t: { id: string; name: string; account: { login: string } }): GroupTeacher => ({
    id: t.id,
    name: t.name,
    login: t.account.login,
    isMe: t.id === me,
  });
  return {
    owner: view(group.teacher),
    coTeachers: group.coTeachers.map((ct) => view(ct.teacher)),
  };
}

/**
 * Добавить коллегу по логину. Соавтор — только подтверждённый преподаватель школы создателя группы:
 * преподаватель другой школы или с непроверенной заявкой для неё как несуществующий
 */
export async function addCoTeacher(group: { id: string; teacherId: string }, login: string) {
  const { schoolId } = await prisma.teacher.findUniqueOrThrow({ where: { id: group.teacherId }, select: { schoolId: true } });
  const teacher = await prisma.teacher.findFirst({
    where: { account: { login, role: 'TEACHER' }, schoolId, pendingSince: null, disabledAt: null },
  });
  if (!teacher) throw notFound('Преподаватель с таким логином не найден');
  if (teacher.id === group.teacherId) throw new HttpError(400, 'Это создатель группы');
  await prisma.$transaction(async (tx) => {
    await lockGroup(tx, group.id);
    const exists = await tx.groupTeacher.findUnique({ where: { groupId_teacherId: { groupId: group.id, teacherId: teacher.id } } });
    if (exists) throw new HttpError(409, 'Этот преподаватель уже в группе');
    if ((await tx.groupTeacher.count({ where: { groupId: group.id } })) >= MAX_CO_TEACHERS) {
      throw new HttpError(400, `В группе может быть не больше ${MAX_CO_TEACHERS} соавторов`);
    }
    await tx.groupTeacher.create({ data: { groupId: group.id, teacherId: teacher.id } });
  });
}

/** Дисциплины убранного преподавателя переходят создателю группы: иначе работы по ним уходили бы тому, кто их не увидит */
export async function removeCoTeacher(group: { id: string; teacherId: string }, teacherId: string) {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.groupTeacher.deleteMany({ where: { groupId: group.id, teacherId } });
    if (!count) throw notFound('Преподаватель не найден в группе');
    await tx.groupSubject.updateMany({ where: { groupId: group.id, teacherId }, data: { teacherId: group.teacherId } });
  });
}
