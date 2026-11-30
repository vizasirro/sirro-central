-- Alerta Materna: formulario completo, trazabilidad del evento y contenido clínico
-- para los destinatarios autorizados del canal independiente de correo.

alter table public.eventos_alerta_materna
  add column if not exists datos_alerta jsonb not null default '{}'::jsonb;

alter table public.eventos_alerta_materna
  drop constraint if exists eventos_alerta_materna_datos_objeto_check;
alter table public.eventos_alerta_materna
  add constraint eventos_alerta_materna_datos_objeto_check
  check (jsonb_typeof(datos_alerta) = 'object');

alter table public.cola_alertas_maternas_email
  add column if not exists evento_id uuid
  references public.eventos_alerta_materna(id) on delete cascade;

create index if not exists idx_cola_alertas_maternas_evento
  on public.cola_alertas_maternas_email(evento_id);

create or replace function public.sirro_activar_alerta_materna_interna(
  p_codigo text,
  p_huella text,
  p_datos jsonb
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
  v_causas text[];
  v_causa text;
  v_datos jsonb;
  v_nombre_activador text;
  v_cargo_activador text;
  v_telefono_activador text;
  v_correo_activador text;
  v_establecimiento text;
  v_municipio text;
  v_ecor text;
  v_causas_validas constant text[] := array[
    'Sangrado vaginal durante el embarazo',
    'Sangrado abundante después del parto',
    'Convulsiones',
    'Pérdida de conciencia o desmayo',
    'Presión arterial elevada',
    'Dolor de cabeza intenso o visión borrosa',
    'Dolor abdominal intenso',
    'Dificultad para respirar',
    'Trabajo de parto prolongado o parto obstruido',
    'Prolapso del cordón o presentación anormal',
    'Retención de placenta',
    'Deterioro rápido de la condición de la paciente',
    'Otra emergencia obstétrica'
  ];
begin
  if p_codigo !~ '^[0-9]{4}$'
     or p_huella !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('ok', false, 'message', 'Código no válido.');
  end if;

  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    return jsonb_build_object('ok', false, 'message', 'Complete la información de la alerta.');
  end if;

  if length(trim(coalesce(p_datos->>'patientName', ''))) < 2 then
    return jsonb_build_object('ok', false, 'message', 'Ingrese el nombre de la paciente.');
  end if;
  if coalesce((p_datos->>'identityPending')::boolean, false) = false
     and coalesce(p_datos->>'patientIdentity', '') !~ '^[0-9]{13}$' then
    return jsonb_build_object('ok', false, 'message', 'Ingrese una identidad de 13 dígitos o marque Identidad pendiente.');
  end if;
  if coalesce(p_datos->>'patientAge', '') !~ '^[0-9]{1,2}$'
     or (p_datos->>'patientAge')::integer not between 1 and 99 then
    return jsonb_build_object('ok', false, 'message', 'Ingrese una edad válida.');
  end if;
  if coalesce(p_datos->>'obstetricStatus', '') not in ('EMBARAZADA','TRABAJO_DE_PARTO','PUERPERA') then
    return jsonb_build_object('ok', false, 'message', 'Seleccione el estado obstétrico.');
  end if;
  if jsonb_typeof(p_datos->'causes') <> 'array'
     or jsonb_array_length(p_datos->'causes') = 0 then
    return jsonb_build_object('ok', false, 'message', 'Seleccione al menos una causa observada.');
  end if;

  select array_agg(value) into v_causas
  from jsonb_array_elements_text(p_datos->'causes');
  foreach v_causa in array v_causas loop
    if not (v_causa = any(v_causas_validas)) then
      return jsonb_build_object('ok', false, 'message', 'La causa observada no es válida.');
    end if;
  end loop;
  if 'Otra emergencia obstétrica' = any(v_causas)
     and length(trim(coalesce(p_datos->>'otherEmergency', ''))) < 5 then
    return jsonb_build_object('ok', false, 'message', 'Describa la otra emergencia obstétrica.');
  end if;

  if coalesce(p_datos->>'familyPhone', '') <> ''
     and coalesce(p_datos->>'familyPhone', '') !~ '^[0-9]{8}$' then
    return jsonb_build_object('ok', false, 'message', 'El celular del familiar debe tener 8 dígitos.');
  end if;
  if coalesce(p_datos->>'alertLevel', '') not in ('ROJO','NARANJA','AMARILLO') then
    return jsonb_build_object('ok', false, 'message', 'Seleccione el nivel de alerta.');
  end if;
  if coalesce(p_datos->>'transferDecision', '') not in ('URGENTE','PROBABLE','NO','POR_DETERMINAR') then
    return jsonb_build_object('ok', false, 'message', 'Seleccione la situación del traslado.');
  end if;
  if coalesce(p_datos->>'transferDecision', '') in ('URGENTE','PROBABLE')
     and length(trim(coalesce(p_datos->>'destinationHospital', ''))) < 2 then
    return jsonb_build_object('ok', false, 'message', 'Indique el hospital de destino.');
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
    return jsonb_build_object('ok', false, 'message', 'Código no válido.');
  end if;

  select p.nombre_completo, p.cargo_funcion, p.telefono, p.correo,
         est.nombre, m.nombre, e.nombre
    into v_nombre_activador, v_cargo_activador, v_telefono_activador, v_correo_activador,
         v_establecimiento, v_municipio, v_ecor
    from public.perfiles p
    left join public.establecimientos est on est.id = p.establecimiento_id
    left join public.municipios m on m.id = coalesce(p.municipio_id, est.municipio_id)
    left join public.ecor e on e.id = coalesce(p.ecor_id, est.ecor_id)
   where p.id = v_aut.usuario_id;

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

  v_datos := p_datos || jsonb_build_object(
    'origin', jsonb_build_object(
      'facility', coalesce(v_establecimiento, 'No registrado'),
      'municipality', coalesce(v_municipio, 'No registrado'),
      'ecor', coalesce(v_ecor, 'No registrado')
    ),
    'activatedBy', jsonb_build_object(
      'name', v_nombre_activador,
      'job', v_cargo_activador,
      'phone', v_telefono_activador,
      'email', v_correo_activador
    )
  );

  insert into public.eventos_alerta_materna(usuario_id, codigo_referencia, datos_alerta)
  values (v_aut.usuario_id, v_referencia, v_datos)
  returning id into v_evento_id;

  foreach v_destinatario in array v_aut.destinatarios loop
    insert into public.notificaciones(
      usuario_id, caso_id, tramo_id, titulo, mensaje, critica
    ) values (
      v_aut.usuario_id, null, null, 'Alerta Materna activada',
      'Alerta Materna pendiente. Código: ' || v_referencia, true
    ) returning id into v_notificacion_id;

    insert into public.cola_alertas_maternas_email(
      notificacion_id, usuario_id, destinatario, tipo, asunto,
      codigo_referencia, evento_id
    ) values (
      v_notificacion_id, v_aut.usuario_id, lower(trim(v_destinatario)), 'CRITICA',
      'Alerta Materna Olancho · ' || (p_datos->>'alertLevel') || ' · ' || v_referencia,
      v_referencia, v_evento_id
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

revoke all on function public.sirro_activar_alerta_materna_interna(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.sirro_activar_alerta_materna_interna(text, text, jsonb) to service_role;

-- Los clientes con la pantalla antigua no deben crear alertas incompletas.
create or replace function public.sirro_activar_alerta_materna_interna(
  p_codigo text,
  p_huella text
) returns jsonb
language sql
security definer
set search_path = ''
as $function$
  select jsonb_build_object(
    'ok', false,
    'message', 'Actualice SIRRO y complete el nuevo formulario de Alerta Materna.'
  );
$function$;

revoke all on function public.sirro_activar_alerta_materna_interna(text, text) from public, anon, authenticated;
grant execute on function public.sirro_activar_alerta_materna_interna(text, text) to service_role;
