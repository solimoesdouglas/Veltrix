-- Veltrix: tabela de dados por usuário. Cole no Supabase em SQL Editor > New query > Run.
create table if not exists public.vx_kv (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  k text not null,
  v jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, k)
);

alter table public.vx_kv enable row level security;

drop policy if exists "vx_kv: ler os próprios" on public.vx_kv;
drop policy if exists "vx_kv: criar os próprios" on public.vx_kv;
drop policy if exists "vx_kv: alterar os próprios" on public.vx_kv;
drop policy if exists "vx_kv: apagar os próprios" on public.vx_kv;

create policy "vx_kv: ler os próprios"    on public.vx_kv for select to authenticated using ((select auth.uid()) = user_id);
create policy "vx_kv: criar os próprios"  on public.vx_kv for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "vx_kv: alterar os próprios" on public.vx_kv for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "vx_kv: apagar os próprios" on public.vx_kv for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.vx_kv to authenticated;
revoke all on public.vx_kv from anon;
