# Bloodwork Wizard

Web-App zum Einlesen von Laborberichten (z. B. großes Blutbild). Sie stellt die Werte über mehrere Berichte hinweg in Beziehung und zeigt Verlaufskurven.

## Funktionen

- **Einlesen**: digitale PDFs (Textebene), gescannte PDFs und Fotos.
  - Die Texterkennung läuft lokal im Browser mit **Tesseract.js** (Deutsch). Die OCR-Dateien liefert die App selbst aus, es wird kein CDN angefragt.
  - Danach strukturiert **Claude Haiku** die Werte (Supabase Edge Function `extract-lab-report`), wahlweise mit Seitenbildern zur Korrektur von OCR-Fehlern.
  - Ist die KI ausgeschaltet oder schlägt sie fehl, liest ein lokaler Parser die Werte aus dem OCR-Text.
  - Vor dem Speichern prüft man alles in einer **Prüfmaske**.
- **Zuordnung**: Ein Katalog mit ca. 80 Parametern samt Synonymen und Einheitenumrechnung (g/dl ↔ mmol/l, /nl ↔ G/l usw.) vereinheitlicht die Werte verschiedener Labore. Manuelle Zuordnungen merkt sich die App pro Nutzer.
- **Übersicht**: Matrix aller Werte über alle Berichte mit Markierung außerhalb des Referenzbereichs.
- **Verläufe**: Einzeldiagramme mit Referenzband und Trend pro Jahr. Mehrere Werte lassen sich gemeinsam als Lage im Referenzbereich oder als Änderung zum Ausgangswert darstellen.
- **Abgeleitete Kennzahlen**: NLR, PLR, SII, Mentzer-Index, De-Ritis-Quotient, LDL/HDL, Chol/HDL, Non-HDL, TG/HDL, HOMA-IR, Transferrinsättigung, albuminkorrigiertes Calcium, eGFR (CKD-EPI 2021).
- **Zusammenhänge**: Korrelationsmatrix (Pearson) mit Streudiagramm und Regressionsgerade.
- **Startseite „Auf einen Blick“**: deutliche Veränderungen, dauerhaft auffällige Werte, Trends Richtung Grenze, Zielstatus.
- **Ereignisse** (Medikamente, Nahrungsergänzung, Infekte …) als Markierungen in den Verlaufskurven.
- **Persönliche Zielwerte** zusätzlich zum Laborreferenzbereich.
- **Erklärungen** zu allen Katalog-Parametern.
- **KI-Zusammenfassung** pro Bericht (Claude Opus 5.5, Edge Function `summarize-report`) mit Fragen für das Arztgespräch.
- **Arzt-Export** als druckoptimierte Seite (PDF über den Browser) und CSV.
- **Vorwerte** aus den „Vorwert vom“-Spalten werden als historische Messpunkte übernommen.
- **Originaldateien** optional privat in Supabase Storage (`report-files`).
- **Jahresfilter** (Mehrfachauswahl) für alle Auswertungen.
- **Mehrere Nutzer** mit Login (Supabase Auth). Row Level Security trennt die Daten der Nutzer. Da die Logins mit anderen Apps im selben Supabase-Projekt geteilt werden, braucht es zusätzlich eine **Freischaltung** (`bw_members`); Anfragen gibt ein Admin im Profil frei.

## Stack

React 19, Vite, TypeScript, Tailwind CSS 4, Recharts, Tesseract.js, pdf.js, Supabase (Postgres, Auth, Edge Functions).

## Einrichtung

```bash
npm install
cp .env.example .env.local   # Publishable Key eintragen
npm run dev
```

Umgebungsvariablen (auch auf Vercel):

| Variable | Wert |
|---|---|
| `VITE_SUPABASE_URL` | `https://lrfpotdqfqefkmmzmzfe.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable Key aus dem Supabase-Dashboard |

Secrets der Edge Function (Supabase Dashboard → Edge Functions → Secrets):

| Secret | Bedeutung |
|---|---|
| `ANTHROPIC_API_KEY` | API-Key für Claude Haiku (erforderlich) |
| `EXTRACTION_DAILY_LIMIT` | optional, KI-Auswertungen pro Nutzer und 24 h (Standard 60) |
| `SUMMARY_DAILY_LIMIT` | optional, KI-Zusammenfassungen pro Nutzer und 24 h (Standard 30) |

## Datenbank

Die Migrationen liegen in `supabase/migrations/`:

- `profiles`: Geschlecht und Geburtsdatum für Standard-Referenzbereiche und eGFR
- `analytes`: globaler Parameterkatalog, nur lesbar
- `user_analyte_aliases`: gelernte Zuordnungen
- `lab_reports`, `lab_values`: Berichte und Einzelwerte (Original- und kanonische Einheit)
- `extraction_log`: Protokoll der KI-Nutzung für das Rate-Limit (`kind`: extract / summary)
- `lab_events`, `user_targets`, `report_summaries`: Ereignisse, Zielwerte, KI-Zusammenfassungen
- `bw_members`, `bw_access_requests`: Freischaltung für diese App

## Hinweis

Keine Medizinprodukt-Software und keine medizinische Beratung. Referenzbereiche hängen von Labor und Methode ab, maßgeblich ist der Befund des Labors.
