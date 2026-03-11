import Anthropic from "@anthropic-ai/sdk";
import express from "express";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`LinkedIn Ads Generator läuft auf http://localhost:${PORT}`);
  console.log(`ANTHROPIC_API_KEY: ${process.env.ANTHROPIC_API_KEY ? "gesetzt ✓" : "FEHLT ✗"}`);
});
