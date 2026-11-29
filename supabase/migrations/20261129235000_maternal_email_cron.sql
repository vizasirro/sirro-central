-- Procesamiento automatico y seguro de la cola de Alerta Materna.

do $$
begin
  if not exists (
    select 1 from vault.secrets where name = 'sirro_maternal_cron_token'
  ) then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'sirro_maternal_cron_token',
      'Token privado para procesar la cola de correo de Alerta Materna'
    );
  end if;
end;
$$;

create or replace function public.sirro_validar_token_cron_alerta_materna(p_token text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select coalesce(
    exists(
      select 1
      from vault.decrypted_secrets s
      where s.name = 'sirro_maternal_cron_token'
        and extensions.digest(s.decrypted_secret, 'sha256')
          = extensions.digest(coalesce(p_token, ''), 'sha256')
    ),
    false
  );
$$;

revoke all on function public.sirro_validar_token_cron_alerta_materna(text)
  from public, anon, authenticated;
grant execute on function public.sirro_validar_token_cron_alerta_materna(text)
  to service_role;

select cron.unschedule(jobid)
from cron.job
where jobname = 'sirro-alerta-materna-email';

select cron.schedule(
  'sirro-alerta-materna-email',
  '* * * * *',
  $cron$
  select net.http_post(
    url := 'https://nndwrcwahiqlrkbedxqa.supabase.co/functions/v1/sirro-send-maternal-alerts',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sirro-maternal-cron', (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'sirro_maternal_cron_token'
        order by created_at desc
        limit 1
      )
    ),
    body := '{}'::jsonb
  );
  $cron$
);

