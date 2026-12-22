-- CreateIndex
CREATE INDEX "Assignment_createdById_idx" ON "Assignment"("createdById");

-- CreateIndex
CREATE INDEX "AttendanceSession_subjectId_idx" ON "AttendanceSession"("subjectId");

-- CreateIndex
CREATE INDEX "BehaviorReason_schoolReasonId_idx" ON "BehaviorReason"("schoolReasonId");

-- CreateIndex
CREATE INDEX "FeedRead_groupId_idx" ON "FeedRead"("groupId");

-- CreateIndex
CREATE INDEX "Group_departmentId_idx" ON "Group"("departmentId");

-- CreateIndex
CREATE INDEX "GroupSubject_subjectId_idx" ON "GroupSubject"("subjectId");

-- CreateIndex
CREATE INDEX "Message_senderId_idx" ON "Message"("senderId");

-- CreateIndex
CREATE INDEX "PointEvent_awardedById_idx" ON "PointEvent"("awardedById");

-- CreateIndex
CREATE INDEX "PointEvent_reasonId_idx" ON "PointEvent"("reasonId");

-- CreateIndex
CREATE INDEX "PointEvent_subjectId_idx" ON "PointEvent"("subjectId");

-- CreateIndex
CREATE INDEX "PortfolioItem_createdById_idx" ON "PortfolioItem"("createdById");

-- CreateIndex
CREATE INDEX "Post_authorId_idx" ON "Post"("authorId");

-- CreateIndex
CREATE INDEX "PostComment_accountId_idx" ON "PostComment"("accountId");

-- CreateIndex
CREATE INDEX "PostReaction_accountId_idx" ON "PostReaction"("accountId");

-- CreateIndex
CREATE INDEX "RewardRequest_decidedById_idx" ON "RewardRequest"("decidedById");

-- CreateIndex
CREATE INDEX "RewardRequest_rewardId_idx" ON "RewardRequest"("rewardId");

-- CreateIndex
CREATE INDEX "SchoolMessage_senderId_idx" ON "SchoolMessage"("senderId");

-- CreateIndex
CREATE INDEX "SchoolPost_authorId_idx" ON "SchoolPost"("authorId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Stream_subjectId_idx" ON "Stream"("subjectId");

-- CreateIndex
CREATE INDEX "Student_teamId_idx" ON "Student"("teamId");

-- CreateIndex
CREATE INDEX "StudentWork_decidedById_idx" ON "StudentWork"("decidedById");

-- CreateIndex
CREATE INDEX "StudentWork_subjectId_idx" ON "StudentWork"("subjectId");

-- CreateIndex
CREATE INDEX "ThreadRead_parentId_idx" ON "ThreadRead"("parentId");

-- CreateIndex
CREATE INDEX "ThreadRead_studentId_idx" ON "ThreadRead"("studentId");
