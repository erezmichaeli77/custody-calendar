-- ═══════════════════════════════════════════════════════════════════════════
--  Custody Calendar v2 — secure single-editor backend
--  Run ONCE in Supabase → SQL Editor (project fukmlrjfrmkegzblpnco).
--  Safe to re-run: every statement is idempotent.
--
--  What it does
--   • Locks the database: everyone (kids' phones, the anon key) can READ the
--     calendar, nobody can WRITE except signed-in editors listed in cc_editors.
--     (The old schema had "allow all" policies, so anyone holding the public
--     anon key could rewrite the calendar.)
--   • Adds shared events (cc_events) — visible to everyone.
--   • Adds a tamper-proof audit log (cc_audit_log) — written only by the
--     server-side functions, readable only by editors. Imports the old
--     commit_log history.
--   • Removes the Twilio/SMS phone numbers from the public settings table.
--   • All writes go through SECURITY DEFINER functions that check the editor
--     and write the log in the same transaction.
--
--  ▶ BEFORE RUNNING: replace CHANGE_ME@example.com below with the e-mail you
--    will sign in with, then create that user in
--    Authentication → Users → Add user → "Create new user" (tick Auto-confirm).
-- ═══════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ─── Editors ────────────────────────────────────────────────────────────────
create table if not exists public.cc_editors (
  email        text primary key,
  display_name text not null default 'עורך',
  created_at   timestamptz not null default now()
);
alter table public.cc_editors enable row level security;   -- no policies → invisible to clients

insert into public.cc_editors (email, display_name)
values ('CHANGE_ME@example.com', 'ארז')
on conflict (email) do update set display_name = excluded.display_name;

create or replace function public.cc_is_editor()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.cc_editors
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

create or replace function public.cc_actor()
returns text
language sql stable security definer
set search_path = public
as $$
  select coalesce(
    (select display_name from public.cc_editors
      where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))),
    auth.jwt() ->> 'email',
    'unknown');
$$;

create or replace function public.cc_whoami()
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'email',     auth.jwt() ->> 'email',
    'is_editor', public.cc_is_editor(),
    'actor',     public.cc_actor());
$$;

-- ─── Shared events ──────────────────────────────────────────────────────────
create table if not exists public.cc_events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 120),
  notes       text check (notes is null or char_length(notes) <= 2000),
  location    text check (location is null or char_length(location) <= 200),
  category    text not null default 'other'
              check (category in ('school','activity','medical','trip','birthday','family','other')),
  start_date  date not null,
  end_date    date not null,
  start_time  time,
  end_time    time,
  created_by  text,
  updated_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint cc_events_range check (end_date >= start_date)
);
create index if not exists cc_events_start_idx on public.cc_events (start_date);
create index if not exists cc_events_end_idx   on public.cc_events (end_date);

-- ─── Audit log ──────────────────────────────────────────────────────────────
create table if not exists public.cc_audit_log (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  actor       text not null,
  action      text not null,   -- custody.update | event.create | event.update | event.delete | settings.update
  summary     text,
  note        text,
  changes     jsonb not null default '[]'::jsonb,
  legacy_id   bigint unique    -- id in the old commit_log (imported history)
);
create index if not exists cc_audit_log_created_idx on public.cc_audit_log (created_at desc);

-- Import the old commit_log history once (legacy_id keeps it idempotent)
insert into public.cc_audit_log (created_at, actor, action, note, changes, legacy_id)
select cl.created_at,
       cl.committed_by,
       'custody.update',
       nullif(cl.changes -> 0 ->> 'note', ''),
       coalesce((select jsonb_agg(jsonb_build_object('date', c ->> 'date', 'from', c ->> 'from', 'to', c ->> 'to'))
                   from jsonb_array_elements(cl.changes) c), '[]'::jsonb),
       cl.id
from public.commit_log cl
on conflict (legacy_id) do nothing;

-- ─── updated_at trigger for events ──────────────────────────────────────────
create or replace function public.cc_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists cc_events_touch on public.cc_events;
create trigger cc_events_touch before update on public.cc_events
  for each row execute function public.cc_touch_updated_at();

