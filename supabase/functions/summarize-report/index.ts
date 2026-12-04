// Supabase Edge Function: plain-language summary of one lab report compared with earlier values (Claude Opus 5.5).
// Requires the secret ANTHROPIC_API_KEY. Result is cached in public.report_summaries.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@1.16.0";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk@1.16.0/helpers/zod";
import { z } from "npm:zod@4.1.12";

const MODEL = "claude-opus-5-5";
const DAILY_LIMIT = Number(Deno.env.get("SUMMARY_DAILY_LIMIT") ?? "30");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const Summary = z.object({
  overview: z.string().describe("2-4 Sätze Gesamteindruck in einfacher Sprache"),
  highlights: z.array(z.object({
    parameter: z.string(),
    assessment: z.enum(["erhöht", "erniedrigt", "grenzwertig", "verbessert", "verschlechtert", "stabil auffällig"]),
    text: z.string().describe("1-2 Sätze: Einordnung, Verlauf, häufige harmlose und relevante Ursachen"),
  })).describe("Nur die wichtigsten 3-8 Punkte"),
  questions: z.array(z.string()).describe("3-6 konkrete Fragen für das Arztgespräch"),
  caveats: z.array(z.string()).describe("Hinweise zur Aussagekraft, z. B. nicht nüchtern, Methodenwechsel, Einzelwert"),
});

