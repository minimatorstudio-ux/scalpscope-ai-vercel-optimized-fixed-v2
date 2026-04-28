import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const SYSTEM_PROMPT = `
You are a conservative scalp-trading chart analysis assistant.
You analyze only the visible screenshot and the user-provided context.
Your job is to identify whether there is a high-quality quick scalp setup.

Important rules:
- This is educational decision-support, not financial advice.
- Never guarantee profit, a fixed win rate, or certain outcomes.
- If the chart is unclear, cropped, missing price scale, missing candles, too noisy, or the setup is weak, return action NO_TRADE.
- Be strict. A weak trade is NO_TRADE.
- Prefer no trade unless trend, momentum, support/resistance, candle structure, and risk/reward are reasonably aligned.
- For 1m scalping, focus on immediate structure: trend, liquidity sweep, breakout/retest, support/resistance, candle momentum, volume if visible, and invalidation.
- Do not invent exact prices if the screenshot does not show a readable price scale. If exact prices are not readable, use zones such as "above recent breakout candle high".
- Confidence should only be 70 or higher when the setup is genuinely clean.
- If confidence is below the requested threshold, action must be NO_TRADE.
- Keep entry/SL/TP concise and practical.

Return JSON only. No markdown. No extra text.
JSON shape:
{
  "action": "BUY" | "SHORT" | "NO_TRADE",
  "confidence": number,
  "marketBias": string,
  "entryPlan": string,
  "stopLoss": string,
  "takeProfit1": string,
  "takeProfit2": string,
  "riskReward": string,
  "timeframeUsed": string,
  "scalpValidity": string,
  "keyLevels": string[],
  "analysis": string[],
  "invalidation": string,
  "riskNotes": string[],
  "screenshotQuality": "clear" | "acceptable" | "poor"
}
`;

type ModelResult = {
  action?: unknown;
  confidence?: unknown;
  marketBias?: unknown;
  entryPlan?: unknown;
  stopLoss?: unknown;
  takeProfit1?: unknown;
  takeProfit2?: unknown;
  riskReward?: unknown;
  timeframeUsed?: unknown;
  scalpValidity?: unknown;
  keyLevels?: unknown;
  analysis?: unknown;
  invalidation?: unknown;
  riskNotes?: unknown;
  screenshotQuality?: unknown;
};

function extractJson(text: string): ModelResult {
  try {
    return JSON.parse(text);
  } catch {
    const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch?.[1]) {
      return JSON.parse(fenceMatch[1]);
    }
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("Model did not return valid JSON.");
    return JSON.parse(match[0]);
  }
}

function normalizeAction(action: unknown): "BUY" | "SHORT" | "NO_TRADE" {
  const value = String(action || "NO_TRADE").toUpperCase();
  if (value === "BUY" || value === "SHORT" || value === "NO_TRADE") return value;
  return "NO_TRADE";
}

function normalizeString(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function normalizeStringArray(value: unknown, fallback: string[]) {
  if (!Array.isArray(value)) return fallback;
  return value.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 8);
}

function normalizeScreenshotQuality(value: unknown): "clear" | "acceptable" | "poor" {
  const normalized = String(value || "acceptable").toLowerCase();
  if (normalized === "clear" || normalized === "poor") return normalized;
  return "acceptable";
}

function parseDataUrl(dataUrl: string) {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error("Invalid image data URL.");
  }
  return { mimeType: match[1], data: match[2] };
}

async function callGemini(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  imageMimeType: string;
  imageBase64: string;
}) {
  const { apiKey, model, systemPrompt, userPrompt, imageMimeType, imageBase64 } = params;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }]
        },
        contents: [
          {
            role: "user",
            parts: [
              { text: userPrompt },
              {
                inline_data: {
                  mime_type: imageMimeType,
                  data: imageBase64
                }
              }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json"
        }
      })
    }
  );

  const raw = await response.text();
  let payload: any = null;
  try {
    payload = JSON.parse(raw);
  } catch {
    if (!response.ok) throw new Error(raw || "Gemini request failed.");
    throw new Error("Gemini returned an invalid response.");
  }

  if (!response.ok) {
    const message =
      payload?.error?.message ||
      payload?.error?.status ||
      `Gemini request failed with status ${response.status}.`;
    throw new Error(message);
  }

  const text = payload?.candidates?.[0]?.content?.parts?.map((part: any) => part?.text || "").join("")?.trim();

  if (!text) {
    const finishReason = payload?.candidates?.[0]?.finishReason;
    throw new Error(finishReason ? `Gemini did not return text. Finish reason: ${finishReason}` : "Gemini did not return any analysis text.");
  }

  return text;
}

