import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.55.0";

const jsonHeaders = { "Content-Type": "application/json; charset=utf-8" };
const appUrl = "https://www.sirro.net/index.html";
const defaultFrom = "🔴🚨 Alerta Materna Olancho <alertamaterna@sirro.net>";

function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
  }[character] ?? character));
}

function urgentFrom(configured: string | undefined) {
  if (!configured?.trim()) return defaultFrom;
  const bracketed = configured.match(/<([^>]+)>/);
  const address = (bracketed?.[1] ?? configured).trim();
  return `🔴🚨 Alerta Materna Olancho <${address}>`;
}

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function loadAlertData(admin: ReturnType<typeof createClient>, eventId: string) {
  const retryDelays = [0, 150, 400, 800];
  for (const delay of retryDelays) {
    if (delay) await wait(delay);
    const result = await admin.from("eventos_alerta_materna").select("datos_alerta").eq("id", eventId).maybeSingle();
    if (result.error) console.error("maternal alert data lookup", result.error.message);
    const alertData = (result.data?.datos_alerta ?? {}) as Record<string, unknown>;
    if (Object.keys(alertData).length > 0) return alertData;
  }
  return {} as Record<string, unknown>;
}

const obstetricStatus: Record<string, string> = {
  EMBARAZADA: "Embarazada", TRABAJO_DE_PARTO: "En trabajo de parto", PUERPERA: "Puérpera",
};
const transferStatus: Record<string, string> = { URGENTE: "Traslado urgente" };

function row(label: string, value: unknown) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  return `<tr><th style="text-align:left;vertical-align:top;padding:6px 10px 6px 0;color:#526b65;width:38%">${escapeHtml(label)}</th><td style="padding:6px 0">${escapeHtml(text)}</td></tr>`;
}

function section(title: string, rows: string) {
  if (!rows) return "";
  return `<h3 style="margin:22px 0 6px;color:#8f1d14">${escapeHtml(title)}</h3><table style="border-collapse:collapse;width:100%">${rows}</table>`;
}

