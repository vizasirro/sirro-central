import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.55.0";

const allowedOrigins = new Set([
  "https://www.sirro.net",
  "https://sirro.net",
  "https://sirro-central.vercel.app",
]);

const jsonHeaders = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

function corsHeaders(origin: string | null) {
  return {
    ...jsonHeaders,
    "Access-Control-Allow-Origin": origin && allowedOrigins.has(origin)
      ? origin
      : "https://www.sirro.net",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");

  if (req.method === "OPTIONS") {
    if (origin && !allowedOrigins.has(origin)) {
      return new Response(null, { status: 403, headers: corsHeaders(origin) });
    }
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ ok: false, message: "Metodo no permitido." }), {
      status: 405,
      headers: corsHeaders(origin),
    });
  }

  if (!origin || !allowedOrigins.has(origin)) {
    return new Response(JSON.stringify({ ok: false, message: "Origen no autorizado." }), {
      status: 403,
      headers: corsHeaders(origin),
    });
  }

  let body: { code?: unknown; alert?: unknown; mode?: unknown };
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ ok: false, message: "Solicitud no valida." }), {
      status: 400,
      headers: corsHeaders(origin),
    });
  }

  const code = String(body.code ?? "").replace(/\D/g, "").slice(0, 4);
  if (!/^\d{4}$/.test(code)) {
    return new Response(JSON.stringify({ ok: false, message: "Codigo no valido." }), {
      status: 400,
      headers: corsHeaders(origin),
    });
  }

  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const connecting = req.headers.get("cf-connecting-ip") ?? "";
  const userAgent = req.headers.get("user-agent") ?? "";
  const fingerprint = await sha256(`${forwarded}|${connecting}|${userAgent}`);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  if (String(body.mode ?? "") === "VALIDAR_CODIGO") {
    const { data, error } = await admin.rpc("sirro_validar_codigo_alerta_materna_interna", {
      p_codigo: code,
      p_huella: fingerprint,
    });
    if (error) {
      console.error("maternal code validation rpc", error.message);
      return new Response(
        JSON.stringify({ ok: false, message: "No se pudo validar el código. Intente nuevamente." }),
        { status: 500, headers: corsHeaders(origin) },
      );
    }
    const result = data ?? { ok: false, message: "Código incorrecto. No puede abrir el formulario." };
    const status = result.ok ? 200 : result.blocked ? 429 : 401;
    return new Response(JSON.stringify(result), { status, headers: corsHeaders(origin) });
  }

  const alert = body.alert;
  if (!alert || typeof alert !== "object" || Array.isArray(alert) || JSON.stringify(alert).length > 20000) {
    return new Response(JSON.stringify({ ok: false, message: "Complete la información de la alerta." }), {
      status: 400,
      headers: corsHeaders(origin),
    });
  }
  const normalizedAlert = {
    ...(alert as Record<string, unknown>),
    alertLevel: "ROJO",
    transferDecision: "URGENTE",
    testMode: true,
  };
  if (String(normalizedAlert.destinationHospital ?? "").trim().length < 2) {
    return new Response(JSON.stringify({ ok: false, message: "Seleccione el hospital de destino." }), {
      status: 400,
      headers: corsHeaders(origin),
    });
  }

  const { data, error } = await admin.rpc("sirro_activar_alerta_materna_interna", {
    p_codigo: code,
    p_datos: normalizedAlert,
    p_huella: fingerprint,
  });

  if (error) {
    console.error("maternal activation rpc", error.message);
    return new Response(
      JSON.stringify({ ok: false, message: "No se pudo activar la alerta. Intente nuevamente." }),
      { status: 500, headers: corsHeaders(origin) },
    );
  }

  const result = data ?? { ok: false, message: "No se pudo activar la alerta." };
  if (result.ok) {
    try {
      const response = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/sirro-send-maternal-alerts`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          "Content-Type": "application/json",
        },
        body: "{}",
      });
      result.email_dispatch = response.ok;
    } catch (dispatchError) {
      console.error("maternal email dispatch", dispatchError);
      result.email_dispatch = false;
    }
  }
  const status = result.ok ? 200 : result.blocked ? 429 : 400;
  return new Response(JSON.stringify(result), {
    status,
    headers: corsHeaders(origin),
  });
});
