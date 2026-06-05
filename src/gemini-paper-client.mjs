import { ProviderError } from "./gemini-client.mjs";
import { parseModelJson } from "./sheet-contract.mjs";
import {
  normalizePaperSheet,
  paperSheetSchema,
  validatePaperSheet
} from "./paper-contract.mjs";

const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

export async function generateSheetFromPaper({ apiKey, model, paperSource }) {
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
          parts: buildParts(paperSource)
        }
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: paperSheetSchema,
        thinkingConfig: {
          thinkingLevel: "low"
        },
        maxOutputTokens: 2600,
        temperature: 0.2
      }
    })
  });

  const payload = await readJson(response);
  if (!response.ok) {
    throw toPaperProviderError(response, payload, paperSource);
  }

  const text = extractGeneratedText(payload);
  const parsed = parseModelJson(text);
  const sheet = normalizePaperSheet(parsed, paperSource);
  validatePaperSheet(sheet);
  return sheet;
}

function buildParts(paperSource) {
  const prompt = buildPaperPrompt(paperSource);

  if (paperSource.contentKind === "pdf") {
    return [
      {
        inline_data: {
          mime_type: "application/pdf",
          data: paperSource.pdf.data.toString("base64")
        }
      },
      { text: prompt }
    ];
  }

  return [{ text: prompt }];
}

function buildPaperPrompt(paperSource) {
  const metadata = [
    `Source URL: ${paperSource.canonicalUrl}`,
    `Source mode: ${paperSource.mode}`,
    `Title: ${paperSource.title || "unknown"}`,
    `Authors: ${(paperSource.authors || []).join(", ") || "unknown"}`,
    `Published: ${paperSource.published || "unknown"}`,
    `Abstract: ${paperSource.abstract || "unknown"}`
  ].join("\n");

  const instructions = [
    "Create a concise plain-English paper explainer from the provided research paper.",
    "",
    "Return only JSON matching the supplied schema.",
    "Optimize for a one-page poster someone would save before reading the paper deeply.",
    "Prefer the paper's actual contribution over background, citations, or hype.",
    "Use concrete nouns, short sentences, and honest caveats.",
    "",
    "What to extract:",
    "- problem: what gap or pain the paper attacks.",
    "- method: the mechanism or design that does the work.",
    "- evidence: the strongest result, proof, benchmark, or evaluation claim.",
    "- limitation: the main caveat, assumption, missing evidence, or cost.",
    "- core_takeaway: the paper's central lesson in one memorable sentence.",
    "",
    "Copy budget:",
    "- title: maximum 8 words.",
    "- subtitle: maximum 16 words.",
    "- core_takeaway: one sentence, maximum 26 words.",
    "- problem, method, evidence, limitation: one sentence each, maximum 18 words.",
    "- key_ideas: exactly 5 ideas; label maximum 3 words; summary one sentence, maximum 14 words.",
    "- analogy: title maximum 4 words; explanation maximum 35 words.",
    "- diagram: 3 to 5 nodes when useful; node labels maximum 3 words; edge labels maximum 3 words.",
    "",
    "Do not include citations, formulas, author biography, or implementation trivia unless central.",
    "Do not invent benchmark numbers or claims not present in the paper.",
    "If evidence is weak or missing, say that plainly in the evidence or limitation field.",
    "Use diagram.type='process' only when the paper explains an actual pipeline.",
    "Use diagram.type='concept' only when the paper explains a mechanism, architecture, or causal relationship.",
    "For process or concept diagrams, every edge must connect exact node strings from diagram.nodes.",
    "Use diagram.type='none' with empty nodes and edges when no useful diagram fits.",
    "",
    "Paper metadata:",
    metadata
  ];

  if (paperSource.contentKind === "text") {
    instructions.push("", "Paper text:", paperSource.text);
  } else {
    instructions.push("", "The full paper PDF is attached as an application/pdf part.");
  }

  return instructions.join("\n");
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

function toPaperProviderError(response, payload, paperSource) {
  const detail = sanitizeProviderDetail(
    payload?.error?.message || payload?.message || response.statusText
  );

  return new ProviderError(publicPaperErrorMessage(response.status, detail, paperSource), {
    status: providerStatusToHttpStatus(response.status),
    detail
  });
}

function publicPaperErrorMessage(providerStatus, detail, paperSource) {
  const lower = detail.toLowerCase();

  if (providerStatus === 401 || providerStatus === 403) {
    return "Gemini rejected the API key or project permissions.";
  }

  if (
    lower.includes("token count exceeds") ||
    lower.includes("maximum number of tokens") ||
    lower.includes("too many tokens")
  ) {
    return "This paper is too long for Gemini to process in Paper V0.";
  }

  if (providerStatus === 429) {
    return "Gemini rate limit hit. Try again in a minute.";
  }

  if (
    paperSource?.contentKind === "pdf" ||
    lower.includes("pdf") ||
    lower.includes("inline_data") ||
    lower.includes("mime")
  ) {
    return "Gemini could not read this PDF. Try the arXiv abstract page or another public PDF.";
  }

  return "Gemini could not generate this paper sheet.";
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
