-- KVY Ops: schema Supabase. Chạy 1 lần trong Supabase > SQL Editor.
-- Mọi bảng bật RLS: chỉ email trong app_allowlist được đọc/ghi. Job 06:00 và Worker dùng service role (bỏ qua RLS).

create table if not exists app_allowlist (email text primary key);
-- Thêm email được phép (khớp ALLOWED_EMAILS):
-- insert into app_allowlist values ('ban@kvytechnology.com');

create or replace function is_allowed() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from app_allowlist where email = lower(auth.jwt() ->> 'email'))
$$;

create table if not exists plans (
  id text primary key, plan text not null, channel text not null check (channel in ('blog','linkedin','social')),
  title text not null, pillar text, publish_date date, status text not null default 'todo' check (status in ('published','doing','review','todo')),
  published_at date, link text, trello_card text, sheet_ref jsonb, updated_at timestamptz default now());

create table if not exists tasks (
  id text primary key default gen_random_uuid()::text, title text not null, type text not null,
  status text not null default 'todo' check (status in ('todo','running','review','done')),
  est_tokens int, input jsonb, result text, result_tokens int, tag text, via text, trello_card text,
  decision text, note text, created_at timestamptz default now(), started_at timestamptz, done_at timestamptz);

create table if not exists task_runs (
  id text primary key default gen_random_uuid()::text, task_id text references tasks(id) on delete cascade,
  input jsonb, output text, tokens_in int, tokens_out int, model text, input_hash text, ran_at timestamptz default now());
create index if not exists task_runs_hash on task_runs(input_hash);

create table if not exists approvals (
  id text primary key default gen_random_uuid()::text, task_id text references tasks(id) on delete cascade,
  decision text not null check (decision in ('approved','changes','rejected')), note text, before text, after text, at timestamptz default now());

create table if not exists work_log (
  id text primary key default gen_random_uuid()::text, at timestamptz not null default now(),
  source text not null, description text not null, status text, tokens int default 0, ref jsonb);
create index if not exists work_log_at on work_log(at);

create table if not exists metrics_daily (
  source text not null, metric text not null, date date not null, value double precision not null,
  kind text not null check (kind in ('daily','rolling28','state')), primary key (source, metric, date));

create table if not exists gsc_queries (query text primary key, clicks int, impressions int, ctr real, position real, updated_at timestamptz default now());
create table if not exists gsc_pages (page text primary key, clicks int, impressions int, ctr real, position real, updated_at timestamptz default now());
create table if not exists ga4_channels (channel text primary key, sessions int, updated_at timestamptz default now());
create table if not exists ga4_sources (source text primary key, sessions int, engagement real, ai boolean default false, updated_at timestamptz default now());
create table if not exists tracked_keywords (query text primary key, clicks int, impressions int, ctr real, position real, trend jsonb, updated_at timestamptz default now());
create table if not exists audit_issues (id text primary key, issue text, type text, severity text check (severity in ('high','medium','low')), pages int, status text, trello_card text, urls jsonb, updated_at timestamptz default now());
create table if not exists social_posts (id text primary key, platform text, title text, date date, impressions int, engagements int, clicks int, url text);
create table if not exists leads (id text primary key, date date, name text, company text, source text, page text, status text, raw jsonb);
create table if not exists sync_log (id text primary key default gen_random_uuid()::text, source text not null, at timestamptz default now(), ok boolean not null, message text);
create table if not exists prompt_templates (type text primary key, name text, template text not null, skill text, max_tokens int default 1000, temperature real default 0.2);
create table if not exists settings (key text primary key, value jsonb);

-- RLS
do $$ declare t text; begin
  foreach t in array array['plans','tasks','task_runs','approvals','work_log','metrics_daily','gsc_queries','gsc_pages','ga4_channels','ga4_sources',
    'tracked_keywords','audit_issues','social_posts','leads','sync_log','prompt_templates','settings','app_allowlist'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists allowlist_all on %I', t);
    if t <> 'app_allowlist' then
      execute format('create policy allowlist_all on %I for all to authenticated using (is_allowed()) with check (is_allowed())', t);
    end if;
  end loop;
end $$;
