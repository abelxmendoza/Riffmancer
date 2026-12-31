-- Riffmancer accounts: each person's saved songs, Studio projects and recordings.
-- Everything is private to its owner (row level security on the table and on the files).

create table if not exists public.saved_items (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('song', 'studio')),
  id text not null,
  name text not null default '',
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);

alter table public.saved_items enable row level security;

create policy "people read their own saved items" on public.saved_items
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "people add their own saved items" on public.saved_items
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "people change their own saved items" on public.saved_items
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "people delete their own saved items" on public.saved_items
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Recordings and imported audio, one file per audio id, under the owner's folder: <user id>/<audio id>.
insert into storage.buckets (id, name, public, file_size_limit)
values ('audio', 'audio', false, 104857600)
on conflict (id) do nothing;

create policy "people read their own audio" on storage.objects
  for select to authenticated using (bucket_id = 'audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "people upload their own audio" on storage.objects
  for insert to authenticated with check (bucket_id = 'audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "people replace their own audio" on storage.objects
  for update to authenticated using (bucket_id = 'audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "people delete their own audio" on storage.objects
  for delete to authenticated using (bucket_id = 'audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
