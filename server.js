import Anthropic from "@anthropic-ai/sdk";
import express from "express";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { publishMetaAd, CAMPAIGN_OBJECTIVES, CTA_TYPES, TARGETING_PRESETS } from "./meta-ads-api.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const client = new Anthropic();

app.use(express.json());
app.use(express.static(join(__dirname, "public")));

app.post("/api/generate-ads", async (req, res) => {
  const { product, audience, usp, goal, tone } = req.body;

  if (!product || !audience || !usp || !goal || !tone) {
    return res.status(400).json({ error: "Alle Felder sind erforderlich." });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const systemPrompt = `Du bist ein erfahrener LinkedIn-Ads-Experte und Performance-Marketer mit über 10 Jahren Erfahrung in B2B-Kampagnen.
Du erstellst LinkedIn-Anzeigen, die maximale Performance erzielen – hohe CTR, relevante Impressionen und messbare Conversions.

Regeln für LinkedIn Ads:
- Einleitungstext (Intro Text): max. 150 Zeichen für mobile Ansicht, max. 600 Zeichen gesamt
- Überschrift (Headline): max. 70 Zeichen
- Beschreibung (Description): max. 100 Zeichen
- CTA: klar, handlungsorientiert, ein Verb
- Hook in den ersten 2 Zeilen: Problem, Zahl oder Frage
- Immer auf die Zielgruppe und das Kampagnenziel ausgerichtet
- Kein Clickbait, aber maximale Relevanz

Antworte AUSSCHLIESSLICH im folgenden JSON-Format, ohne zusätzlichen Text davor oder danach:
{
  "ads": [
    {
      "id": 1,
      "variant": "Problem/Solution",
      "intro": "...",
      "headline": "...",
      "description": "...",
      "cta": "...",
      "rationale": "..."
    },
    {
      "id": 2,
      "variant": "Social Proof",
      "intro": "...",
      "headline": "...",
      "description": "...",
      "cta": "...",
      "rationale": "..."
    },
    {
      "id": 3,
      "variant": "Curiosity/Benefit",
      "intro": "...",
      "headline": "...",
      "description": "...",
      "cta": "...",
      "rationale": "..."
    }
  ]
}`;

  const userPrompt = `Erstelle 3 hochperformante LinkedIn-Ads basierend auf diesen Angaben:

**Produkt/Dienstleistung:** ${product}
**Zielgruppe:** ${audience}
**USP / Hauptbotschaft:** ${usp}
**Kampagnenziel:** ${goal}
**Gewünschter Ton:** ${tone}

Erstelle genau 3 Anzeigen-Varianten:
1. Problem/Solution – startet mit dem Schmerzpunkt der Zielgruppe
2. Social Proof – nutzt Glaubwürdigkeit und Beweis
3. Curiosity/Benefit – weckt Neugier und hebt den Nutzen hervor

Jede Ad muss auf Deutsch sein (außer der Nutzer hat etwas anderes angegeben) und perfekt auf Zielgruppe und Kampagnenziel abgestimmt sein.`;

  try {
    const stream = client.messages.stream({
      model: "claude-opus-4-6",
      max_tokens: 4096,
      thinking: { type: "adaptive" },
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    });

    let buffer = "";

    stream.on("text", (delta) => {
      buffer += delta;
      res.write(`data: ${JSON.stringify({ type: "delta", text: delta })}\n\n`);
    });

    stream.on("finalMessage", () => {
      res.write(`data: ${JSON.stringify({ type: "done", fullText: buffer })}\n\n`);
      res.end();
    });

    stream.on("error", (err) => {
      console.error("Stream error:", err);
      res.write(`data: ${JSON.stringify({ type: "error", message: err.message })}\n\n`);
      res.end();
    });
  } catch (err) {
    console.error("API error:", err);
    res.write(`data: ${JSON.stringify({ type: "error", message: "API-Fehler: " + err.message })}\n\n`);
    res.end();
  }
});

// ─── Meta Ads API ────────────────────────────────────────────────────────────

/**
 * GET /api/meta-ads/config
 * Gibt verfügbare Optionen zurück (Objectives, CTAs, Targeting-Presets)
 */
app.get("/api/meta-ads/config", (req, res) => {
  res.json({
    objectives: CAMPAIGN_OBJECTIVES,
    cta_types: CTA_TYPES,
    targeting_presets: TARGETING_PRESETS,
    optimization_goals: [
      "REACH",
      "IMPRESSIONS",
      "LINK_CLICKS",
      "LANDING_PAGE_VIEWS",
      "CONVERSIONS",
      "LEAD_GENERATION",
      "POST_ENGAGEMENT",
      "PAGE_LIKES",
      "VIDEO_VIEWS",
    ],
    billing_events: ["IMPRESSIONS", "LINK_CLICKS"],
  });
});

/**
 * POST /api/meta-ads/publish
 * Erstellt eine vollständige Meta Ad Kampagne (Campaign → Ad Set → Creative → Ad)
 *
 * Body (JSON):
 * {
 *   "access_token": "EAABsbCS...",       // Meta API Access Token
 *   "ad_account_id": "act_123456789",    // Ad Account ID (mit "act_" Prefix)
 *   "page_id": "123456789",              // Facebook Page ID
 *
 *   "campaign_name": "Meine Kampagne",
 *   "campaign_objective": "TRAFFIC",     // AWARENESS|TRAFFIC|ENGAGEMENT|LEADS|APP_PROMOTION|SALES
 *   "special_ad_categories": [],         // [] wenn keine Sonderkategorie
 *
 *   "ad_set_name": "Mein Ad Set",
 *   "budget_type": "daily",              // "daily" oder "lifetime"
 *   "budget_amount": 1000,              // in Cent (1000 = 10,00 EUR)
 *   "start_time": "2024-01-15T10:00:00+0100",
 *   "end_time": "2024-02-15T10:00:00+0100",  // optional
 *   "optimization_goal": "LINK_CLICKS",
 *   "billing_event": "IMPRESSIONS",
 *   "targeting": {                        // Meta Targeting Spec oder Preset-Name
 *     "geo_locations": { "countries": ["DE"] },
 *     "age_min": 18,
 *     "age_max": 65
 *   },
 *
 *   "creative_name": "Mein Creative",
 *   "image_base64": "...",              // Base64-Bild (ohne data:image/... Prefix)
 *   "image_name": "banner.jpg",
 *   "primary_text": "Dein Anzeigentext hier.",
 *   "headline": "Deine Überschrift",
 *   "description": "Kurze Beschreibung",  // optional
 *   "link_url": "https://example.com",
 *   "call_to_action_type": "LEARN_MORE",
 *   "instagram_actor_id": "123456789",   // optional
 *
 *   "ad_name": "Meine Ad",
 *   "ad_status": "PAUSED"               // "PAUSED" (sicher) oder "ACTIVE"
 * }
 */
app.post("/api/meta-ads/publish", async (req, res) => {
  const requiredFields = [
    "access_token",
    "ad_account_id",
    "page_id",
    "campaign_name",
    "campaign_objective",
    "ad_set_name",
    "budget_amount",
    "start_time",
    "optimization_goal",
    "creative_name",
    "image_base64",
    "primary_text",
    "headline",
    "link_url",
    "call_to_action_type",
    "ad_name",
  ];

  const missing = requiredFields.filter((f) => !req.body[f]);
  if (missing.length > 0) {
    return res.status(400).json({
      error: "Fehlende Pflichtfelder",
      missing_fields: missing,
    });
  }

  // Targeting: Preset-Name oder direktes Objekt
  let { targeting } = req.body;
  if (typeof targeting === "string") {
    targeting = TARGETING_PRESETS[targeting];
    if (!targeting) {
      return res.status(400).json({
        error: `Unbekanntes Targeting-Preset: "${req.body.targeting}". Verfügbar: ${Object.keys(TARGETING_PRESETS).join(", ")}`,
      });
    }
  }
  if (!targeting) {
    targeting = TARGETING_PRESETS.germany_all;
  }

  try {
    const result = await publishMetaAd({ ...req.body, targeting });
    res.json({
      success: true,
      message: "Meta Ad wurde erfolgreich erstellt!",
      data: result,
    });
  } catch (err) {
    console.error("[Meta Ads] Fehler:", err);
    res.status(500).json({
      success: false,
      error: err.message,
      meta_error: err.metaError || null,
    });
  }
});

// ─────────────────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Ads Generator läuft auf http://localhost:${PORT}`);
  console.log(`ANTHROPIC_API_KEY: ${process.env.ANTHROPIC_API_KEY ? "gesetzt ✓" : "FEHLT ✗"}`);
});
