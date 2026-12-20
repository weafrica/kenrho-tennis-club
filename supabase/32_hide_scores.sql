-- 32_hide_scores.sql
-- A league can hide the actual scores (sets and games). People then see only who won, and the points. Only the developer account sees the scores.
-- (This is done on the pages. The database itself is locked in a later step.) Safe to run again.
alter table public.leagues add column if not exists hide_scores boolean not null default false;
