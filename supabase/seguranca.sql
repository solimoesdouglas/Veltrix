-- Veltrix: reforço de segurança. Cole no Supabase em SQL Editor > New query > Run (pode rodar de novo sem problema).
-- Rode DEPOIS de setup.sql e mercado.sql.

-- 1) Segredo do agendamento: só o pg_cron do próprio Supabase consegue pedir a checagem dos alertas.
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

-- 2) Alertas: o usuário só pode mudar as próprias regras (o histórico e o controle de envios são da função).
revoke insert, update on public.vx_alertas from authenticated;
grant insert (user_id, regras, updated_at) on public.vx_alertas to authenticated;
grant update (user_id, regras, updated_at) on public.vx_alertas to authenticated;
alter table public.vx_alertas drop constraint if exists vx_alertas_regras_tamanho;
alter table public.vx_alertas add constraint vx_alertas_regras_tamanho check (pg_column_size(regras) <= 20000) not valid;

-- 3) Dados: limita o tamanho de cada item (evita encher o banco) e o nome da chave.
alter table public.vx_kv drop constraint if exists vx_kv_tamanho;
alter table public.vx_kv add constraint vx_kv_tamanho check (pg_column_size(v) <= 5000000 and length(k) <= 120) not valid;

-- 4) Tabelas internas: ninguém de fora lê ou escreve (só a função, com a chave de serviço).
revoke all on public.vx_push, public.vx_sistema from anon, authenticated;
revoke all on public.vx_kv, public.vx_alertas from anon;
alter table public.vx_push enable row level security;
alter table public.vx_sistema enable row level security;
alter table public.vx_alertas enable row level security;
alter table public.vx_kv enable row level security;
grant all on public.vx_sistema, public.vx_push, public.vx_alertas to service_role;
grant select on public.vx_kv to service_role;

-- Conferência: deve mostrar "true" nas 4 tabelas (segurança por linha ligada).
select relname as tabela, relrowsecurity as rls_ligado
from pg_class where relname in ('vx_kv', 'vx_alertas', 'vx_push', 'vx_sistema') order by 1;