-- ─── Row Level Security: read for all, write for nobody (RPC only) ─────────
alter table public.overrides    enable row level security;
alter table public.settings     enable row level security;
alter table public.commit_log   enable row level security;
alter table public.cc_events    enable row level security;
alter table public.cc_audit_log enable row level security;

drop policy if exists "allow all" on public.overrides;
drop policy if exists "allow all" on public.settings;
drop policy if exists "allow all" on public.commit_log;

drop policy if exists cc_read on public.overrides;
create policy cc_read on public.overrides for select using (true);

drop policy if exists cc_read on public.settings;
create policy cc_read on public.settings for select using (true);

drop policy if exists cc_read on public.cc_events;
create policy cc_read on public.cc_events for select using (true);

drop policy if exists cc_read_editor on public.commit_log;
create policy cc_read_editor on public.commit_log for select using (public.cc_is_editor());

drop policy if exists cc_read_editor on public.cc_audit_log;
create policy cc_read_editor on public.cc_audit_log for select using (public.cc_is_editor());

-- Strip the Twilio/SMS phone numbers (they were publicly readable)
delete from public.settings where key in ('phone_araz', 'phone_hila');

-- ─── Write API (SECURITY DEFINER, editor-checked, logged) ───────────────────

-- Custody changes in one batch.
--   p_changes: [{ "date":"2026-12-24", "owner":"araz"|"hila"|null, "from":"hila", "to":"araz" }]
--   owner = null restores the regular schedule for that date.
create or replace function public.cc_apply_custody(p_changes jsonb, p_note text default null)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  c        jsonb;
  v_date   date;
  v_owner  text;
  v_actor  text;
  v_note   text := nullif(trim(coalesce(p_note, '')), '');
  v_log    jsonb := '[]'::jsonb;
begin
  if not public.cc_is_editor() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) = 0 then
    raise exception 'no_changes';
  end if;
  if jsonb_array_length(p_changes) > 400 then
    raise exception 'too_many_changes';
  end if;
  if v_note is not null and char_length(v_note) > 300 then
    raise exception 'note_too_long';
  end if;

  v_actor := public.cc_actor();

  for c in select value from jsonb_array_elements(p_changes) loop
    v_date  := (c ->> 'date')::date;
    v_owner := nullif(c ->> 'owner', '');
    if v_owner is not null and v_owner not in ('araz', 'hila') then
      raise exception 'bad_owner: %', v_owner;
    end if;

    if v_owner is null then
      delete from public.overrides where date = v_date;
    else
      insert into public.overrides (date, owner, changed_by, note)
      values (v_date, v_owner, v_actor, v_note)
      on conflict (date) do update
        set owner = excluded.owner, changed_by = excluded.changed_by, note = excluded.note;
    end if;

    v_log := v_log || jsonb_build_object(
      'date',     v_date,
      'from',     c ->> 'from',
      'to',       coalesce(v_owner, c ->> 'to'),
      'restored', v_owner is null);
  end loop;

  insert into public.cc_audit_log (actor, action, note, changes)
  values (v_actor, 'custody.update', v_note, v_log);

  return jsonb_build_object('ok', true, 'count', jsonb_array_length(v_log));
end $$;

-- Create or update a shared event. Pass "id" to update.
create or replace function public.cc_save_event(p_event jsonb)
returns public.cc_events
language plpgsql security definer
set search_path = public
as $$
declare
  v_actor text;
  v_id    uuid := nullif(p_event ->> 'id', '')::uuid;
  v_old   public.cc_events;
  v_new   public.cc_events;
