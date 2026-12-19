-- 31_locked_tournament.sql
-- A tournament can be LOCKED: the league list shows only its banner, and only its signed-in players (and the organizers) can open it.
-- It can also hide its rules from everybody. (This is done on the pages. The database itself is locked in a later step.) Safe to run again.
alter table public.leagues add column if not exists players_only boolean not null default false;
alter table public.leagues add column if not exists show_rules boolean not null default true;
