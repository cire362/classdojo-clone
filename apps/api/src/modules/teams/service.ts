import type { Team } from '@heroes/shared/api';
import { prisma } from '../../platform/db.js';
import { HttpError, notFound } from '../../platform/errors.js';
import { lockGroup } from '../access/index.js';
import { terms } from '../../platform/terms.js';
import { cap } from '@heroes/shared/terms';

/** Цвета команд — из палитры героев, чтобы команды отличались и в тёмной теме */
export const TEAM_COLORS = ['#e63946', '#2f6fde', '#2a9d55', '#f77f00', '#7b4fd6', '#14a3a3'] as const;
export const MAX_TEAMS = 6;

export function groupTeams(groupId: string): Promise<Team[]> {
  return prisma.team.findMany({
    where: { groupId },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, name: true, color: true },
  });
}

export async function createTeam(groupId: string, name: string, color?: string) {
  return prisma.$transaction(async (tx) => {
    await lockGroup(tx, groupId);
    const teams = await tx.team.findMany({ where: { groupId }, select: { color: true, sortOrder: true } });
    if (teams.length >= MAX_TEAMS) throw new HttpError(400, `Команд может быть не больше ${MAX_TEAMS}`);
    // Свободный цвет, а не по счёту: после удаления команды новая не повторит цвет соседней
    const used = new Set(teams.map((t) => t.color));
    const free = TEAM_COLORS.find((c) => !used.has(c)) ?? TEAM_COLORS[teams.length % TEAM_COLORS.length];
    const sortOrder = Math.max(-1, ...teams.map((t) => t.sortOrder)) + 1;
    return tx.team.create({ data: { groupId, name, color: color ?? free, sortOrder }, select: { id: true, name: true, color: true } });
  });
}

export async function updateTeam(groupId: string, teamId: string, data: { name?: string; color?: string }) {
  const { count } = await prisma.team.updateMany({ where: { id: teamId, groupId }, data });
  if (!count) throw notFound('Команда не найдена');
}

/** Удаление команды: её участники остаются без команды */
export async function deleteTeam(groupId: string, teamId: string) {
  const { count } = await prisma.team.deleteMany({ where: { id: teamId, groupId } });
  if (!count) throw notFound('Команда не найдена');
}

/** Состав команд: { ученик → команда или null }. Ученики и команды — только этой группы */
export async function assignTeams(groupId: string, assignments: Record<string, string | null>) {
  const [students, teams] = await Promise.all([
    prisma.student.findMany({ where: { groupId, id: { in: Object.keys(assignments) } }, select: { id: true } }),
    groupTeams(groupId),
  ]);
  if (students.length !== Object.keys(assignments).length) throw notFound(`${cap(terms().student.one.nom)} не найден`);
  const teamIds = new Set(teams.map((t) => t.id));
  if (Object.values(assignments).some((t) => t !== null && !teamIds.has(t))) throw notFound('Команда не найдена');
  const byTeam = new Map<string | null, string[]>();
  for (const [studentId, teamId] of Object.entries(assignments)) byTeam.set(teamId, [...(byTeam.get(teamId) ?? []), studentId]);
  await prisma.$transaction(
    [...byTeam].map(([teamId, ids]) => prisma.student.updateMany({ where: { groupId, id: { in: ids } }, data: { teamId } })),
  );
}
