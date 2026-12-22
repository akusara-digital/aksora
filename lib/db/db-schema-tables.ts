export const databaseUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";

// Core QA Tables Definition
export const tables = [
  {
    name: "Project",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "publicToken" TEXT NOT NULL DEFAULT '',
      "name" TEXT NOT NULL,
      "key" TEXT NOT NULL DEFAULT '',
      "description" TEXT NOT NULL DEFAULT '',
      "status" TEXT NOT NULL DEFAULT 'active',
      "accessMode" TEXT NOT NULL DEFAULT 'workspace',
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "Sprint",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "projectId" INTEGER,
      "publicToken" TEXT NOT NULL DEFAULT '',
      "name" TEXT NOT NULL,
      "startDate" TEXT,
      "endDate" TEXT,
      "status" TEXT NOT NULL DEFAULT 'active',
      "goal" TEXT DEFAULT '',
      "sortOrder" INTEGER NOT NULL DEFAULT 0,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "Task",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "projectId" INTEGER,
      "publicToken" TEXT NOT NULL DEFAULT '',
      "sprintId" FK_INT_SPRINT,
      "title" TEXT NOT NULL,
      "project" TEXT NOT NULL,
      "relatedFeature" TEXT NOT NULL,
      "category" TEXT NOT NULL,
      "status" TEXT NOT NULL,
      "priority" TEXT NOT NULL,
      "startDate" TEXT,
      "endDate" TEXT,
      "description" TEXT NOT NULL,
      "acceptanceCriteria" TEXT NOT NULL DEFAULT '',
      "notes" TEXT NOT NULL DEFAULT '',
      "evidence" TEXT NOT NULL DEFAULT '',
      "prUrl" TEXT DEFAULT '',
      "branchName" TEXT DEFAULT '',
      "commitSha" TEXT DEFAULT '',
      "relatedItems" TEXT DEFAULT '',
      "assignee" TEXT DEFAULT '',
      "attachments" TEXT DEFAULT '',
      "durationMinutes" INTEGER DEFAULT 0,
      "sicmundusTaskId" TEXT DEFAULT '',
      "sortOrder" INTEGER NOT NULL DEFAULT 0,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "Bug",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "projectId" INTEGER,
      "publicToken" TEXT NOT NULL DEFAULT '',
      "sprintId" FK_INT_SPRINT,
      "project" TEXT NOT NULL,
      "module" TEXT NOT NULL,
      "bugType" TEXT NOT NULL,
      "title" TEXT NOT NULL,
      "preconditions" TEXT NOT NULL,
      "stepsToReproduce" TEXT NOT NULL,
      "expectedResult" TEXT NOT NULL,
      "actualResult" TEXT DEFAULT '',
      "severity" TEXT NOT NULL,
      "priority" TEXT NOT NULL,
      "status" TEXT NOT NULL,
      "evidence" TEXT NOT NULL DEFAULT '',
      "relatedItems" TEXT DEFAULT '',
      "suggestedDev" TEXT DEFAULT '',
      "attachments" TEXT DEFAULT '',
      "triageTier" TEXT DEFAULT '',
      "triageConfidence" INTEGER,
      "externalTicket" TEXT DEFAULT '',
      "sortOrder" INTEGER NOT NULL DEFAULT 0,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "TestCase",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "publicToken" TEXT NOT NULL DEFAULT '',
      "testSuiteId" TEXT NOT NULL DEFAULT '',
      "tcId" TEXT NOT NULL,
      "typeCase" TEXT NOT NULL,
      "preCondition" TEXT NOT NULL,
      "quarantined" INTEGER NOT NULL DEFAULT 0,
      "quarantinedAt" DATE_TYPE,
      "quarantineReason" TEXT DEFAULT '',
      "consecutivePasses" INTEGER NOT NULL DEFAULT 0,
      "caseName" TEXT NOT NULL,
      "assignee" TEXT DEFAULT '',
      "testStep" TEXT NOT NULL,
      "expectedResult" TEXT NOT NULL,
      "actualResult" TEXT DEFAULT '',
      "status" TEXT NOT NULL DEFAULT 'Pending',
      "automationResult" TEXT,
      "evidence" TEXT DEFAULT '',
      "priority" TEXT DEFAULT 'Medium',
      "lastRunAt" TEXT,
      "relatedItems" TEXT DEFAULT '',
      "category" TEXT DEFAULT '',
      "subModule" TEXT DEFAULT '',
      "deviceType" TEXT DEFAULT 'Desktop Web',
      "rationale" TEXT DEFAULT '',
      "maturity" TEXT DEFAULT 'draft',
      "automationScript" TEXT DEFAULT '',
      "customFields" TEXT DEFAULT '',
      "reviewStatus" TEXT NOT NULL DEFAULT 'Approved',
      "reviewedBy" TEXT DEFAULT '',
      "reviewedAt" DATE_TYPE,
      "sortOrder" INTEGER NOT NULL DEFAULT 0,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "TestPlan",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "projectId" INTEGER,
      "publicToken" TEXT NOT NULL DEFAULT '',
      "title" TEXT NOT NULL,
      "project" TEXT NOT NULL,
      "sprint" TEXT NOT NULL,
      "scope" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'draft',
      "startDate" TEXT,
      "endDate" TEXT,
      "assignee" TEXT,
      "notes" TEXT,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "TestSession",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "projectId" INTEGER,
      "publicToken" TEXT NOT NULL DEFAULT '',
      "date" TEXT NOT NULL,
      "project" TEXT NOT NULL,
      "sprint" TEXT NOT NULL,
      "tester" TEXT NOT NULL,
      "scope" TEXT NOT NULL,
      "totalCases" TEXT,
      "passed" TEXT,
      "failed" TEXT,
      "blocked" TEXT,
      "result" TEXT NOT NULL,
      "notes" TEXT,
      "evidence" TEXT,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "TestSuite",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "projectId" INTEGER,
      "publicToken" TEXT NOT NULL DEFAULT '',
      "testPlanId" TEXT NOT NULL DEFAULT '',
      "title" TEXT NOT NULL,
      "assignee" TEXT,
      "status" TEXT NOT NULL DEFAULT 'draft',
      "notes" TEXT,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "ActivityLog",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "entityType" TEXT NOT NULL,
      "entityId" TEXT NOT NULL,
      "action" TEXT NOT NULL,
      "summary" TEXT NOT NULL,
      "actor" TEXT NOT NULL DEFAULT '',
      "publicToken" TEXT NOT NULL DEFAULT '',
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "SearchToken",
    schema: `
      "id" SERIAL_OR_PK,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "entityType" TEXT NOT NULL,
      "entityId" TEXT NOT NULL,
      "entityIdInt" INTEGER NOT NULL DEFAULT 0,
      "token" TEXT NOT NULL,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "MeetingNote",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "publicToken" TEXT NOT NULL DEFAULT '',
      "date" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "project" TEXT NOT NULL,
      "title" TEXT NOT NULL,
      "attendees" TEXT NOT NULL DEFAULT '',
      "content" TEXT NOT NULL DEFAULT '',
      "summary" TEXT NOT NULL DEFAULT '',
      "actionItems" TEXT NOT NULL DEFAULT '',
      "relatedItems" TEXT DEFAULT '',
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "Assignee",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "userId" INTEGER UNIQUE,
      "name" TEXT NOT NULL,
      "role" TEXT,
      "email" TEXT,
      "skills" TEXT DEFAULT '',
      "status" TEXT NOT NULL DEFAULT 'active',
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "User",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "activeWorkspaceId" INTEGER,
      "name" TEXT,
      "email" TEXT UNIQUE,
      "password" TEXT NOT NULL,
      "role" TEXT NOT NULL DEFAULT 'qa',
      "avatar" TEXT DEFAULT '',
      "locale" TEXT NOT NULL DEFAULT 'en',
      "mfaEnabled" INTEGER NOT NULL DEFAULT 0,
      "mfaSecret" TEXT,
      "emailVerified" INTEGER NOT NULL DEFAULT 1,
      "otpCode" TEXT,
      "otpExpiresAt" DATE_TYPE,
      "otpAttempts" INTEGER NOT NULL DEFAULT 0,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "ApiKey",
    schema: `
      "id" SERIAL_OR_PK,
      "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
      "workspaceId" INTEGER,
      "name" TEXT NOT NULL,
      "keyHash" TEXT NOT NULL,
      "keyPrefix" TEXT NOT NULL,
      "allowedModules" TEXT NOT NULL DEFAULT '*',
      "scope" TEXT NOT NULL DEFAULT 'write',
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "lastUsedAt" DATE_TYPE,
      "revokedAt" DATE_TYPE,
      "expiresAt" DATE_TYPE
    `
  },
  {
    name: "Webhook",
    schema: `
      "id" SERIAL_OR_PK,
      "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
      "workspaceId" INTEGER,
      "company" TEXT NOT NULL,
      "url" TEXT NOT NULL,
      "secret" TEXT NOT NULL,
      "events" TEXT NOT NULL DEFAULT '*',
      "active" INTEGER NOT NULL DEFAULT 1,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "lastTriggeredAt" DATE_TYPE,
      "lastStatus" INTEGER,
      "failureCount" INTEGER NOT NULL DEFAULT 0
    `
  },
  {
    name: "Note",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "workspaceId" INTEGER,
      "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
      "title" TEXT NOT NULL DEFAULT '',
      "content" TEXT NOT NULL DEFAULT '',
      "color" TEXT NOT NULL DEFAULT 'default',
      "pinned" INTEGER NOT NULL DEFAULT 0,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "VaultEntry",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "workspaceId" INTEGER,
      "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
      "title" TEXT NOT NULL DEFAULT '',
      "username" TEXT NOT NULL DEFAULT '',
      "url" TEXT NOT NULL DEFAULT '',
      "category" TEXT NOT NULL DEFAULT 'general',
      "passwordEncrypted" TEXT NOT NULL,
      "notes" TEXT NOT NULL DEFAULT '',
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "AutomationRule",
    schema: `
      "id" SERIAL_OR_PK,
      "workspaceId" INTEGER,
      "company" TEXT NOT NULL DEFAULT '',
      "name" TEXT NOT NULL,
      "module" TEXT NOT NULL DEFAULT 'tasks',
      "triggerField" TEXT NOT NULL,
      "triggerValue" TEXT NOT NULL,
      "actionType" TEXT NOT NULL,
      "actionValue" TEXT NOT NULL,
      "active" INTEGER NOT NULL DEFAULT 1,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "RateLimitAttempt",
    schema: `
      "key" TEXT PRIMARY KEY,
      "attempts" INTEGER NOT NULL DEFAULT 0,
      "firstAttempt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "lockedUntil" DATE_TYPE
    `
  },
  {
    name: "WebhookEventLog",
    schema: `
      "id" SERIAL_OR_PK,
      "source" TEXT NOT NULL,
      "eventId" TEXT NOT NULL,
      "processedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE ("source", "eventId")
    `
  },
  {
    name: "Invite",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "token" TEXT NOT NULL UNIQUE,
      "company" TEXT NOT NULL,
      "workspaceId" INTEGER,
      "projectId" INTEGER,
      "role" TEXT NOT NULL DEFAULT 'qa',
      "status" TEXT NOT NULL DEFAULT 'pending',
      "createdBy" TEXT NOT NULL DEFAULT '',
      "expiresAt" DATE_TYPE NOT NULL,
      "acceptedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "ProjectMember",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "projectId" INTEGER NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE,
      "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
      "workspaceId" INTEGER,
      "role" TEXT NOT NULL DEFAULT 'qa',
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE ("projectId", "userId")
    `
  },
  {
    name: "Workspace",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
      "name" TEXT NOT NULL UNIQUE,
      "slug" TEXT NOT NULL UNIQUE,
      "createdByUserId" INTEGER,
      "accentColor" TEXT NOT NULL DEFAULT '#2563eb',
      "templateKey" TEXT NOT NULL DEFAULT 'custom',
      "iconPath" TEXT NOT NULL DEFAULT '',
      "timezone" TEXT NOT NULL DEFAULT 'Asia/Jakarta',
      "sprintFormat" TEXT NOT NULL DEFAULT 'Sprint {N}',
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "WorkspaceMembership",
    schema: `
      "id" SERIAL_OR_PK,
      "workspaceId" INTEGER NOT NULL REFERENCES "Workspace"("id") ON DELETE CASCADE,
      "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
      "role" TEXT NOT NULL DEFAULT 'qa',
      "status" TEXT NOT NULL DEFAULT 'active',
      "customRoleId" INTEGER,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "ExtensionDeviceConnection",
    schema: `
      "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
      "deviceId" TEXT NOT NULL,
      "secretHash" TEXT NOT NULL,
      "deviceName" TEXT DEFAULT '',
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "lastUsedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY ("userId", "deviceId")
    `
  },
  {
    name: "ExtensionPairingCode",
    schema: `
      "codeHash" TEXT PRIMARY KEY,
      "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
      "expiresAt" DATE_TYPE NOT NULL,
      "usedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "Deployment",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "publicToken" TEXT NOT NULL DEFAULT '',
      "date" TEXT NOT NULL,
      "version" TEXT NOT NULL,
      "project" TEXT NOT NULL,
      "environment" TEXT NOT NULL DEFAULT 'staging',
      "developer" TEXT NOT NULL,
      "changelog" TEXT NOT NULL DEFAULT '',
      "status" TEXT NOT NULL DEFAULT 'success',
      "notes" TEXT DEFAULT '',
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "ExecutionRun",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "testSuiteId" INTEGER NOT NULL,
      "testPlanId" TEXT NOT NULL DEFAULT '',
      "runNumber" INTEGER NOT NULL DEFAULT 1,
      "runType" TEXT NOT NULL DEFAULT 'manual',
      "viewports" TEXT DEFAULT '',
      "status" TEXT NOT NULL DEFAULT 'in-progress',
      "tester" TEXT NOT NULL DEFAULT '',
      "totalCases" INTEGER NOT NULL DEFAULT 0,
      "passed" INTEGER NOT NULL DEFAULT 0,
      "failed" INTEGER NOT NULL DEFAULT 0,
      "blocked" INTEGER NOT NULL DEFAULT 0,
      "notes" TEXT DEFAULT '',
      "attempt" INTEGER NOT NULL DEFAULT 1,
      "environmentId" INTEGER,
      "scheduleId" INTEGER,
      "runnerStatus" TEXT DEFAULT '',
      "runnerOptions" TEXT DEFAULT '',
      "publicToken" TEXT DEFAULT '',
      "startedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "completedAt" DATE_TYPE,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "CaseVerdict",
    schema: `
      "id" SERIAL_OR_PK,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "executionRunId" INTEGER NOT NULL,
      "testCaseId" INTEGER NOT NULL,
      "verdict" TEXT NOT NULL DEFAULT 'Pending',
      "actualResult" TEXT DEFAULT '',
      "evidence" TEXT DEFAULT '',
      "duration" INTEGER NOT NULL DEFAULT 0,
      "matrix" TEXT DEFAULT '',
      "aiAnalysis" TEXT DEFAULT '',
      "attempt" INTEGER NOT NULL DEFAULT 1,
      "steps" TEXT DEFAULT '',
      "runnerError" TEXT DEFAULT '',
      "executedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    // One row per (run, case, attempt); CaseVerdict keeps the latest.
    name: "CaseVerdictAttempt",
    schema: `
      "id" SERIAL_OR_PK,
      "workspaceId" INTEGER,
      "executionRunId" INTEGER NOT NULL,
      "testCaseId" INTEGER NOT NULL,
      "attempt" INTEGER NOT NULL DEFAULT 1,
      "verdict" TEXT NOT NULL DEFAULT 'Pending',
      "actualResult" TEXT DEFAULT '',
      "evidence" TEXT DEFAULT '',
      "steps" TEXT DEFAULT '',
      "duration" INTEGER NOT NULL DEFAULT 0,
      "source" TEXT NOT NULL DEFAULT 'manual',
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "RunSignoff",
    schema: `
      "id" SERIAL_OR_PK,
      "workspaceId" INTEGER,
      "executionRunId" INTEGER NOT NULL,
      "name" TEXT NOT NULL,
      "email" TEXT DEFAULT '',
      "decision" TEXT NOT NULL DEFAULT 'pending',
      "comment" TEXT DEFAULT '',
      "decidedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "AiUsageLog",
    schema: `
      "id" SERIAL_OR_PK,
      "workspaceId" INTEGER,
      "userId" INTEGER,
      "feature" TEXT NOT NULL DEFAULT '',
      "provider" TEXT NOT NULL DEFAULT '',
      "model" TEXT NOT NULL DEFAULT '',
      "promptTokens" INTEGER NOT NULL DEFAULT 0,
      "completionTokens" INTEGER NOT NULL DEFAULT 0,
      "durationMs" INTEGER NOT NULL DEFAULT 0,
      "success" INTEGER NOT NULL DEFAULT 1,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "TestEnvironment",
    schema: `
      "id" SERIAL_OR_PK,
      "workspaceId" INTEGER,
      "project" TEXT NOT NULL DEFAULT '',
      "name" TEXT NOT NULL,
      "baseUrl" TEXT NOT NULL DEFAULT '',
      "variables" TEXT DEFAULT '',
      "enabled" INTEGER NOT NULL DEFAULT 1,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "RunSchedule",
    schema: `
      "id" SERIAL_OR_PK,
      "workspaceId" INTEGER,
      "name" TEXT NOT NULL,
      "testSuiteId" INTEGER NOT NULL,
      "environmentId" INTEGER,
      "preset" TEXT NOT NULL DEFAULT 'nightly',
      "hour" INTEGER NOT NULL DEFAULT 0,
      "weekdaysOnly" INTEGER NOT NULL DEFAULT 0,
      "active" INTEGER NOT NULL DEFAULT 1,
      "lastRunAt" DATE_TYPE,
      "createdBy" INTEGER,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "IssueTracker",
    schema: `
      "id" SERIAL_OR_PK,
      "workspaceId" INTEGER,
      "kind" TEXT NOT NULL,
      "name" TEXT NOT NULL DEFAULT '',
      "config" TEXT NOT NULL DEFAULT '',
      "secretEncrypted" TEXT DEFAULT '',
      "enabled" INTEGER NOT NULL DEFAULT 1,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "CustomRole",
    schema: `
      "id" SERIAL_OR_PK,
      "workspaceId" INTEGER,
      "name" TEXT NOT NULL,
      "capabilities" TEXT NOT NULL DEFAULT '',
      "enabled" INTEGER NOT NULL DEFAULT 1,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "CaseTemplate",
    schema: `
      "id" SERIAL_OR_PK,
      "workspaceId" INTEGER,
      "name" TEXT NOT NULL,
      "description" TEXT DEFAULT '',
      "fields" TEXT NOT NULL DEFAULT '',
      "isDefault" INTEGER NOT NULL DEFAULT 0,
      "enabled" INTEGER NOT NULL DEFAULT 1,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "CaseFieldDef",
    schema: `
      "id" SERIAL_OR_PK,
      "workspaceId" INTEGER,
      "key" TEXT NOT NULL,
      "label" TEXT NOT NULL,
      "kind" TEXT NOT NULL DEFAULT 'text',
      "options" TEXT DEFAULT '',
      "required" INTEGER NOT NULL DEFAULT 0,
      "sortOrder" INTEGER NOT NULL DEFAULT 0,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "Recording",
    schema: `
      "id" SERIAL_OR_PK,
      "workspaceId" INTEGER,
      "userId" INTEGER,
      "title" TEXT NOT NULL DEFAULT '',
      "startUrl" TEXT DEFAULT '',
      "events" TEXT NOT NULL DEFAULT '',
      "status" TEXT NOT NULL DEFAULT 'draft',
      "testCaseId" INTEGER,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "DashboardComment",
    schema: `
      "id" SERIAL_OR_PK,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "entityType" TEXT NOT NULL,
      "entityId" INTEGER NOT NULL,
      "authorId" INTEGER NOT NULL,
      "authorName" TEXT NOT NULL DEFAULT '',
      "content" TEXT NOT NULL,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "PresenceHeartbeat",
    schema: `
      "id" SERIAL_OR_PK,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "userId" INTEGER NOT NULL,
      "userName" TEXT NOT NULL DEFAULT '',
      "lastSeen" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "DashboardFilter",
    schema: `
      "id" SERIAL_OR_PK,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "userId" INTEGER NOT NULL,
      "userName" TEXT NOT NULL DEFAULT '',
      "name" TEXT NOT NULL,
      "project" TEXT NOT NULL DEFAULT '',
      "activityScope" TEXT NOT NULL DEFAULT 'team',
      "density" TEXT NOT NULL DEFAULT 'comfortable',
      "shared" INTEGER NOT NULL DEFAULT 0,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "WorkLog",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "projectId" INTEGER,
      "publicToken" TEXT NOT NULL DEFAULT '',
      "date" TEXT NOT NULL,
      "startTime" TEXT NOT NULL DEFAULT '',
      "endTime" TEXT NOT NULL DEFAULT '',
      "durationMinutes" INTEGER DEFAULT 0,
      "category" TEXT NOT NULL,
      "project" TEXT NOT NULL,
      "description" TEXT NOT NULL,
      "output" TEXT DEFAULT '',
      "notes" TEXT DEFAULT '',
      "assignee" TEXT DEFAULT '',
      "sicmundusTaskId" TEXT DEFAULT '',
      "sicmundusSubtaskId" TEXT DEFAULT '',
      "sicmundusEntryId" TEXT DEFAULT '',
      "sortOrder" INTEGER NOT NULL DEFAULT 0,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "Company",
    schema: `
      "id" SERIAL_OR_PK,
      "name" TEXT NOT NULL UNIQUE,
      "plan" TEXT NOT NULL DEFAULT 'free',
      "planExpiry" TEXT,
      "maxUsers" INTEGER NOT NULL DEFAULT 10,
      "status" TEXT NOT NULL DEFAULT 'active',
      "logoUrl" TEXT DEFAULT '',
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "AdminAuditLog",
    schema: `
      "id" SERIAL_OR_PK,
      "actor" TEXT NOT NULL,
      "action" TEXT NOT NULL,
      "target" TEXT NOT NULL DEFAULT '',
      "detail" TEXT NOT NULL DEFAULT '',
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "Announcement",
    schema: `
      "id" SERIAL_OR_PK,
      "title" TEXT NOT NULL,
      "message" TEXT NOT NULL,
      "type" TEXT NOT NULL DEFAULT 'info',
      "targetCompany" TEXT NOT NULL DEFAULT '',
      "active" INTEGER NOT NULL DEFAULT 1,
      "createdBy" TEXT NOT NULL DEFAULT '',
      "expiresAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "SupportTicket",
    schema: `
      "id" SERIAL_OR_PK,
      "company" TEXT NOT NULL,
      "subject" TEXT NOT NULL,
      "message" TEXT NOT NULL,
      "category" TEXT NOT NULL DEFAULT 'general',
      "status" TEXT NOT NULL DEFAULT 'open',
      "priority" TEXT NOT NULL DEFAULT 'normal',
      "createdBy" TEXT NOT NULL DEFAULT '',
      "adminReply" TEXT NOT NULL DEFAULT '',
      "repliedAt" DATE_TYPE,
      "closedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "CollaborationPresence",
    schema: `
      "id" SERIAL_OR_PK,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "userId" INTEGER NOT NULL,
      "userName" TEXT NOT NULL DEFAULT '',
      "module" TEXT NOT NULL,
      "itemId" TEXT NOT NULL,
      "action" TEXT NOT NULL DEFAULT 'viewing',
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "AdminNotification",
    schema: `
      "id" SERIAL_OR_PK,
      "type" TEXT NOT NULL,
      "title" TEXT NOT NULL,
      "message" TEXT NOT NULL DEFAULT '',
      "companyId" INTEGER,
      "companyName" TEXT NOT NULL DEFAULT '',
      "meta" TEXT NOT NULL DEFAULT '',
      "read" INTEGER NOT NULL DEFAULT 0,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "ModuleView",
    schema: `
      "id" SERIAL_OR_PK,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "userId" INTEGER NOT NULL,
      "userName" TEXT NOT NULL DEFAULT '',
      "publicToken" TEXT NOT NULL DEFAULT '',
      "module" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "filters" TEXT NOT NULL DEFAULT '[]',
      "search" TEXT NOT NULL DEFAULT '',
      "viewMode" TEXT NOT NULL DEFAULT 'table',
      "shared" INTEGER NOT NULL DEFAULT 0,
      "isDefault" INTEGER NOT NULL DEFAULT 0,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "AbTestEvent",
    schema: `
      "id" SERIAL_OR_PK,
      "variant" TEXT NOT NULL,
      "eventType" TEXT NOT NULL,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "EmailEvent",
    schema: `
      "id" SERIAL_OR_PK,
      "email" TEXT NOT NULL,
      "type" TEXT NOT NULL,
      "subject" TEXT NOT NULL DEFAULT '',
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "NotificationPreference",
    schema: `
      "id" SERIAL_OR_PK,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "userId" INTEGER NOT NULL,
      "assignedToMe" INTEGER NOT NULL DEFAULT 1,
      "statusChanges" INTEGER NOT NULL DEFAULT 1,
      "mentions" INTEGER NOT NULL DEFAULT 1,
      "overdueBugs" INTEGER NOT NULL DEFAULT 1,
      "sprintDeadlines" INTEGER NOT NULL DEFAULT 1,
      "dailyDigest" INTEGER NOT NULL DEFAULT 1,
      "telegramBotToken" TEXT,
      "telegramChatId" TEXT,
      "telegramEnabled" INTEGER NOT NULL DEFAULT 0,
      "discordWebhook" TEXT,
      "discordEnabled" INTEGER NOT NULL DEFAULT 0,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "PasswordResetToken",
    schema: `
      "id" SERIAL_OR_PK,
      "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
      "token" TEXT NOT NULL UNIQUE,
      "expiresAt" DATE_TYPE NOT NULL,
      "usedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "ExploratorySession",
    schema: `
      "id" SERIAL_OR_PK,
      "uuid" TEXT,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "publicToken" TEXT NOT NULL DEFAULT '',
      "title" TEXT NOT NULL,
      "charter" TEXT NOT NULL DEFAULT '',
      "project" TEXT NOT NULL DEFAULT '',
      "environment" TEXT NOT NULL DEFAULT 'staging',
      "tester" TEXT NOT NULL DEFAULT '',
      "targetDurationMinutes" INTEGER NOT NULL DEFAULT 45,
      "actualDurationMinutes" INTEGER NOT NULL DEFAULT 0,
      "status" TEXT NOT NULL DEFAULT 'in_progress',
      "notes" TEXT DEFAULT '',
      "bugsFound" INTEGER NOT NULL DEFAULT 0,
      "startedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "completedAt" DATE_TYPE,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "EnvironmentCanary",
    schema: `
      "id" SERIAL_OR_PK,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "name" TEXT NOT NULL,
      "project" TEXT NOT NULL DEFAULT '',
      "environment" TEXT NOT NULL DEFAULT 'staging',
      "url" TEXT NOT NULL,
      "method" TEXT NOT NULL DEFAULT 'GET',
      "expectedStatus" INTEGER NOT NULL DEFAULT 200,
      "headers" TEXT DEFAULT '',
      "lastStatus" INTEGER,
      "lastLatencyMs" INTEGER,
      "lastCheckedAt" DATE_TYPE,
      "isHealthy" INTEGER NOT NULL DEFAULT 1,
      "lastError" TEXT DEFAULT '',
      "active" INTEGER NOT NULL DEFAULT 1,
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "ItemComment",
    schema: `
      "id" SERIAL_OR_PK,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "entityType" TEXT NOT NULL,
      "entityId" TEXT NOT NULL,
      "parentId" INTEGER,
      "authorId" INTEGER NOT NULL,
      "authorName" TEXT NOT NULL,
      "authorEmail" TEXT DEFAULT '',
      "body" TEXT NOT NULL,
      "mentions" TEXT DEFAULT '[]',
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "QaChatThread",
    schema: `
      "id" SERIAL_OR_PK,
      "company" TEXT NOT NULL DEFAULT '',
      "workspaceId" INTEGER,
      "userId" INTEGER NOT NULL,
      "title" TEXT NOT NULL DEFAULT 'New QA Chat',
      "deletedAt" DATE_TYPE,
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  },
  {
    name: "QaChatMessage",
    schema: `
      "id" SERIAL_OR_PK,
      "threadId" INTEGER NOT NULL REFERENCES "QaChatThread"("id") ON DELETE CASCADE,
      "role" TEXT NOT NULL,
      "content" TEXT NOT NULL,
      "images" TEXT DEFAULT '[]',
      "model" TEXT DEFAULT '',
      "createdAt" DATE_TYPE NOT NULL DEFAULT CURRENT_TIMESTAMP
    `
  }
];
