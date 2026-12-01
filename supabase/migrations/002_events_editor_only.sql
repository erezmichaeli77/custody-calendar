-- ═══════════════════════════════════════════════════════════════════════════
--  Custody Calendar v2.0.1 — events are private to the editor
--  Run once in Supabase → SQL Editor. Safe to re-run.
--
--  Viewers (the kids' phones) see only the custody split and holidays.
--  Shared events become readable by signed-in editors only, so they can't be
--  read with the public anon key either.
-- ═══════════════════════════════════════════════════════════════════════════

drop policy if exists cc_read        on public.cc_events;
drop policy if exists cc_read_editor on public.cc_events;
create policy cc_read_editor on public.cc_events for select using (public.cc_is_editor());

notify pgrst, 'reload schema';
