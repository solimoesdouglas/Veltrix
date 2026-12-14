-- Veltrix: tabelas das notificações de alta e baixa + checagem automática a cada 15 minutos.
-- Cole no Supabase em SQL Editor > New query > Run (pode rodar de novo sem problema).

-- Aparelhos que aceitaram receber notificações (só a função "mercado" mexe aqui)
create table if not exists public.vx_push (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  sub jsonb not null,
  aparelho text,
  criado timestamptz not null default now()
);
alter table public.vx_push enable row level security;
revoke all on public.vx_push from anon, authenticated;

-- Regras de alerta de cada usuário e histórico dos avisos enviados
create table if not exists public.vx_alertas (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  regras jsonb not null default '{}'::jsonb,
  enviados jsonb not null default '{}'::jsonb,
  historico jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.vx_alertas enable row level security;
drop policy if exists "vx_alertas: ler os próprios" on public.vx_alertas;
drop policy if exists "vx_alertas: criar os próprios" on public.vx_alertas;
drop policy if exists "vx_alertas: alterar os próprios" on public.vx_alertas;
create policy "vx_alertas: ler os próprios"    on public.vx_alertas for select to authenticated using ((select auth.uid()) = user_id);
create policy "vx_alertas: criar os próprios"  on public.vx_alertas for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "vx_alertas: alterar os próprios" on public.vx_alertas for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.vx_alertas from anon;
grant select, insert, update on public.vx_alertas to authenticated;

-- Chaves internas (as chaves das notificações são criadas sozinhas pela função). Ninguém de fora lê.
create table if not exists public.vx_sistema (k text primary key, v jsonb);
alter table public.vx_sistema enable row level security;
revoke all on public.vx_sistema from anon, authenticated;

-- Permissões da função (o Supabase não dá acesso automático às tabelas novas)
grant all on public.vx_sistema, public.vx_push, public.vx_alertas to service_role;
grant select on public.vx_kv to service_role;

-- Checagem automática dos preços a cada 15 minutos
create extension if not exists pg_cron;
create extension if not exists pg_net;
insert into public.vx_sistema (k, v)
values ('cron', to_jsonb(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')))
on conflict (k) do nothing;
select cron.unschedule(jobid) from cron.job where jobname = 'veltrix-alertas';
select cron.schedule(
  'veltrix-alertas',
  '*/15 * * * *',
  $$ select net.http_post(
       url := 'https://orwwyjxktiaahemcltvo.supabase.co/functions/v1/Mercado',
       headers := jsonb_build_object(
         'Content-Type', 'application/json',
         'x-vx-cron', (select v #>> '{}' from public.vx_sistema where k = 'cron')
       ),
       body := '{"acao": "verificar"}'::jsonb,
       timeout_milliseconds := 60000
     ) $$
);
