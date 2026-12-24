-- AlterTable
ALTER TABLE "Assignment" ADD COLUMN     "subjectId" TEXT;

-- CreateIndex
CREATE INDEX "Assignment_groupId_dueOn_idx" ON "Assignment"("groupId", "dueOn");

-- CreateIndex
CREATE INDEX "Assignment_subjectId_idx" ON "Assignment"("subjectId");

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;