begin
  if not public.cc_is_editor() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  v_actor := public.cc_actor();

  if v_id is not null then
    select * into v_old from public.cc_events where id = v_id;
  end if;

  if v_old.id is null then
    insert into public.cc_events (id, title, notes, location, category, start_date, end_date,
                                  start_time, end_time, created_by, updated_by)
    values (coalesce(v_id, gen_random_uuid()),
            trim(p_event ->> 'title'),
            nullif(trim(coalesce(p_event ->> 'notes', '')), ''),
            nullif(trim(coalesce(p_event ->> 'location', '')), ''),
            coalesce(nullif(p_event ->> 'category', ''), 'other'),
            (p_event ->> 'start_date')::date,
            coalesce(nullif(p_event ->> 'end_date', '')::date, (p_event ->> 'start_date')::date),
            nullif(p_event ->> 'start_time', '')::time,
            nullif(p_event ->> 'end_time', '')::time,
            v_actor, v_actor)
    returning * into v_new;

    insert into public.cc_audit_log (actor, action, summary, changes)
    values (v_actor, 'event.create', v_new.title, jsonb_build_array(jsonb_build_object('after', to_jsonb(v_new))));
  else
    update public.cc_events set
      title      = trim(p_event ->> 'title'),
      notes      = nullif(trim(coalesce(p_event ->> 'notes', '')), ''),
      location   = nullif(trim(coalesce(p_event ->> 'location', '')), ''),
      category   = coalesce(nullif(p_event ->> 'category', ''), 'other'),
      start_date = (p_event ->> 'start_date')::date,
      end_date   = coalesce(nullif(p_event ->> 'end_date', '')::date, (p_event ->> 'start_date')::date),
      start_time = nullif(p_event ->> 'start_time', '')::time,
      end_time   = nullif(p_event ->> 'end_time', '')::time,
      updated_by = v_actor
    where id = v_id
    returning * into v_new;

    insert into public.cc_audit_log (actor, action, summary, changes)
    values (v_actor, 'event.update', v_new.title,
            jsonb_build_array(jsonb_build_object('before', to_jsonb(v_old), 'after', to_jsonb(v_new))));
  end if;

  return v_new;
end $$;

create or replace function public.cc_delete_event(p_id uuid)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_actor text;
  v_old   public.cc_events;
begin
  if not public.cc_is_editor() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  v_actor := public.cc_actor();

  delete from public.cc_events where id = p_id returning * into v_old;
  if v_old.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  insert into public.cc_audit_log (actor, action, summary, changes)
  values (v_actor, 'event.delete', v_old.title, jsonb_build_array(jsonb_build_object('before', to_jsonb(v_old))));
  return jsonb_build_object('ok', true);
end $$;

-- Update display names (allow-listed keys only)
create or replace function public.cc_set_settings(p_values jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  k text; v text; v_actor text; v_log jsonb := '[]'::jsonb; v_old text;
begin
  if not public.cc_is_editor() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  v_actor := public.cc_actor();

  for k, v in select key, value from jsonb_each_text(p_values) loop
    if k not in ('name_araz', 'name_hila') then
      raise exception 'bad_setting: %', k;
    end if;
    if v is null or char_length(trim(v)) = 0 or char_length(v) > 30 then
      raise exception 'bad_value: %', k;
    end if;
    select value into v_old from public.settings where key = k;
    insert into public.settings (key, value) values (k, trim(v))
      on conflict (key) do update set value = excluded.value;
    v_log := v_log || jsonb_build_object('key', k, 'from', v_old, 'to', trim(v));
  end loop;

  insert into public.cc_audit_log (actor, action, changes) values (v_actor, 'settings.update', v_log);
  return jsonb_build_object('ok', true);
end $$;

-- ─── Function privileges ────────────────────────────────────────────────────
revoke all on function public.cc_apply_custody(jsonb, text) from public, anon;
revoke all on function public.cc_save_event(jsonb)          from public, anon;
revoke all on function public.cc_delete_event(uuid)         from public, anon;
revoke all on function public.cc_set_settings(jsonb)        from public, anon;
grant execute on function public.cc_apply_custody(jsonb, text) to authenticated;
grant execute on function public.cc_save_event(jsonb)          to authenticated;
grant execute on function public.cc_delete_event(uuid)         to authenticated;
grant execute on function public.cc_set_settings(jsonb)        to authenticated;
grant execute on function public.cc_is_editor() to anon, authenticated;
grant execute on function public.cc_whoami()    to anon, authenticated;

-- ─── Realtime ───────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'cc_events') then
    alter publication supabase_realtime add table public.cc_events;
  end if;
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'overrides') then
    alter publication supabase_realtime add table public.overrides;
  end if;
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'settings') then
    alter publication supabase_realtime add table public.settings;
  end if;
end $$;

-- Make PostgREST pick up the new tables/functions immediately
notify pgrst, 'reload schema';

-- Done ✅
