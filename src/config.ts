// Backend: the existing free Supabase project.
// The anon key is public by design — the database is protected by Row Level
// Security (read for everyone, writes only via editor-checked functions).
export const SUPABASE_URL = 'https://fukmlrjfrmkegzblpnco.supabase.co';
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ1a21scmpmcm1rZWd6YmxwbmNvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA1Mjg0MjAsImV4cCI6MjA5NjEwNDQyMH0.Q0mFxgNqAWUb4jTTji7tyxbrBtXq_f4v3xweIvYz2A0';

/** Google Calendar subscription feed (Supabase Edge Function, already deployed). */
export const icsFeedUrl = (owner: 'araz' | 'hila') =>
  `${SUPABASE_URL}/functions/v1/ics-feed?user=${owner}`;

export const APP_VERSION = __APP_VERSION__;
