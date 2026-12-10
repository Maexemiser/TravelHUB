begin;

create or replace function travelhub_private.write_diary_v3(device uuid, entries jsonb, write_mode text, include_details boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare plain_entries jsonb;
begin
  if jsonb_typeof(entries) is distinct from 'array' or octet_length(entries::text)>4000000 then return false; end if;
  if jsonb_array_length(entries)>5000 then return false; end if;
  if exists (
    select 1 from jsonb_array_elements(entries) item
    where jsonb_typeof(item)<>'object'
       or coalesce(item->>'id','') !~ '^[A-Za-z0-9_-]{1,80}$'
       or (item ? 'journey' and (
         jsonb_typeof(item->'journey')<>'object'
         or (item->'journey')-array['id','title','mode']<>'{}'::jsonb
         or coalesce(item->'journey'->>'id','') !~ '^[A-Za-z0-9_-]{1,80}$'
         or coalesce(jsonb_typeof(item->'journey'->'title'),'')<>'string'
         or char_length(item->'journey'->>'title') not between 1 and 300
         or coalesce(item->'journey'->>'mode','') not in ('combo','vacation')
         or coalesce(item->>'order','') !~ '^[0-9]{1,5}$'
       ))
       or (item ? 'books' and jsonb_typeof(item->'books')<>'array')
  ) then return false; end if;
  if exists (
    select 1 from jsonb_array_elements(entries) item
    cross join lateral jsonb_array_elements(coalesce(item->'books','[]'::jsonb)) book
    where jsonb_typeof(book)<>'object'
       or book-array['id','title','order']<>'{}'::jsonb
       or coalesce(book->>'id','') !~ '^[A-Za-z0-9_-]{1,80}$'
       or coalesce(jsonb_typeof(book->'title'),'')<>'string'
       or char_length(book->>'title') not between 1 and 120
       or coalesce(book->>'order','') !~ '^[0-9]{1,5}$'
  ) then return false; end if;
  select coalesce(jsonb_agg(item - array['id','journey','order','books'] order by position),'[]'::jsonb)
    into plain_entries from jsonb_array_elements(entries) with ordinality as items(item,position);
  if not travelhub_private.write_diary_v2(device,plain_entries,write_mode,include_details) then return false; end if;
  update travelhub_private.diaries set activities=entries where owner=auth.uid() and source=device;
  return found;
end;
$$;

create or replace function public.travelhub_write_diary_v3(device uuid, entries jsonb, write_mode text, include_details boolean)
returns boolean language sql security invoker set search_path = ''
as $$ select travelhub_private.write_diary_v3(device,entries,write_mode,include_details) $$;

revoke all on function travelhub_private.write_diary_v3(uuid,jsonb,text,boolean),
  public.travelhub_write_diary_v3(uuid,jsonb,text,boolean) from public,anon,authenticated;
grant execute on function travelhub_private.write_diary_v3(uuid,jsonb,text,boolean),
  public.travelhub_write_diary_v3(uuid,jsonb,text,boolean) to authenticated;
commit;
