-- 20_set_decider.sql
-- How a best-of-3 match that is level on sets (one set all) is decided:
--   third_set      : a full deciding third set (the default)
--   tiebreak       : a normal tiebreak (first to the league's tiebreak points, win by 2)
--   super_tiebreak : a super tiebreak (first to 10, win by 2)
--   none           : no decider. Two sets only. Level on sets is decided on total games, or it is a draw.
-- Also adds points for a draw. Safe to run again.
alter table public.leagues add column if not exists set_decider text not null default 'third_set';
alter table public.leagues drop constraint if exists leagues_set_decider_check;
alter table public.leagues add constraint leagues_set_decider_check check (set_decider in ('third_set','tiebreak','super_tiebreak','none'));
alter table public.leagues add column if not exists points_draw int not null default 0;
alter table public.leagues drop constraint if exists leagues_points_draw_check;
alter table public.leagues add constraint leagues_points_draw_check check (points_draw between 0 and 100);
-- leagues that already used the old "match tiebreak instead of a third set" switch keep behaving the same
update public.leagues set set_decider = 'super_tiebreak' where final_set_match_tiebreak and match_format = 'best_of_3' and set_decider = 'third_set';
