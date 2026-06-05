import { parseModelJson, sheetSchema, normalizeSheet, validateSheet } from "./sheet-contract.mjs";

const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

export class ProviderError extends Error {
  constructor(message, { status = 500, detail = "" } = {}) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
    this.detail = detail;
  }
}

export async function generateSheetFromYouTube({ apiKey, model, sourceUrl }) {
  const response = await fetch(`${GEMINI_ENDPOINT}/${model}:generateContent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey
    },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            {
              file_data: {
                file_uri: sourceUrl
              }
            },
            {
              text: buildExtractionPrompt(sourceUrl)
            }
          ]
        }
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: sheetSchema,
        thinkingConfig: {
          thinkingLevel: "low"
        },
        maxOutputTokens: 1800,
        temperature: 0.2
      }
    })
  });

  const payload = await readJson(response);
  if (!response.ok) {
    throw toProviderError(response, payload);
  }

  const text = extractGeneratedText(payload);
  const parsed = parseModelJson(text);
  const sheet = normalizeSheet(parsed, sourceUrl);
  validateSheet(sheet);
  return sheet;
}

function buildExtractionPrompt(sourceUrl) {
  return [
    "Create a concise visual cheat-sheet extraction from the attached YouTube lecture.",
    "",
    "Return only JSON matching the supplied schema.",
    "Optimize for a one-page poster someone would actually save or share, not lecture notes.",
    "Prefer load-bearing ideas over trivia, chronology, or name-dropping.",
    "Use plain language, concrete nouns, and short sentences.",
    "",
    "Copy budget:",
    "- title: maximum 7 words.",
    "- subtitle: 10 to 14 words.",
    "- core_takeaway: one sentence, maximum 24 words.",
    "- key_ideas: exactly 5 ideas; label maximum 3 words; summary one sentence, maximum 14 words.",
    "- analogy: title maximum 4 words; explanation maximum 35 words.",
    "- diagram: 3 to 5 nodes when useful; node labels maximum 3 words; edge labels maximum 3 words.",
    "",
    "Do not include timestamps, section narration, or speaker biography.",
    "Avoid code/package names unless they are central to the lecture's actual lesson.",
    "The analogy must explain the central idea, not decorate it.",
    "Use diagram.type='process' only when the lecture explains a sequence.",
    "Use diagram.type='concept' only when the lecture explains a layered concept or causal relationship.",
    "For process or concept diagrams, every edge must connect exact node strings from diagram.nodes.",
    "Use diagram.type='none' with empty nodes and edges when no useful diagram fits.",
    "",
    `Source URL: ${sourceUrl}`
  ].join("\n");
}

function extractGeneratedText(payload) {
  const text = payload?.candidates?.[0]?.content?.parts
    ?.filter((part) => typeof part.text === "string" && part.thought !== true)
    ?.map((part) => part.text)
    ?.join("\n");

  if (text) return text;
  throw new ProviderError("Gemini returned no text output.", { status: 502 });
}

async function readJson(response) {
  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function toProviderError(response, payload) {
  const detail = sanitizeProviderDetail(
    payload?.error?.message || payload?.message || response.statusText
  );

  return new ProviderError(publicErrorMessage(response.status, detail), {
    status: providerStatusToHttpStatus(response.status),
    detail
  });
}

function publicErrorMessage(providerStatus, detail) {
  const lower = detail.toLowerCase();

  if (providerStatus === 401 || providerStatus === 403) {
    return "Gemini rejected the API key or project permissions.";
  }

  if (
    lower.includes("token count exceeds") ||
    lower.includes("maximum number of tokens") ||
    lower.includes("too many tokens")
  ) {
    return "This video is too long for Gemini to process. Try a shorter public YouTube video.";
  }

  if (
    providerStatus === 400 ||
    lower.includes("video") ||
    lower.includes("youtube") ||
    lower.includes("uri")
  ) {
    return "Gemini could not generate from this YouTube URL. Try a shorter public video or another public lecture.";
  }

  if (providerStatus === 429) {
    return "Gemini rate limit hit. Try again in a minute.";
  }

  return "Gemini could not generate this sheet.";
}

function providerStatusToHttpStatus(status) {
  if (status === 401 || status === 403) return 502;
  if (status === 429) return 429;
  return 502;
}

function sanitizeProviderDetail(value) {
  const text = String(value || "").trim();
  if (!text) return "Unknown Gemini error.";

  return text
    .replace(/api_key:[A-Za-z0-9._-]+/gi, "api_key:[redacted]")
    .replace(/key=[A-Za-z0-9._-]+/gi, "key=[redacted]");
}
