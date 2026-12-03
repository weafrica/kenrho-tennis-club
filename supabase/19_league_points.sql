-- 19_league_points.sql
-- Points for the league table: points for a win and for a loss (walkover wins and byes count as wins),
-- and the option to rank the table by points. Safe to run again.
alter table public.leagues add column if not exists points_win int not null default 0;
alter table public.leagues add column if not exists points_loss int not null default 0;
alter table public.leagues drop constraint if exists leagues_points_check;
alter table public.leagues add constraint leagues_points_check check (points_win between 0 and 100 and points_loss between 0 and 100);
alter table public.leagues drop constraint if exists leagues_rank_by_check;
alter table public.leagues add constraint leagues_rank_by_check check (rank_by in ('games','sets','points'));
