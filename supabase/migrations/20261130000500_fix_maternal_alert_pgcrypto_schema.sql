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
