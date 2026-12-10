begin;
alter table public.travelhub_profiles
  add column if not exists home_currency text not null default 'EUR'
  check (home_currency ~ '^[A-Z]{3}$');
grant update (home_currency) on public.travelhub_profiles to authenticated;
commit;
