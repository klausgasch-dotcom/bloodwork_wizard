// Supabase Edge Function: extract structured lab values from OCR text (and optionally page images) with Claude Haiku.
// Requires the secret ANTHROPIC_API_KEY (Supabase Dashboard -> Edge Functions -> Secrets).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@1.16.0";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk@1.16.0/helpers/zod";
import { z } from "npm:zod@4.1.12";

const MODEL = "claude-haiku-5-5";
const DAILY_LIMIT = Number(Deno.env.get("EXTRACTION_DAILY_LIMIT") ?? "60");
const MAX_IMAGES = 24;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const LabValue = z.object({
  name: z.string().describe("Parameter name exactly as printed on the report"),
  code: z.string().nullable().describe("Matching catalog code from the list, or null if none fits"),
  value: z.number().nullable().describe("Numeric result (decimal point, not comma). null for purely qualitative results"),
  comparator: z.enum(["<", ">", "<=", ">="]).nullable().describe("Set when the result is printed like '<0.5' or '>90'"),
  value_text: z.string().nullable().describe("Qualitative result such as 'negativ', 'positiv', 'n.b.'; otherwise null"),
  unit: z.string().nullable().describe("Unit as printed, e.g. 'g/dl', '/nl', '%'"),
  ref_low: z.number().nullable().describe("Lower bound of the printed reference range"),
  ref_high: z.number().nullable().describe("Upper bound of the printed reference range"),
  ref_text: z.string().nullable().describe("Reference range as printed, e.g. '4.0 - 10.0' or '< 5'"),
  flag: z.enum(["H", "L", "HH", "LL", "A"]).nullable().describe("Abnormal flag printed or implied by markers like '+', '-', '*', 'H', 'L', arrows"),
  previous: z.array(z.object({
    date: z.string().nullable().describe("Date of the previous measurement as YYYY-MM-DD, null if unreadable"),
    value: z.number().nullable(),
    comparator: z.enum(["<", ">", "<=", ">="]).nullable(),
    value_text: z.string().nullable(),
  })).describe("Previous values printed next to the result (column 'Vorwert' / 'Vorwert vom'); empty if none"),
});

