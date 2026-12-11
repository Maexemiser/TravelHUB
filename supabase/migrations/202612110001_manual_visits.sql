begin;
alter table public.travelhub_private_records
  drop constraint if exists travelhub_private_records_kind_check,
  add constraint travelhub_private_records_kind_check check (kind in ('activity','book','visit'));
commit;