function renderAlert(subject: string, reference: string, data: Record<string, unknown>, isTest: boolean) {
  const origin = (data.origin ?? {}) as Record<string, unknown>;
  const activator = (data.activatedBy ?? {}) as Record<string, unknown>;
  const causes = Array.isArray(data.causes) ? data.causes.map(String) : [];
  const identity = data.identityPending ? "Identidad pendiente" : data.patientIdentity;
  const pressure = data.systolicPressure || data.diastolicPressure
    ? `${data.systolicPressure || "—"}/${data.diastolicPressure || "—"} mmHg` : "";
  const causesHtml = causes.length
    ? `<ul style="margin:6px 0 0;padding-left:22px">${causes.map((cause) => `<li style="margin:4px 0">${escapeHtml(cause)}</li>`).join("")}</ul>` : "";

  const originRows = row("Establecimiento", origin.facility) + row("Municipio", origin.municipality) + row("ECOR", origin.ecor);
  const patientRows = row("Paciente", data.patientName) + row("Identidad", identity) +
    row("Edad", data.patientAge ? `${data.patientAge} años` : "") +
    row("Estado obstétrico", obstetricStatus[String(data.obstetricStatus)] ?? data.obstetricStatus) +
    row("Celular del familiar", data.familyPhone);
  const clinicalRows = row("Nivel de alerta", data.alertLevel) + row("Estado de conciencia", data.consciousness) +
    row("Presión arterial", pressure) + row("Pulso", data.pulse ? `${data.pulse} lpm` : "") +
    row("Temperatura", data.temperature ? `${data.temperature} °C` : "") +
    row("Saturación", data.oxygenSaturation ? `${data.oxygenSaturation}%` : "") + row("Sangrado observado", data.bleeding);
  const transferRows = row("Situación del traslado", transferStatus[String(data.transferDecision)] ?? data.transferDecision) +
    row("Hospital de destino", data.destinationHospital) + row("Ambulancia", data.ambulanceStatus) +
    row("Motorista", data.driverStatus) + row("Hora de atención inicial", data.initialCareTime) +
    row("Hora prevista/salida", data.departureTime) + row("Medidas realizadas", data.measures);
  const activatorRows = row("Nombre", activator.name) + row("Cargo", activator.job) +
    row("Número de celular", activator.phone) + row("Correo", activator.email);

  const preheader = isTest
    ? "PRUEBA / SIMULACIÓN de Alerta Materna · No requiere acción operativa"
    : "ALERTA MATERNA URGENTE · Atención inmediata · Abra SIRRO Central";
  const statusNotice = isTest
    ? `<p style="background:#fff4ce;border:3px solid #9a6a00;border-radius:8px;padding:14px;font-weight:900;color:#5f4300;font-size:17px">🧪 PRUEBA / SIMULACIÓN CONTROLADA: este correo no corresponde a un caso real y no requiere ninguna acción operativa.</p>`
    : `<p style="background:#fff0f0;border:2px solid #b42318;border-radius:8px;padding:12px;font-weight:900;color:#8f1d14">⚠️ ALERTA REAL: inicie o continúe la coordinación correspondiente sin esperar este correo.</p>`;

  return `<div style="font-family:Arial,sans-serif;color:#17312b;max-width:720px;margin:auto">
    <div style="display:none;max-height:0;overflow:hidden;color:transparent">${escapeHtml(preheader)}</div>
    <div style="background:#b42318;color:#fff;padding:20px;border-radius:12px 12px 0 0;border:4px solid #7a170f">
      <p style="margin:0 0 8px;font-size:26px;font-weight:900;letter-spacing:.02em">${isTest ? "🧪 PRUEBA · ALERTA ROJA" : "🚨 ALERTA ROJA VISIBLE 🚨"}</p>
      <h2 style="margin:0;font-size:22px">${escapeHtml(subject)}</h2><p style="margin:10px 0 0;font-size:16px"><strong>Referencia:</strong> ${escapeHtml(reference)}</p>
    </div>
    <div style="border:4px solid #b42318;border-top:0;padding:18px 20px;border-radius:0 0 12px 12px">
      ${statusNotice}
      ${section("Origen", originRows)}${section("Paciente", patientRows)}
      <h3 style="margin:22px 0 6px;color:#8f1d14">Causas observadas</h3>${causesHtml}
      ${data.otherEmergency ? `<p><strong>Descripción adicional:</strong> ${escapeHtml(data.otherEmergency)}</p>` : ""}
      ${section("Condición observada", clinicalRows)}${section("Traslado urgente y acciones", transferRows)}
      <div style="margin-top:22px;background:#fff0f0;border:2px solid #b42318;border-radius:9px;padding:14px">
        <h3 style="margin:0 0 6px;color:#8f1d14">Contacto que activó la alerta</h3>
        <p style="margin:0 0 8px;font-weight:700">Utilice estos datos para solicitar más información y realizar coordinaciones.</p>
        <table style="border-collapse:collapse;width:100%">${activatorRows}</table>
      </div>
      <p style="margin:26px 0;text-align:center"><a href="${appUrl}" style="display:inline-block;background:#b42318;color:#fff;padding:15px 24px;border:3px solid #7a170f;border-radius:9px;text-decoration:none;font-size:18px;font-weight:900">🚨 ABRIR SIRRO CENTRAL</a></p>
      <p style="text-align:center;font-size:13px">Enlace directo: <a href="${appUrl}" style="color:#8f1d14;font-weight:700">${appUrl}</a></p>
      <p style="color:#607a74;font-size:12px">Información confidencial para destinatarios autorizados. No reenvíe fuera del equipo responsable.</p>
      <p style="color:#607a74;font-size:12px"><strong>Mensaje automático de Alerta Materna Olancho. No responda este correo.</strong></p>
    </div>
  </div>`;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Método no permitido", { status: 405 });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let internalCron = false;
  const cronToken = req.headers.get("x-sirro-maternal-cron") ?? "";
  if (cronToken) {
    const validation = await admin.rpc("sirro_validar_token_cron_alerta_materna", { p_token: cronToken });
    internalCron = validation.error === null && validation.data === true;
  }
  const auth = req.headers.get("Authorization") ?? "";
  const internalService = auth === `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "__missing__"}`;
  if (!internalCron && !internalService) {
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: auth } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return new Response(JSON.stringify({ error: "No autorizado" }), { status: 401, headers: jsonHeaders });
  }

  const resendKey = Deno.env.get("RESEND_API_KEY");
  const from = urgentFrom(Deno.env.get("SIRRO_MATERNAL_EMAIL_FROM"));
  if (!resendKey) return new Response(JSON.stringify({ error: "Servicio de correo pendiente de configuración" }), { status: 503, headers: jsonHeaders });
  const { data: jobs, error } = await admin.rpc("sirro_reclamar_alertas_maternas_email", { p_limite: 25 });
  if (error) return new Response(JSON.stringify({ error: "No se pudo procesar la cola materna" }), { status: 500, headers: jsonHeaders });

  let sent = 0;
  const eventCache = new Map<string, Record<string, unknown>>();
  for (const job of jobs ?? []) {
    const queuedSubject = String(job.asunto ?? "Alerta Materna").replace(/[\r\n]+/g, " ").slice(0, 160);
    let alertData: Record<string, unknown> = {};
    if (job.evento_id) {
      if (eventCache.has(job.evento_id)) alertData = eventCache.get(job.evento_id)!;
      else {
        alertData = await loadAlertData(admin, job.evento_id);
        if (Object.keys(alertData).length > 0) eventCache.set(job.evento_id, alertData);
      }
    }
    const isTest = alertData.testMode === true || queuedSubject.includes("[PRUEBA]");
    if (!isTest && (!job.evento_id || Object.keys(alertData).length === 0)) {
      await admin.rpc("sirro_resultado_alerta_materna_email", {
        p_id: job.id,
        p_enviado: false,
        p_error: "Datos completos de la alerta aún no disponibles; se reintentará.",
      });
      continue;
    }
    const level = String(alertData.alertLevel ?? "ROJO").toUpperCase();
    const subject = isTest
      ? `[PRUEBA] 🔴 ALERTA ROJA MATERNA · ${job.codigo_referencia}`
      : level === "ROJO"
      ? `🔴🚨 ALERTA ROJA MATERNA · ${job.codigo_referencia}`
      : `🚨 ALERTA MATERNA NIVEL ${level} · ${job.codigo_referencia}`;
    const html = renderAlert(subject, String(job.codigo_referencia ?? ""), alertData, isTest);
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${resendKey}`, "Idempotency-Key": `sirro-maternal-${job.id}` },
        body: JSON.stringify({
          from,
          to: [job.destinatario],
          subject,
          html,
          headers: isTest
            ? { "X-Entity-Ref-ID": `sirro-maternal-${job.id}` }
            : {
              "X-Priority": "1",
              "Priority": "urgent",
              "Importance": "high",
              "X-Entity-Ref-ID": `sirro-maternal-${job.id}`,
            },
        }),
      });
      if (!response.ok) throw new Error(`Proveedor de correo: ${response.status} - ${(await response.text()).slice(0, 200)}`);
      await admin.rpc("sirro_resultado_alerta_materna_email", { p_id: job.id, p_enviado: true, p_error: null });
      sent++;
    } catch (error) {
      await admin.rpc("sirro_resultado_alerta_materna_email", {
        p_id: job.id, p_enviado: false, p_error: error instanceof Error ? error.message : "Error de envío",
      });
    }
  }
  return new Response(JSON.stringify({ processed: jobs?.length ?? 0, sent }), { headers: jsonHeaders });
});