const Extraction = z.object({
  report_date: z.string().nullable().describe("Sampling date (Abnahme/Eingang), else report date, as YYYY-MM-DD"),
  lab_name: z.string().nullable().describe("Name of the laboratory or practice"),
  title: z.string().nullable().describe("Short title, e.g. 'Großes Blutbild, Leber, Lipide'"),
  values: z.array(LabValue),
  warnings: z.array(z.string()).describe("Problems such as unreadable passages, in German"),
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

type ImageInput = { media_type: "image/jpeg" | "image/png" | "image/webp"; data: string };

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

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await supabase
    .from("extraction_log")
    .select("id", { count: "exact", head: true })
    .eq("kind", "extract")
    .gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) {
    return json({ error: `Tageslimit von ${DAILY_LIMIT} KI-Auswertungen erreicht.` }, 429);
  }

  let body: { text?: string; images?: ImageInput[] };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Ungültige Anfrage" }, 400);
  }
  const text = (body.text ?? "").slice(0, 60000);
  const images = (body.images ?? []).slice(0, MAX_IMAGES);
  if (!text.trim() && images.length === 0) return json({ error: "Kein Inhalt übergeben" }, 400);

  const { data: analytes, error: catErr } = await supabase
    .from("analytes")
    .select("code,name,unit,synonyms")
    .order("sort_order");
  if (catErr) return json({ error: "Katalog konnte nicht geladen werden" }, 500);
  const catalog = analytes
    .map((a) => `${a.code}: ${a.name} [${a.unit || "-"}] (${(a.synonyms as string[]).slice(0, 6).join(", ")})`)
    .join("\n");

  const system = `Du extrahierst Laborwerte aus deutschsprachigen Laborberichten.
Gib jeden gemessenen Parameter genau einmal zurück, in der Reihenfolge des Berichts. Lasse Überschriften, Patientendaten, Kommentare, Bewertungstexte und Methodenhinweise weg.
Regeln:
- value ist immer das aktuelle Ergebnis (Spalte "Ergebnis"). Spalten wie "Vorwert" / "Vorwert vom" enthalten ältere Messungen mit eigenem Datum: diese gehören in previous des jeweiligen Parameters (es können mehrere sein), niemals in value und nie als eigener Eintrag. Datum unlesbar -> date null. Vorwerte haben dieselbe Einheit wie das aktuelle Ergebnis.
- Methodenkürzel hinter dem Namen (z. B. FCM, IMP, PHO, RECH, ENZ, ISE, JAF, HPLC, ELPH, CMIA, CLIA) und Laborcodes (z. B. "3587.H1", "4138") gehören nicht zum Namen.
- Herstellerangaben in Klammern (z. B. "(Abbott)", "(Diasorin)") weglassen; fachliche Zusätze wie "(homogen)", "(IFCC)", "(25-OH)" behalten.
- Zeilen, die nur "absolut" heißen, gehören zum Parameter darüber: Name "<Parameter> absolut" (z. B. "α1-Globulin absolut").
- Handschriftliche Notizen, Häkchen und Markierungen ignorieren.
- Zeilen ohne Ergebnis (z. B. "Material fehlt") weglassen.
- Die Bilder können überlappende Ausschnitte derselben Seite sein: doppelt sichtbare Zeilen nur einmal ausgeben.
- Manche Labore drucken auffällige Zeilen sehr hell; auch schwach sichtbare Zeilen sorgfältig lesen. Ein "+" oder "↑" vor dem Ergebnis bedeutet erhöht (flag H), "-" oder "↓" erniedrigt (flag L).
- report_date ist das Entnahmedatum. Enthält der Upload mehrere Befunde mit unterschiedlichen Entnahmedaten, nimm das häufigste und erwähne die Abweichung in warnings.
- Dezimalkomma in Dezimalpunkt umwandeln. Tausenderpunkte entfernen.
- Wenn ein Parameter relativ (%) UND absolut angegeben ist, gib beide als getrennte Einträge zurück.
- Ordne jedem Parameter den passenden Code aus dem Katalog zu. Bei relativen Werten (%) die *_P-Codes, bei absoluten Zellzahlen die *_A-Codes verwenden. Wenn nichts passt: code = null.
- Referenzbereiche: "4,0 - 10,0" -> ref_low 4.0, ref_high 10.0; "< 5" -> ref_high 5, ref_low null; "> 40" -> ref_low 40.
- Mehrere oder bedingte Referenzbereiche (z. B. tageszeitabhängig, Raucher/Nichtraucher): ref_low/ref_high nur setzen, wenn eindeutig; sonst nur ref_text.
- Einheiten exakt wie gedruckt übernehmen (z. B. "/µl", "/nl", "mmol/molHb"); nicht umrechnen.
- Ergebnisse wie "<0,5" -> value 0.5, comparator "<".
- Erfinde keine Werte. Wenn OCR-Text und Bild sich widersprechen, gilt das Bild.
- Personenbezogene Daten (Name, Geburtsdatum, Adresse) niemals ausgeben.

Katalog:
${catalog}`;

  const content: Anthropic.ContentBlockParam[] = [];
  for (const img of images) {
    content.push({ type: "image", source: { type: "base64", media_type: img.media_type, data: img.data } });
  }
  content.push({
    type: "text",
    text: text.trim()
      ? `OCR-Text des Berichts (kann Erkennungsfehler enthalten):\n<ocr>\n${text}\n</ocr>`
      : "Lies die Werte aus den Bildern des Laborberichts.",
  });

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ error: "ANTHROPIC_API_KEY ist nicht als Secret hinterlegt" }, 500);
  const client = new Anthropic({ apiKey });

  try {
    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content }],
      output_config: { effort: "medium", format: zodOutputFormat(Extraction) },
    });

    if (response.stop_reason === "refusal") {
      return json({ error: "Die KI hat die Auswertung abgelehnt." }, 422);
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      return json({ error: "Die KI-Antwort war unvollständig. Bitte Bericht in kleineren Teilen hochladen." }, 422);
    }

    await supabase.from("extraction_log").insert({
      user_id: userData.user.id,
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
      image_count: images.length,
    });

    return json({ ...response.parsed_output, model: MODEL });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return json({ error: "KI-Dienst ausgelastet, bitte später erneut versuchen." }, 429);
    if (err instanceof Anthropic.AuthenticationError) return json({ error: "Anthropic-API-Key ungültig." }, 500);
    if (err instanceof Anthropic.BadRequestError) return json({ error: `Anfrage abgelehnt: ${err.message}` }, 400);
    if (err instanceof Anthropic.APIError) return json({ error: `KI-Fehler (${err.status})` }, 502);
    console.error(err);
    return json({ error: "Unerwarteter Fehler bei der Extraktion" }, 500);
  }
});
