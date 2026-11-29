-- SIRRO · canal independiente de correo para Alerta Materna.
-- No modifica las colas ni las funciones de Red de Frio o Vigilancia Olancho.

create table if not exists public.cola_alertas_maternas_email (
  id uuid primary key default gen_random_uuid(),
  notificacion_id uuid not null unique references public.notificaciones(id) on delete cascade,
  usuario_id uuid not null references public.perfiles(id) on delete cascade,
  destinatario text not null,
  tipo text not null check (tipo in ('CRITICA','ACTUALIZACION')),
  asunto text not null,
  codigo_referencia text,
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE','PROCESANDO','ENVIADO','ERROR')),
  intentos integer not null default 0,
  ultimo_error text,
  creada_en timestamptz not null default now(),
  procesada_en timestamptz,
  proximo_intento_en timestamptz not null default now()
);

create index if not exists idx_cola_alertas_maternas_pendiente
  on public.cola_alertas_maternas_email (estado, proximo_intento_en, creada_en);

alter table public.cola_alertas_maternas_email enable row level security;
revoke all on public.cola_alertas_maternas_email from anon, authenticated;

create or replace function public.sirro_encolar_alerta_materna_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_motivo text;
  v_correo text;
  v_codigo text;
begin
  if new.caso_id is null then return new; end if;

  select c.motivo::text, c.codigo_visible, lower(trim(p.correo))
    into v_motivo, v_codigo, v_correo
    from public.casos_referencia c
    join public.perfiles p on p.id = new.usuario_id
   where c.id = new.caso_id
     and p.estado = 'ACTIVO'
     and p.notificaciones_activas = true;

  if coalesce(v_motivo, '') <> 'ATENCION_MATERNA'
     or coalesce(v_correo, '') = '' then
    return new;
  end if;

  insert into public.cola_alertas_maternas_email(
    notificacion_id, usuario_id, destinatario, tipo, asunto, codigo_referencia
  ) values (
    new.id,
    new.usuario_id,
    v_correo,
    case when new.critica then 'CRITICA' else 'ACTUALIZACION' end,
    'Alerta Materna · ' || new.titulo,
    v_codigo
  )
  on conflict (notificacion_id) do nothing;

  return new;
end;
$$;

revoke all on function public.sirro_encolar_alerta_materna_email() from public, anon, authenticated;

drop trigger if exists trg_encolar_alerta_materna_email on public.notificaciones;
create trigger trg_encolar_alerta_materna_email
after insert on public.notificaciones
for each row execute function public.sirro_encolar_alerta_materna_email();

-- Las notificaciones maternas salen exclusivamente por su propia cola.
create or replace function public.sirro_encolar_notificacion_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo text;
  v_pref public.preferencias_notificacion_email;
  v_correo text;
  v_codigo text;
  v_motivo text;
  v_habilitada boolean;
begin
  if new.caso_id is not null then
    select c.motivo::text into v_motivo
      from public.casos_referencia c where c.id = new.caso_id;
    if coalesce(v_motivo, '') = 'ATENCION_MATERNA' then return new; end if;
  end if;

  select * into v_pref
    from public.preferencias_notificacion_email where usuario_id = new.usuario_id;
  if v_pref.usuario_id is null or not v_pref.correo_activo then return new; end if;

  select correo into v_correo
    from public.perfiles where id = new.usuario_id and estado = 'ACTIVO';
  if coalesce(trim(v_correo), '') = '' then return new; end if;

  v_tipo := public.sirro_tipo_notificacion_email(new.titulo, new.critica);
  v_habilitada := case v_tipo
    when 'NUEVA_REFERENCIA' then v_pref.nueva_referencia
    when 'REFERENCIA_URGENTE' then v_pref.referencia_urgente
    when 'RESPUESTA_DISPONIBLE' then v_pref.respuesta_disponible
    when 'REFERENCIA_RECHAZADA' then v_pref.referencia_rechazada
    when 'REFERENCIA_SECUNDARIA' then v_pref.referencia_secundaria
    when 'CIERRE_ADMINISTRATIVO' then v_pref.cierre_administrativo
    when 'ALERTA_AMARILLA' then v_pref.alerta_amarilla
    when 'ALERTA_ROJA' then v_pref.alerta_roja
    else false
  end;
  if not v_habilitada then return new; end if;

  select codigo_visible into v_codigo
    from public.casos_referencia where id = new.caso_id;

  insert into public.cola_notificaciones_email(
    notificacion_id, usuario_id, destinatario, tipo, asunto, codigo_referencia
  ) values (
    new.id, new.usuario_id, lower(trim(v_correo)), v_tipo,
    'SIRRO · ' || new.titulo, v_codigo
  )
  on conflict (notificacion_id) do nothing;

  return new;
end;
$$;

revoke all on function public.sirro_encolar_notificacion_email() from public, anon, authenticated;

create or replace function public.sirro_reclamar_alertas_maternas_email(p_limite integer default 25)
returns setof public.cola_alertas_maternas_email
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with elegidos as (
    select q.id
      from public.cola_alertas_maternas_email q
     where (q.estado in ('PENDIENTE','ERROR') and q.proximo_intento_en <= now())
        or (q.estado = 'PROCESANDO' and q.procesada_en < now() - interval '10 minutes')
     order by q.creada_en
     for update skip locked
     limit least(greatest(p_limite, 1), 100)
  )
  update public.cola_alertas_maternas_email q
     set estado = 'PROCESANDO', intentos = q.intentos + 1, procesada_en = now()
    from elegidos e
   where q.id = e.id
  returning q.*;
end;
$$;

revoke all on function public.sirro_reclamar_alertas_maternas_email(integer) from public, anon, authenticated;
grant execute on function public.sirro_reclamar_alertas_maternas_email(integer) to service_role;

create or replace function public.sirro_resultado_alerta_materna_email(
  p_id uuid,
  p_enviado boolean,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.cola_alertas_maternas_email
     set estado = case when p_enviado then 'ENVIADO' else 'ERROR' end,
         ultimo_error = case
           when p_enviado then null
           else left(coalesce(p_error, 'Error no especificado'), 500)
         end,
         procesada_en = now(),
         proximo_intento_en = case
           when p_enviado then now()
           else now() + make_interval(mins => least(60, greatest(5, intentos * 5)))
         end
   where id = p_id;
end;
$$;

revoke all on function public.sirro_resultado_alerta_materna_email(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.sirro_resultado_alerta_materna_email(uuid, boolean, text) to service_role;

