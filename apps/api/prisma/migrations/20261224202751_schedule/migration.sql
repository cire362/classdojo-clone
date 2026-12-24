-- CreateEnum
CREATE TYPE "LessonWeek" AS ENUM ('EVERY', 'ODD', 'EVEN');

-- AlterTable
ALTER TABLE "School" ADD COLUMN     "evenWeekFirst" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lessonTimes" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "ScheduleSlot" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "lessonNumber" INTEGER NOT NULL,
    "week" "LessonWeek" NOT NULL DEFAULT 'EVERY',
    "room" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScheduleSlot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScheduleSlot_groupId_subjectId_idx" ON "ScheduleSlot"("groupId", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "ScheduleSlot_groupId_weekday_lessonNumber_week_key" ON "ScheduleSlot"("groupId", "weekday", "lessonNumber", "week");

-- AddForeignKey
ALTER TABLE "ScheduleSlot" ADD CONSTRAINT "ScheduleSlot_groupId_subjectId_fkey" FOREIGN KEY ("groupId", "subjectId") REFERENCES "GroupSubject"("groupId", "subjectId") ON DELETE CASCADE ON UPDATE CASCADE;
