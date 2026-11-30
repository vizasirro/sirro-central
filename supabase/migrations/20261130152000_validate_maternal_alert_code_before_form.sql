create or replace function public.sirro_validar_codigo_alerta_materna_interna(
  p_codigo text,
  p_huella text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_usuario_id uuid;
  v_fallidos integer;
begin
  if p_codigo !~ '^[0-9]{4}$'
     or p_huella !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('ok', false, 'message', 'Código no válido.');
  end if;

  select count(*)::integer into v_fallidos
    from public.intentos_alerta_materna
   where huella = p_huella
     and exito = false
     and creada_en >= now() - interval '15 minutes';

  if v_fallidos >= 5 then
    return jsonb_build_object(
      'ok', false,
      'blocked', true,
      'message', 'Demasiados intentos. Espere 15 minutos.'
    );
  end if;

  select a.usuario_id into v_usuario_id
    from public.autorizaciones_alerta_materna a
    join public.perfiles p on p.id = a.usuario_id
   where a.activa = true
     and p.estado = 'ACTIVO'
     and extensions.crypt(p_codigo, a.codigo_hash) = a.codigo_hash
   limit 1;

  if v_usuario_id is null then
    insert into public.intentos_alerta_materna(usuario_id, huella, exito, motivo)
    values (null, p_huella, false, 'CODIGO_INVALIDO_AL_ABRIR_FORMULARIO');
    return jsonb_build_object(
      'ok', false,
      'message', 'Código incorrecto. No puede abrir el formulario.'
    );
  end if;

  insert into public.intentos_alerta_materna(usuario_id, huella, exito, motivo)
  values (v_usuario_id, p_huella, true, 'CODIGO_VALIDADO_PARA_FORMULARIO');

  return jsonb_build_object('ok', true);
exception
  when others then
    raise warning 'No se pudo validar el código de Alerta Materna: %', sqlerrm;
    return jsonb_build_object(
      'ok', false,
      'message', 'No se pudo validar el código. Intente nuevamente.'
    );
end;
$function$;

revoke all on function public.sirro_validar_codigo_alerta_materna_interna(text, text)
  from public, anon, authenticated;
grant execute on function public.sirro_validar_codigo_alerta_materna_interna(text, text)
  to service_role;