-- El procesador interno de correo necesita leer el formulario completo
-- almacenado en el evento. No se concede acceso a anon ni authenticated.
grant select on table public.eventos_alerta_materna to service_role;
