-- CreateEnum
CREATE TYPE "AttendanceNote" AS ENUM ('LATE', 'SICK', 'EXCUSED');

-- AlterTable
ALTER TABLE "Attendance" ADD COLUMN     "note" "AttendanceNote";

-- Опоздать может только пришедший, причина бывает только у пропуска
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_note_fits"
    CHECK ("note" IS NULL OR "present" = ("note" = 'LATE'));
