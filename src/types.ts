export type Row = Record<string, any>
export const TABLES = ['plans', 'tasks', 'task_runs', 'approvals', 'work_log', 'metrics_daily', 'gsc_queries', 'gsc_pages', 'ga4_channels', 'ga4_sources',
  'tracked_keywords', 'audit_issues', 'social_posts', 'leads', 'sync_log', 'prompt_templates', 'settings', 'usage', 'gsc_weekly', 'ga4_weekly'] as const
export type Table = typeof TABLES[number]
export type DB = Record<Table, Row[]>

export type PlanStatus = 'published' | 'doing' | 'review' | 'todo'
export type TaskStatus = 'todo' | 'running' | 'review' | 'done'
export type MetricKind = 'daily' | 'rolling28' | 'state'
