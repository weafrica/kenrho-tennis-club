-- 27_players_only_details.sql
-- A league can show everyone only the TABLE, and keep fixtures, scores and match history for its players and organizers.
-- (This hides them on the page. It is not a lock on the database.) Safe to run again.
alter table public.leagues add column if not exists players_only_details boolean not null default false;
