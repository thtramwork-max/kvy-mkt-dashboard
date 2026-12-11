-- KVY Ops: schema Supabase. Chạy 1 lần trong Supabase > SQL Editor.
-- Mọi bảng có tiền tố kvy_ để không đụng bảng sẵn có trong project.
-- Mọi bảng bật RLS: chỉ email trong kvy_allowlist được đọc/ghi. Job 06:00 và Worker dùng service role (bỏ qua RLS).

create table if not exists kvy_allowlist (email text primary key);
-- Thêm email được phép (sau khi chạy hết file, admin thêm người ở Cài đặt → Thành viên):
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

-- Thành viên & quyền admin (chạy lại nhiều lần vẫn an toàn).
-- kvy_allowlist là danh sách duy nhất quyết định ai được vào web và dùng Worker.
-- Admin thêm/xoá người ở Cài đặt → Thành viên; member chỉ xem.
update kvy_allowlist set email = lower(trim(email)) where email <> lower(trim(email));
alter table kvy_allowlist add column if not exists role text not null default 'member';
alter table kvy_allowlist add column if not exists added_by text;
alter table kvy_allowlist add column if not exists added_at timestamptz not null default now();
do $$ begin
  alter table kvy_allowlist add constraint kvy_allowlist_role check (role in ('admin','member'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table kvy_allowlist add constraint kvy_allowlist_email check (email ~ '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$');
exception when duplicate_object then null; end $$;

create or replace function kvy_is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from kvy_allowlist where email = lower(auth.jwt() ->> 'email') and role = 'admin')
$$;

-- Chuẩn hoá email, ghi người thêm, và không cho mất admin cuối cùng.
create or replace function kvy_allowlist_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op <> 'DELETE' then
    new.email := lower(trim(new.email));
    if tg_op = 'INSERT' then
      new.added_by := coalesce(lower(auth.jwt() ->> 'email'), new.added_by);
      new.added_at := now();
    end if;
  end if;
  if tg_op <> 'INSERT' and old.role = 'admin' and (tg_op = 'DELETE' or new.role <> 'admin' or new.email <> old.email)
     and not exists (select 1 from kvy_allowlist where role = 'admin' and email <> old.email) then
    raise exception 'Phải còn ít nhất 1 admin.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists kvy_allowlist_guard on kvy_allowlist;
create trigger kvy_allowlist_guard before insert or update or delete on kvy_allowlist for each row execute function kvy_allowlist_guard();

drop policy if exists allowlist_read on kvy_allowlist;
drop policy if exists allowlist_admin_insert on kvy_allowlist;
drop policy if exists allowlist_admin_update on kvy_allowlist;
drop policy if exists allowlist_admin_delete on kvy_allowlist;
create policy allowlist_read on kvy_allowlist for select to authenticated using (kvy_is_allowed());
create policy allowlist_admin_insert on kvy_allowlist for insert to authenticated with check (kvy_is_admin());
create policy allowlist_admin_update on kvy_allowlist for update to authenticated using (kvy_is_admin()) with check (kvy_is_admin());
create policy allowlist_admin_delete on kvy_allowlist for delete to authenticated using (kvy_is_admin());
-- Gán admin đầu tiên (đổi email cho đúng):
-- update kvy_allowlist set role = 'admin' where email = 'ban@kvytechnology.com';

-- Báo cáo tuần (Weekly SEO + AEO). Mỗi tuần (thứ Hai → Chủ nhật) lưu một lần, không tính lại.
create table if not exists kvy_gsc_weekly (week date not null, kind text not null check (kind in ('query','page')), key text not null,
  clicks int, impressions int, ctr real, position real, primary key (week, kind, key));
create table if not exists kvy_ga4_weekly (week date not null, source text not null, channel text, sessions int, key_events int, primary key (week, source));
do $$ declare t text; begin
  foreach t in array array['kvy_gsc_weekly','kvy_ga4_weekly'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists allowlist_all on %I', t);
    execute format('create policy allowlist_all on %I for all to authenticated using (kvy_is_allowed()) with check (kvy_is_allowed())', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;