const fmtNum = (v: number | null) => (v == null ? "" : String(v));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Nicht angemeldet" }, 401);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return json({ error: "Nicht angemeldet" }, 401);
  const { data: isMember } = await supabase.rpc("bw_is_member");
  if (!isMember) return json({ error: "Kein Zugang zu Bloodwork Wizard" }, 403);

  let body: { report_id?: string };
  try { body = await req.json(); } catch { return json({ error: "Ungültige Anfrage" }, 400); }
  if (!body.report_id) return json({ error: "report_id fehlt" }, 400);

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await supabase.from("extraction_log").select("id", { count: "exact", head: true })
    .eq("kind", "summary").gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) return json({ error: `Tageslimit von ${DAILY_LIMIT} Zusammenfassungen erreicht.` }, 429);

  const { data: report } = await supabase.from("lab_reports").select("id,report_date,lab_name,title,notes").eq("id", body.report_id).maybeSingle();
  if (!report) return json({ error: "Bericht nicht gefunden" }, 404);

  const [{ data: analytes }, { data: values }, { data: profile }, { data: events }] = await Promise.all([
    supabase.from("analytes").select("code,name,unit"),
    supabase.from("lab_values").select("report_id,analyte_code,raw_name,value,value_text,comparator,unit,value_canonical,ref_low,ref_high,ref_text,flag"),
    supabase.from("profiles").select("sex,birth_date").eq("id", userData.user.id).maybeSingle(),
    supabase.from("lab_events").select("event_date,end_date,title,category,notes").lte("event_date", report.report_date).order("event_date"),
  ]);
  const { data: reports } = await supabase.from("lab_reports").select("id,report_date").lt("report_date", report.report_date).order("report_date");
  const names = new Map((analytes ?? []).map((a) => [a.code, a]));
  const dateOf = new Map((reports ?? []).map((r) => [r.id, r.report_date]));

  const current = (values ?? []).filter((v) => v.report_id === report.id);
  if (!current.length) return json({ error: "Der Bericht enthält keine Werte" }, 400);

  // up to 3 earlier values per analyte (canonical unit)
  const history = new Map<string, { date: string; value: number }[]>();
  for (const v of values ?? []) {
    const d = dateOf.get(v.report_id);
    if (!d || !v.analyte_code || v.value_canonical == null) continue;
    const list = history.get(v.analyte_code) ?? [];
    list.push({ date: d, value: Number(v.value_canonical) });
    history.set(v.analyte_code, list);
  }

  const lines = current.map((v) => {
    const a = v.analyte_code ? names.get(v.analyte_code) : undefined;
    const prev = v.analyte_code ? (history.get(v.analyte_code) ?? []).sort((x, y) => x.date.localeCompare(y.date)).slice(-3) : [];
    const ref = v.ref_text || [fmtNum(v.ref_low), fmtNum(v.ref_high)].filter(Boolean).join(" - ");
    const val = v.value != null ? `${v.comparator ?? ""}${v.value}` : (v.value_text ?? "");
    const prevTxt = prev.length ? ` | früher (in ${a?.unit || "gleicher Einheit"}): ${prev.map((p) => `${p.date}: ${p.value}`).join(", ")}` : "";
    return `- ${a?.name ?? v.raw_name}: ${val} ${v.unit ?? ""} (Ref. ${ref || "–"})${v.flag ? ` [${v.flag}]` : ""}${prevTxt}`;
  }).join("\n");

  const age = profile?.birth_date
    ? Math.floor((new Date(report.report_date).getTime() - new Date(profile.birth_date).getTime()) / (365.25 * 86400000))
    : null;
  const person = [profile?.sex === "f" ? "weiblich" : profile?.sex === "m" ? "männlich" : null, age != null ? `${age} Jahre` : null].filter(Boolean).join(", ");
  const recentEvents = (events ?? [])
    .filter((e) => !e.end_date || e.end_date >= new Date(new Date(report.report_date).getTime() - 2 * 365 * 86400000).toISOString().slice(0, 10))
    .map((e) => `- ${e.event_date}${e.end_date ? ` bis ${e.end_date}` : ""}: ${e.title} (${e.category})${e.notes ? ` – ${e.notes}` : ""}`)
    .join("\n");

  const system = `Du erklärst Laborbefunde für medizinische Laien auf Deutsch, sachlich und ruhig.
Du stellst keine Diagnosen und gibst keine Therapieempfehlungen. Du ordnest ein, zeigst Verläufe auf, nennst typische harmlose wie relevante Ursachen und formulierst gute Fragen für das Arztgespräch.
Berücksichtige: Referenzbereiche sind labor- und methodenabhängig; Einzelwerte knapp außerhalb sind oft unbedeutend; Verläufe sind aussagekräftiger als Einzelwerte; angegebene Ereignisse (z. B. Medikamente, Nahrungsergänzung, Infekte) können Werte erklären.
Bei deutlich auffälligen Werten weise klar darauf hin, dass sie ärztlich besprochen werden sollten. Erfinde keine Werte.`;
  const user = `Bericht vom ${report.report_date}${report.lab_name ? ` (${report.lab_name})` : ""}${report.notes ? `, Notiz: ${report.notes}` : ""}.
${person ? `Person: ${person}.` : ""}

Werte:
${lines}
${recentEvents ? `\nEreignisse:\n${recentEvents}` : ""}

Erstelle eine Zusammenfassung.`;

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ error: "ANTHROPIC_API_KEY ist nicht als Secret hinterlegt" }, 500);
  const client = new Anthropic({ apiKey });

  try {
    const format = zodOutputFormat(Summary);
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      messages: [{ role: "user", content: user }],
      output_config: { effort: "medium", format: { type: "json_schema", schema: format.schema } },
    } as never) as Anthropic.Beta.BetaMessage;

    if (response.stop_reason === "refusal") return json({ error: "Die KI hat die Zusammenfassung abgelehnt." }, 422);
    if (response.stop_reason === "max_tokens") return json({ error: "Die KI-Antwort war unvollständig." }, 422);
    const text = response.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
    const parsed = Summary.safeParse(JSON.parse(text));
    if (!parsed.success) return json({ error: "Antwort der KI konnte nicht gelesen werden." }, 502);

    await supabase.from("report_summaries").upsert({ report_id: report.id, user_id: userData.user.id, content: parsed.data, model: response.model, created_at: new Date().toISOString() });
    await supabase.from("extraction_log").insert({
      user_id: userData.user.id, kind: "summary",
      input_tokens: response.usage.input_tokens, output_tokens: response.usage.output_tokens,
    });
    return json({ content: parsed.data, model: response.model });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return json({ error: "KI-Dienst ausgelastet, bitte später erneut versuchen." }, 429);
    if (err instanceof Anthropic.AuthenticationError) return json({ error: "Anthropic-API-Key ungültig." }, 500);
    if (err instanceof Anthropic.BadRequestError) return json({ error: `Anfrage abgelehnt: ${err.message}` }, 400);
    if (err instanceof Anthropic.APIError) return json({ error: `KI-Fehler (${err.status})` }, 502);
    console.error(err);
    return json({ error: "Unerwarteter Fehler bei der Zusammenfassung" }, 500);
  }
});
