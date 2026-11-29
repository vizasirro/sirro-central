import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.55.0";

const jsonHeaders = { "Content-Type": "application/json; charset=utf-8" };
const appUrl = "https://www.sirro.net";
const defaultFrom = "Alerta Materna Olancho <alertamaterna@sirro.net>";

function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }[character] ?? character));
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Metodo no permitido", { status: 405 });
  }

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  let internalCron = false;
  const cronToken = req.headers.get("x-sirro-maternal-cron") ?? "";
  if (cronToken) {
    const validation = await admin.rpc("sirro_validar_token_cron_alerta_materna", {
      p_token: cronToken,
    });
    internalCron = validation.error === null && validation.data === true;
  }

  if (!internalCron) {
    const auth = req.headers.get("Authorization") ?? "";
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: auth } } },
    );
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: "No autorizado" }), {
        status: 401,
        headers: jsonHeaders,
      });
    }
  }

  const resendKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("SIRRO_MATERNAL_EMAIL_FROM") || defaultFrom;
  if (!resendKey) {
    return new Response(JSON.stringify({ error: "Servicio de correo pendiente de configuracion" }), {
      status: 503,
      headers: jsonHeaders,
    });
  }
  const { data: jobs, error } = await admin.rpc(
    "sirro_reclamar_alertas_maternas_email",
    { p_limite: 25 },
  );
  if (error) {
    return new Response(JSON.stringify({ error: "No se pudo procesar la cola materna" }), {
      status: 500,
      headers: jsonHeaders,
    });
  }

  let sent = 0;
  for (const job of jobs ?? []) {
    const subject = String(job.asunto ?? "Alerta Materna")
      .replace(/[\r\n]+/g, " ")
      .slice(0, 160);
    const isTest = subject.includes("[PRUEBA]");
    const code = job.codigo_referencia
      ? `<p><strong>Codigo de referencia:</strong> ${escapeHtml(job.codigo_referencia)}</p>`
      : "";
    const html = `<div style="font-family:Arial,sans-serif;color:#17312b">
      <h2>${escapeHtml(subject)}</h2>
      ${code}
      <p>${isTest
        ? "SIMULACION CONTROLADA: este mensaje comprueba la entrega del correo de Alerta Materna. No corresponde a un caso real y no requiere ninguna accion."
        : "Existe una alerta administrativa materna pendiente dentro de su alcance autorizado."}</p>
      ${isTest ? "" : `<p><a href="${appUrl}" style="background:#8b1e3f;color:white;padding:10px 16px;border-radius:8px;text-decoration:none">Abrir SIRRO</a></p>`}
      <p style="color:#607a74;font-size:12px">Por seguridad, este correo no contiene nombres, identidad, diagnostico ni informacion clinica.</p>
      <p style="color:#607a74;font-size:12px"><strong>Mensaje automatico de Alerta Materna Olancho. No responda este correo.</strong></p>
    </div>`;

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${resendKey}`,
          "Idempotency-Key": `sirro-maternal-${job.id}`,
        },
        body: JSON.stringify({
          from,
          to: [job.destinatario],
          subject,
          html,
        }),
      });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 200);
        throw new Error(`Proveedor de correo: ${response.status}${detail ? ` - ${detail}` : ""}`);
      }
      await admin.rpc("sirro_resultado_alerta_materna_email", {
        p_id: job.id,
        p_enviado: true,
        p_error: null,
      });
      sent++;
    } catch (error) {
      await admin.rpc("sirro_resultado_alerta_materna_email", {
        p_id: job.id,
        p_enviado: false,
        p_error: error instanceof Error ? error.message : "Error de envio",
      });
    }
  }

  return new Response(JSON.stringify({ processed: jobs?.length ?? 0, sent }), {
    headers: jsonHeaders,
  });
});

