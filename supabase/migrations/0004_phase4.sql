-- Phase 4: advanced tracking, weekly reports, notifications, Apple Health sync, synced grocery lists.

-- One body-measurement entry per day (waist, body fat, photo, note), so a day can be edited in place.
create unique index if not exists body_measurements_user_day on body_measurements (user_id, measured_on);

-- Where a measurement came from, and the source's own id (for de-duplicating Apple Health syncs).
alter table weight_measurements add column source text not null default 'manual' check (source in ('manual', 'apple_health'));
alter table weight_measurements add column external_id text;
create unique index weight_measurements_external on weight_measurements (user_id, external_id) where external_id is not null;
alter table activity_logs add column source text not null default 'manual' check (source in ('manual', 'apple_health'));
alter table body_measurements add column source text not null default 'manual' check (source in ('manual', 'apple_health'));

-- Synced grocery list state: what's bought or already at home, and how many people are eating.
alter table grocery_lists add column checks jsonb not null default '{}';
alter table grocery_lists add column updated_at timestamptz not null default now();
create trigger grocery_lists_updated before update on grocery_lists for each row execute function set_updated_at();

-- Weekly reports: when the report was last refreshed.
alter table weekly_reports add column updated_at timestamptz not null default now();

-- Web Push subscriptions (one per browser/device).
create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_success_at timestamptz
);
create index push_subscriptions_user on push_subscriptions (user_id);

-- Which reminders were sent, so each is sent at most once per local day.
create table notification_log (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  local_date date not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, kind, local_date)
);

-- Personal tokens for Apple Health sync from an iOS Shortcut. Only a SHA-256 hash is stored.
create table health_sync_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null unique,
  label text not null default 'Apple Health',
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index health_sync_tokens_user on health_sync_tokens (user_id);

do $$
declare t text;
begin
  foreach t in array array['push_subscriptions', 'notification_log', 'health_sync_tokens'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t || '_owner', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;
