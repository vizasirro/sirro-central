create table if not exists public.autorizaciones_alerta_materna (
  usuario_id uuid primary key references public.perfiles(id) on delete cascade,
  correo_usuario text not null unique,
  codigo_hash text not null,
  destinatarios text[] not null,
  activa boolean not null default true,
  creada_en timestamptz not null default now(),
  actualizada_en timestamptz not null default now(),
  ultimo_uso_en timestamptz,
  constraint autorizaciones_alerta_materna_correo_check
    check (correo_usuario = lower(trim(correo_usuario))),
  constraint autorizaciones_alerta_materna_destinatarios_check
    check (cardinality(destinatarios) between 1 and 10)
);

create table if not exists public.eventos_alerta_materna (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.perfiles(id) on delete restrict,
  codigo_referencia text not null unique,
  estado text not null default 'ACTIVADA'
    check (estado in ('ACTIVADA','ATENDIDA','CERRADA','ANULADA')),
  activada_en timestamptz not null default now(),
  atendida_en timestamptz,
  cerrada_en timestamptz
);

create table if not exists public.intentos_alerta_materna (
  id bigint generated always as identity primary key,
  usuario_id uuid references public.perfiles(id) on delete set null,
  huella text not null,
  exito boolean not null,
  motivo text not null,
  creada_en timestamptz not null default now()
);

create index if not exists idx_intentos_alerta_materna_huella_fecha
  on public.intentos_alerta_materna (huella, creada_en desc);
create index if not exists idx_eventos_alerta_materna_usuario_fecha
  on public.eventos_alerta_materna (usuario_id, activada_en desc);

alter table public.autorizaciones_alerta_materna enable row level security;
alter table public.eventos_alerta_materna enable row level security;
alter table public.intentos_alerta_materna enable row level security;

revoke all on public.autorizaciones_alerta_materna from anon, authenticated;
revoke all on public.eventos_alerta_materna from anon, authenticated;
revoke all on public.intentos_alerta_materna from anon, authenticated;
revoke all on public.intentos_alerta_materna_id_seq from anon, authenticated;

create or replace function public.sirro_activar_alerta_materna_interna(
  p_codigo text,
  p_huella text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_aut public.autorizaciones_alerta_materna%rowtype;
  v_fallidos integer;
  v_referencia text;
  v_evento_id uuid;
  v_notificacion_id uuid;
  v_destinatario text;
  v_espera integer;
begin
  if p_codigo !~ '^[0-9]{4}$'
     or p_huella !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('ok', false, 'message', 'Codigo no valido.');
  end if;

  select count(*)::integer into v_fallidos
    from public.intentos_alerta_materna
   where huella = p_huella
     and exito = false
     and creada_en >= now() - interval '15 minutes';

  if v_fallidos >= 5 then
    return jsonb_build_object('ok', false, 'blocked', true,
      'message', 'Demasiados intentos. Espere 15 minutos.');
  end if;

  select a.* into v_aut
    from public.autorizaciones_alerta_materna a
    join public.perfiles p on p.id = a.usuario_id
   where a.activa = true
     and p.estado = 'ACTIVO'
     and extensions.crypt(p_codigo, a.codigo_hash) = a.codigo_hash
   limit 1
   for update of a;

  if v_aut.usuario_id is null then
    insert into public.intentos_alerta_materna(usuario_id, huella, exito, motivo)
    values (null, p_huella, false, 'CODIGO_INVALIDO');
    return jsonb_build_object('ok', false, 'message', 'Codigo no valido.');
  end if;

  if v_aut.ultimo_uso_en is not null
     and v_aut.ultimo_uso_en > now() - interval '60 seconds' then
    v_espera := greatest(1,
      ceil(extract(epoch from ((v_aut.ultimo_uso_en + interval '60 seconds') - now())))::integer);
    insert into public.intentos_alerta_materna(usuario_id, huella, exito, motivo)
    values (v_aut.usuario_id, p_huella, false, 'ENFRIAMIENTO');
    return jsonb_build_object('ok', false, 'cooldown', true,
      'retry_after', v_espera,
      'message', 'La alerta ya fue activada. Espere antes de repetir.');
  end if;

  v_referencia := 'AMO-' ||
    to_char(clock_timestamp() at time zone 'America/Tegucigalpa', 'YYYYMMDD-HH24MISS') ||
    '-' || upper(substr(encode(extensions.gen_random_bytes(3), 'hex'), 1, 6));

  insert into public.eventos_alerta_materna(usuario_id, codigo_referencia)
  values (v_aut.usuario_id, v_referencia)
  returning id into v_evento_id;

  foreach v_destinatario in array v_aut.destinatarios loop
    insert into public.notificaciones(
      usuario_id, caso_id, tramo_id, titulo, mensaje, critica
    ) values (
      v_aut.usuario_id, null, null, 'Alerta Materna activada',
      'Alerta administrativa materna pendiente. Codigo: ' || v_referencia, true
    ) returning id into v_notificacion_id;

    insert into public.cola_alertas_maternas_email(
      notificacion_id, usuario_id, destinatario, tipo, asunto, codigo_referencia
    ) values (
      v_notificacion_id, v_aut.usuario_id, lower(trim(v_destinatario)), 'CRITICA',
      'Alerta Materna Olancho · ' || v_referencia, v_referencia
    );
  end loop;

  update public.autorizaciones_alerta_materna
     set ultimo_uso_en = now(), actualizada_en = now()
   where usuario_id = v_aut.usuario_id;

  insert into public.intentos_alerta_materna(usuario_id, huella, exito, motivo)
  values (v_aut.usuario_id, p_huella, true, 'ACTIVADA');

  return jsonb_build_object('ok', true, 'reference', v_referencia,
    'recipients', cardinality(v_aut.destinatarios));
exception
  when others then
    raise warning 'No se pudo activar la alerta materna: %', sqlerrm;
    return jsonb_build_object('ok', false,
      'message', 'No se pudo activar la alerta. Intente nuevamente.');
end;
$function$;

revoke all on function public.sirro_activar_alerta_materna_interna(text, text) from public;
revoke all on function public.sirro_activar_alerta_materna_interna(text, text) from anon, authenticated;
grant execute on function public.sirro_activar_alerta_materna_interna(text, text) to service_role;
