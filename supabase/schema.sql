-- KVY Ops: schema Supabase. Chạy 1 lần trong Supabase > SQL Editor.
-- Mọi bảng có tiền tố kvy_ để không đụng bảng sẵn có trong project.
-- Mọi bảng bật RLS: chỉ email trong kvy_allowlist được đọc/ghi. Job 06:00 và Worker dùng service role (bỏ qua RLS).

create table if not exists kvy_allowlist (email text primary key);
-- Thêm email được phép (khớp ALLOWED_EMAILS):
-- insert into kvy_allowlist values ('ban@kvytechnology.com');

create or replace function kvy_is_allowed() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from kvy_allowlist where email = lower(auth.jwt() ->> 'email'))
$$;

create table if not exists kvy_plans (
  id text primary key, plan text not null, channel text not null check (channel in ('blog','linkedin','social')),
  title text not null, pillar text, publish_date date, status text not null default 'todo' check (status in ('published','doing','review','todo')),
  published_at date, link text, trello_card text, sheet_ref jsonb, updated_at timestamptz default now());

create table if not exists kvy_tasks (
  id text primary key default gen_random_uuid()::text, title text not null, type text not null,
  status text not null default 'todo' check (status in ('todo','running','review','done')),
  est_tokens int, input jsonb, result text, result_tokens int, tag text, via text, trello_card text,
  decision text, note text, created_at timestamptz default now(), started_at timestamptz, done_at timestamptz);

create table if not exists kvy_task_runs (
  id text primary key default gen_random_uuid()::text, task_id text references kvy_tasks(id) on delete cascade,
  input jsonb, output text, tokens_in int, tokens_out int, model text, input_hash text, ran_at timestamptz default now());
create index if not exists task_runs_hash on kvy_task_runs(input_hash);

create table if not exists kvy_approvals (
  id text primary key default gen_random_uuid()::text, task_id text references kvy_tasks(id) on delete cascade,
  decision text not null check (decision in ('approved','changes','rejected')), note text, before text, after text, at timestamptz default now());

create table if not exists kvy_work_log (
  id text primary key default gen_random_uuid()::text, at timestamptz not null default now(),
  source text not null, description text not null, status text, tokens int default 0, ref jsonb);
create index if not exists work_log_at on kvy_work_log(at);

create table if not exists kvy_metrics_daily (
  source text not null, metric text not null, date date not null, value double precision not null,
  kind text not null check (kind in ('daily','rolling28','state')), primary key (source, metric, date));

create table if not exists kvy_gsc_queries (query text primary key, clicks int, impressions int, ctr real, position real, updated_at timestamptz default now());
create table if not exists kvy_gsc_pages (page text primary key, clicks int, impressions int, ctr real, position real, updated_at timestamptz default now());
create table if not exists kvy_ga4_channels (channel text primary key, sessions int, updated_at timestamptz default now());
create table if not exists kvy_ga4_sources (source text primary key, sessions int, engagement real, ai boolean default false, updated_at timestamptz default now());
create table if not exists kvy_tracked_keywords (query text primary key, clicks int, impressions int, ctr real, position real, trend jsonb, updated_at timestamptz default now());
create table if not exists kvy_audit_issues (id text primary key, issue text, type text, severity text check (severity in ('high','medium','low')), pages int, status text, trello_card text, urls jsonb, updated_at timestamptz default now());
create table if not exists kvy_social_posts (id text primary key, platform text, title text, date date, impressions int, engagements int, clicks int, url text);
create table if not exists kvy_leads (id text primary key, date date, name text, company text, source text, page text, status text, raw jsonb);
create table if not exists kvy_sync_log (id text primary key default gen_random_uuid()::text, source text not null, at timestamptz default now(), ok boolean not null, message text);
create table if not exists kvy_prompt_templates (type text primary key, name text, template text not null, skill text, max_tokens int default 1000, temperature real default 0.2);
create table if not exists kvy_settings (key text primary key, value jsonb);
-- Đếm lượt gọi API mỗi ngày để không chạm giới hạn (docs/LIMITS.md)
create table if not exists kvy_usage (service text not null, day date not null, units int not null default 0, primary key (service, day));

-- RLS
do $$ declare t text; begin
  foreach t in array array['kvy_plans','kvy_tasks','kvy_task_runs','kvy_approvals','kvy_work_log','kvy_metrics_daily','kvy_gsc_queries','kvy_gsc_pages','kvy_ga4_channels','kvy_ga4_sources',
    'kvy_tracked_keywords','kvy_audit_issues','kvy_social_posts','kvy_leads','kvy_sync_log','kvy_prompt_templates','kvy_settings','kvy_usage','kvy_allowlist'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists allowlist_all on %I', t);
    if t <> 'kvy_allowlist' then
      execute format('create policy allowlist_all on %I for all to authenticated using (kvy_is_allowed()) with check (kvy_is_allowed())', t);
    end if;
  end loop;
end $$;

-- PostgREST access for the authenticated role (row access is governed by RLS).
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
