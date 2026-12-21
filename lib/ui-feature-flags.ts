/**
 * Central UI feature flags to keep workspace screens clean and focused
 * without deleting any underlying features, routes, or stored data.
 * Flip any flag to `true` to restore that UI element immediately.
 */
export const UI_FLAGS = {
  /** #1 Show per-row Sicmundus sync status pill in Daily Work table rows */
  WORK_LOG_ROW_SYNC_BUTTON: true,
  /** #2 Show Output column in Daily Work table (still visible in View/Edit modal) */
  WORK_LOG_OUTPUT_COLUMN: false,
  /** #3 Show Person/Assignee column in Daily Work table for non-admin users */
  WORK_LOG_PERSON_COLUMN_FOR_NON_ADMIN: false,
  /** #4 Show Personal Notes / Meeting Notes / Password Vault sub-tabs in Daily Work */
  DAILY_WORK_EXTRA_SUB_TABS: false,
  /** #5 Show inline Jira Sync button below "Pushed (BUG-xxx)" badge in Bugs table */
  BUG_TABLE_INLINE_JIRA_SYNC: false,
  /** #6 Show red stale-age badge ("6d", "7d") under row number in Bugs table */
  BUG_TABLE_STALE_AGE_BADGE: false,
  /** #7 Show drag-reorder handle column in Table view */
  TABLE_ROW_DRAG_HANDLE: false,
  /** #8 Show global "+ Create" button in top navigation bar */
  TOPBAR_GLOBAL_CREATE_BUTTON: false,
  /** #9 Show Flexible Test Runs banner & large KPI cards above Test Runs table */
  TEST_RUNS_KPI_HEADER: false,
  /** #10 Show "Try Other Apps" (BugSnap) & Language switcher in sidebar footer */
  SIDEBAR_SISTER_APPS_AND_LANG: false,
  /** #11 Show extra Reports sub-tabs (Quality & Coverage, Delivery & Team) */
  REPORTS_EXTRA_SUB_TABS: false,
  /** #12 Keep persistent SSE /api/notifications/stream open (disabled by default to keep Vercel Free snappy) */
  REALTIME_SSE_NOTIFICATIONS: false,
} as const;
