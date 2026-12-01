-- ═══════════════════════════════════════════════════════════════════════════
--  Custody Calendar v2.1 — birthdays, event icons, events visible to everyone
--  Run once in Supabase → SQL Editor. Safe to re-run.
--
--   • Events added in the app are visible to everyone again (viewers too).
--     Phone calendars stay private — they never reach the server.
--   • Events get an icon (emoji) chosen from the app's icon library.
--   • New: birthdays (yearly), visible to everyone, editable by the editor.
--   • Every change is still written to the audit log.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── Events: icon + readable by everyone ───────────────────────────────────
alter table public.cc_events add column if not exists icon text;
alter table public.cc_events drop constraint if exists cc_events_icon_len;
alter table public.cc_events add constraint cc_events_icon_len check (icon is null or char_length(icon) <= 16);

drop policy if exists cc_read_editor on public.cc_events;
drop policy if exists cc_read        on public.cc_events;
create policy cc_read on public.cc_events for select using (true);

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
    insert into public.cc_events (id, title, notes, location, category, icon, start_date, end_date,
                                  start_time, end_time, created_by, updated_by)
    values (coalesce(v_id, gen_random_uuid()),
            trim(p_event ->> 'title'),
            nullif(trim(coalesce(p_event ->> 'notes', '')), ''),
            nullif(trim(coalesce(p_event ->> 'location', '')), ''),
            coalesce(nullif(p_event ->> 'category', ''), 'other'),
            nullif(p_event ->> 'icon', ''),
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
      icon       = nullif(p_event ->> 'icon', ''),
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

-- ─── Birthdays ──────────────────────────────────────────────────────────────
create table if not exists public.cc_birthdays (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 60),
  month       smallint not null check (month between 1 and 12),
  day         smallint not null check (day between 1 and 31),
  year        smallint check (year is null or year between 1900 and 2100),  -- optional, for the age
  icon        text not null default '🎂' check (char_length(icon) <= 16),
  created_by  text,
  updated_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

drop trigger if exists cc_birthdays_touch on public.cc_birthdays;
create trigger cc_birthdays_touch before update on public.cc_birthdays
  for each row execute function public.cc_touch_updated_at();

alter table public.cc_birthdays enable row level security;
drop policy if exists cc_read on public.cc_birthdays;
create policy cc_read on public.cc_birthdays for select using (true);

create or replace function public.cc_save_birthday(p_birthday jsonb)
returns public.cc_birthdays
language plpgsql security definer
set search_path = public
as $$
declare
  v_actor text;
  v_id    uuid := nullif(p_birthday ->> 'id', '')::uuid;
  v_old   public.cc_birthdays;
  v_new   public.cc_birthdays;
begin
  if not public.cc_is_editor() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  v_actor := public.cc_actor();

  if v_id is not null then
    select * into v_old from public.cc_birthdays where id = v_id;
  end if;

  if v_old.id is null then
    insert into public.cc_birthdays (id, name, month, day, year, icon, created_by, updated_by)
    values (coalesce(v_id, gen_random_uuid()),
            trim(p_birthday ->> 'name'),
            (p_birthday ->> 'month')::smallint,
            (p_birthday ->> 'day')::smallint,
            nullif(p_birthday ->> 'year', '')::smallint,
            coalesce(nullif(p_birthday ->> 'icon', ''), '🎂'),
            v_actor, v_actor)
    returning * into v_new;
    insert into public.cc_audit_log (actor, action, summary, changes)
    values (v_actor, 'birthday.create', v_new.name, jsonb_build_array(jsonb_build_object('after', to_jsonb(v_new))));
  else
    update public.cc_birthdays set
      name       = trim(p_birthday ->> 'name'),
      month      = (p_birthday ->> 'month')::smallint,
      day        = (p_birthday ->> 'day')::smallint,
      year       = nullif(p_birthday ->> 'year', '')::smallint,
      icon       = coalesce(nullif(p_birthday ->> 'icon', ''), '🎂'),
      updated_by = v_actor
    where id = v_id
    returning * into v_new;
    insert into public.cc_audit_log (actor, action, summary, changes)
    values (v_actor, 'birthday.update', v_new.name,
            jsonb_build_array(jsonb_build_object('before', to_jsonb(v_old), 'after', to_jsonb(v_new))));
  end if;
  return v_new;
end $$;

create or replace function public.cc_delete_birthday(p_id uuid)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_actor text;
  v_old   public.cc_birthdays;
begin
  if not public.cc_is_editor() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  v_actor := public.cc_actor();
  delete from public.cc_birthdays where id = p_id returning * into v_old;
  if v_old.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  insert into public.cc_audit_log (actor, action, summary, changes)
  values (v_actor, 'birthday.delete', v_old.name, jsonb_build_array(jsonb_build_object('before', to_jsonb(v_old))));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.cc_save_birthday(jsonb) from public, anon;
revoke all on function public.cc_delete_birthday(uuid) from public, anon;
grant execute on function public.cc_save_birthday(jsonb) to authenticated;
grant execute on function public.cc_delete_birthday(uuid) to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'cc_birthdays') then
    alter publication supabase_realtime add table public.cc_birthdays;
  end if;
end $$;

notify pgrst, 'reload schema';

-- Done ✅
