import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LESSONS_PER_DAY } from '@heroes/shared/schedule';
import { useGroup } from '../../groups';
import type { AttendanceDay, Detection } from '../../../lib/api';
import { dateKey, useLoad } from '../../../lib/hooks';
import { CancelledError, withRetry, type RetryStatus } from '../../../lib/network';
import { useToast } from '../../../ui/Toast';
import { deleteAttendance, detectPeople, fetchAttendanceDay, saveAttendance, setSubtractTeacher } from '../api';
import { prepareImage } from '../../../lib/photo';
import { useTerms } from '../../auth';
import { currentSubject, rememberSubject } from '../../../lib/subject';
import { nthLesson } from '@heroes/shared/terms';
import { useMarks } from './useMarks';

/** Сервису подсчёта хватает 1600 точек, а загрузка с телефона идёт быстрее */
const PHOTO_SIDE = 1600;

type Phase = 'start' | 'detecting' | 'review' | 'saved';

/** Отметка урока: фото, подсчёт, сверка списка и сохранение */
export function useAttendance() {
  const t = useTerms();
  const { data, setData, reload } = useGroup();
  const toast = useToast();
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>('start');
  const [preview, setPreview] = useState<string | null>(null);
  const [detection, setDetection] = useState<Detection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const marks = useMarks();
  // Прежняя отметка остаётся при своей дисциплине: её мог поставить другой преподаватель
  const [subject, setSubject] = useState<{ marked: boolean; recorded: { id: string; name: string } | null; id: string | null }>(
    { marked: false, recorded: null, id: null },
  );
  const [subtract, setSubtract] = useState(data.group.subtractTeacher);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<number>(0);
  const [date, setDateState] = useState(dateKey());
  // null — занятие по расписанию или последнее отмеченное (решает сервер); с главной приходит готовый номер
  const [params] = useSearchParams();
  const [lesson, setLesson] = useState<number | null>(() => {
    const asked = Number(params.get('lesson'));
    return Number.isInteger(asked) && asked >= 1 && asked <= LESSONS_PER_DAY ? asked : null;
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Подготовленное фото держим в памяти вкладки только для повторной отправки
  const photoRef = useRef<Blob | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [upload, setUpload] = useState<{ progress: number; status: RetryStatus | null }>({ progress: 0, status: null });
  const [saveStatus, setSaveStatus] = useState<RetryStatus | null>(null);
  // На телефоне статус отправки и ошибка ниже края экрана — прокручиваем к ним
  const statusRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (phase === 'detecting' || error) statusRef.current?.scrollIntoView({ behavior: 'instant', block: 'nearest' });
  }, [phase, error]);
  const existing = useLoad(() => fetchAttendanceDay(data.group.id, date, lesson), [data.group.id, date, lesson]);
  const loadError = existing.data?.date === date ? null : existing.error;
  const isToday = date === dateKey();
  const day = existing.data?.date === date ? existing.data : null;
  // Фото считается несколько секунд: к его концу нужны отметки, загруженные за это время, а не те, что были при нажатии
  const latest = useRef({ day, date, lesson });
  latest.current = { day, date, lesson };
  const lessons = day?.lessons ?? [];
  const currentLesson = lesson ?? day?.lesson ?? 1;
  // Занятия дня: по расписанию и уже отмеченные
  const planned = day?.scheduled ?? [];
  const numbers = [...new Set([...planned, ...lessons].map((l) => l.lesson))].sort((a, b) => a - b);
  const nextLesson = Math.max(0, ...numbers) + 1;
  // Номер урока показываем, только когда в этот день уроков больше одного
  const multi = numbers.length > 1 || currentLesson > 1;
  const lessonLabel = multi ? `, ${nthLesson(t, currentLesson)}` : '';

  function setDate(d: string) {
    setDateState(d);
    setLesson(null);
  }

  async function removeLesson() {
    try {
      await deleteAttendance(data.group.id, date, currentLesson);
      setConfirmDelete(false);
      setLesson(null);
      await Promise.all([reload(), existing.reload()]);
      toast({ text: `Отметка ${t.lesson.one.gen} удалена`, tone: 'neutral' });
    } catch (e) {
      toast({ text: (e as Error).message, tone: 'error' });
    }
  }

  // Фото живёт только в памяти вкладки: при уходе со страницы освобождаем его
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  /** Отметка выбранного урока. Если она ещё не загрузилась, дожидаемся: сверка «все пришли» стёрла бы прежнюю */
  async function markedDay() {
    const { day: shown, lesson: chosen } = latest.current;
    if (shown && shown.lesson === (chosen ?? shown.lesson)) return shown;
    const loaded = await fetchAttendanceDay(data.group.id, date, chosen);
    existing.setData(loaded);
    return loaded;
  }

  /** Дисциплина новой отметки: сегодня с учётом выбора на экране занятия, за другой день — строго по расписанию */
  function newSubject({ scheduled, lesson: chosen }: AttendanceDay) {
    const slot = scheduled.find((l) => l.lesson === chosen) ?? null;
    return slot && !isToday ? slot.subject.id : currentSubject(data.group.id, data.subjects, slot);
  }

  async function startReview(det: Detection | null) {
    let opened: AttendanceDay;
    try {
      opened = await markedDay();
    } catch (e) {
      setError((e as Error).message);
      setPhase('start');
      return;
    }
    // Пока ждали, преподаватель выбрал другой урок
    if (latest.current.date !== date || latest.current.lesson !== lesson) return;
    const prev = opened.session;
    setError(null);
    setDetection(det);
    // Если за этот день уже отмечали, подставляем прежнюю отметку, иначе все присутствуют
    marks.restore(data.students.map((s) => s.id), prev);
    const recorded = prev?.subject ?? null;
    setSubject({ marked: !!prev, recorded, id: prev ? recorded?.id ?? null : newSubject(opened) });
    setPhase('review');
  }

  function dropPhoto() {
    photoRef.current = null;
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
  }

  /** Отправка фото с повторами: при обрыве связи пробуем ещё дважды, без сети ждём её появления */
  async function sendPhoto() {
    const blob = photoRef.current;
    if (!blob) return;
    setError(null);
    setPhase('detecting');
    setUpload({ progress: 0, status: null });
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const det = await withRetry(
        () => {
          const form = new FormData();
          form.append('photo', blob, 'photo.jpg');
          setUpload((u) => ({ ...u, progress: 0 }));
          return detectPeople(data.group.id, form, {
            signal: controller.signal,
            timeoutMs: 45_000,
            onProgress: (progress) => setUpload((u) => ({ ...u, progress })),
          });
        },
        { signal: controller.signal, onStatus: (status) => setUpload((u) => ({ ...u, status })) },
      );
      await startReview(det);
    } catch (e) {
      if (!(e instanceof CancelledError)) setError((e as Error).message);
      setPhase('start');
    } finally {
      abortRef.current = null;
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setPhase('detecting');
    try {
      const blob = await prepareImage(file, PHOTO_SIDE);
      dropPhoto();
      photoRef.current = blob;
      setPreview(URL.createObjectURL(blob));
    } catch (e) {
      setError((e as Error).message);
      setPhase('start');
      return;
    } finally {
      if (cameraInput.current) cameraInput.current.value = '';
      if (galleryInput.current) galleryInput.current.value = '';
    }
    await sendPhoto();
  }

  async function changeSubtract(v: boolean) {
    setSubtract(v);
    try {
      await setSubtractTeacher(data.group.id, v);
      setData({ ...data, group: { ...data.group, subtractTeacher: v } });
    } catch (e) {
      toast({ text: (e as Error).message, tone: 'error' });
    }
  }

  async function save() {
    setSaving(true);
    setSaveStatus(null);
    try {
      // Сохранение идемпотентно (отметка дня перезаписывается), поэтому его безопасно повторять
      await withRetry(
        () =>
          saveAttendance(data.group.id, {
            date,
            lesson: currentLesson,
            ...marks.body(),
            peopleOnPhoto: detection?.count ?? null,
            subtractedTeacher: detection ? subtract : false,
            // Без изменений дисциплина не уходит: сервер оставит записанную
            ...(subject.id === (subject.recorded?.id ?? null) ? {} : { subjectId: subject.id }),
          }),
        { onStatus: setSaveStatus },
      );
      setSaved(marks.present.length);
      dropPhoto();
      setDetection(null);
      setPhase('saved');
      setLesson(currentLesson);
      await Promise.all([reload(), existing.reload()]);
    } catch (e) {
      toast({ text: `${(e as Error).message}. Отметка не потерялась, нажмите «Сохранить» ещё раз`, tone: 'error' });
    } finally {
      setSaving(false);
      setSaveStatus(null);
    }
  }

  /** Дисциплина новой сегодняшней отметки становится дисциплиной занятия, исправление старой — нет */
  function chooseSubject(id: string | null) {
    setSubject({ ...subject, id });
    if (!isToday || subject.marked) return;
    rememberSubject(data.group.id, id, planned.some((l) => l.lesson === currentLesson) ? currentLesson : null);
  }

  function cancelReview() {
    if (preview) URL.revokeObjectURL(preview);
    dropPhoto();
    setDetection(null);
    setPhase('start');
  }

  return {
    data, phase, setPhase, preview, detection, error, loadError, reloadDay: existing.reload,
    marks, subject, chooseSubject, subtract, saving, saved, date, setDate, setLesson,
    confirmDelete, setConfirmDelete, photoRef, abortRef, upload, saveStatus, statusRef, cameraInput, galleryInput, isToday, day, lessons,
    planned, numbers,
    currentLesson, nextLesson, multi, lessonLabel, removeLesson, startReview, sendPhoto, onFile, changeSubtract, save, cancelReview,
  };
}

export type AttendanceFlow = ReturnType<typeof useAttendance>;