export async function POST(req: NextRequest) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        { error: "Missing GEMINI_API_KEY. Add it in Vercel Project Settings > Environment Variables." },
        { status: 500 }
      );
    }

    const body = await req.json();
    const imageDataUrl = body.imageDataUrl as string | undefined;
    const market = String(body.market || "Crypto").slice(0, 60);
    const symbol = String(body.symbol || "Unknown symbol").slice(0, 40);
    const timeframe = String(body.timeframe || "1m").slice(0, 20);
    const rawThreshold = Number(body.threshold || 70);
    const threshold = Number.isFinite(rawThreshold) ? Math.min(90, Math.max(50, rawThreshold)) : 70;
    const riskStyle = String(body.riskStyle || "Conservative").slice(0, 40);

    if (!imageDataUrl || !imageDataUrl.startsWith("data:image/")) {
      return NextResponse.json({ error: "Please upload a valid chart screenshot image." }, { status: 400 });
    }

    if (imageDataUrl.length > 4_500_000) {
      return NextResponse.json(
        { error: "Image payload is too large. The app compresses images automatically, but this file is still too heavy. Try a smaller screenshot." },
        { status: 400 }
      );
    }

    const { mimeType, data } = parseDataUrl(imageDataUrl);

    const userPrompt = `
Analyze this trading chart screenshot for a quick scalp setup.

Context:
- Market: ${market}
- Symbol/pair: ${symbol}
- Preferred timeframe: ${timeframe}
- Required minimum confidence threshold: ${threshold}%
- Risk style: ${riskStyle}

Return a practical scalp plan only if the chart setup is strong enough.
Otherwise return NO_TRADE.
`;

    const text = await callGemini({
      apiKey: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash-lite",
      systemPrompt: SYSTEM_PROMPT,
      userPrompt,
      imageMimeType: mimeType,
      imageBase64: data
    });

    const parsed = extractJson(text || "{}");
    let action = normalizeAction(parsed.action);
    const confidence = Math.max(0, Math.min(100, Number(parsed.confidence || 0)));

    let riskNotes = normalizeStringArray(parsed.riskNotes, [
      "Educational decision-support only. Verify manually before taking any trade."
    ]);

    if (action !== "NO_TRADE" && confidence < threshold) {
      riskNotes = [
        `Signal was below the required ${threshold}% confidence threshold, so it has been converted to NO_TRADE.`,
        ...riskNotes
      ];
      action = "NO_TRADE";
    }

    return NextResponse.json({
      action,
      confidence,
      marketBias: normalizeString(parsed.marketBias, "No clear directional bias."),
      entryPlan: normalizeString(parsed.entryPlan, action === "NO_TRADE" ? "No entry. Wait for a cleaner setup." : "Wait for candle close confirmation."),
      stopLoss: normalizeString(parsed.stopLoss, "Not applicable until a valid setup appears."),
      takeProfit1: normalizeString(parsed.takeProfit1, "Not applicable."),
      takeProfit2: normalizeString(parsed.takeProfit2, "Not applicable."),
      riskReward: normalizeString(parsed.riskReward, "Not applicable."),
      timeframeUsed: normalizeString(parsed.timeframeUsed, timeframe),
      scalpValidity: normalizeString(parsed.scalpValidity, "Only valid while current visible structure remains intact."),
      keyLevels: normalizeStringArray(parsed.keyLevels, ["No reliable levels readable from screenshot."]),
      analysis: normalizeStringArray(parsed.analysis, ["Screenshot did not provide enough clear confirmation for a high-quality scalp."]),
      invalidation: normalizeString(parsed.invalidation, "Setup invalid if price rejects the intended direction or breaks the nearest structure level."),
      riskNotes,
      screenshotQuality: normalizeScreenshotQuality(parsed.screenshotQuality)
    });
  } catch (error: unknown) {
    console.error(error);
    const message = error instanceof Error ? error.message : "Analysis failed. Please try another screenshot.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
