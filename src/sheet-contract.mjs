export const sheetSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    title: {
      type: "string",
      description: "Specific title of the lecture, maximum 7 words."
    },
    subtitle: {
      type: "string",
      description: "A crisp 10 to 14 word summary of what the lecture teaches."
    },
    source: {
      type: "string",
      description: "The original YouTube URL."
    },
    core_takeaway: {
      type: "string",
      description: "One memorable sentence, maximum 24 words, that captures the main point."
    },
    key_ideas: {
      type: "array",
      minItems: 5,
      maxItems: 5,
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          label: {
            type: "string",
            description: "Poster label, maximum 3 words."
          },
          summary: {
            type: "string",
            description: "One clear sentence, maximum 14 words, explaining the idea."
          }
        },
        required: ["label", "summary"]
      }
    },
    analogy: {
      type: "object",
      additionalProperties: false,
      properties: {
        title: {
          type: "string",
          description: "Short name for the analogy, maximum 4 words."
        },
        explanation: {
          type: "string",
          description: "A practical analogy, maximum 35 words, that makes the central idea click."
        }
      },
      required: ["title", "explanation"]
    },
    diagram: {
      type: "object",
      additionalProperties: false,
      properties: {
        type: {
          type: "string",
          enum: ["process", "concept", "none"]
        },
        title: {
          type: "string",
          description: "Short diagram title, maximum 5 words, or empty when type is none."
        },
        nodes: {
          type: "array",
          maxItems: 5,
          items: {
            type: "string",
            description: "Diagram node label, maximum 3 words."
          }
        },
        edges: {
          type: "array",
          maxItems: 5,
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              from: { type: "string" },
              to: { type: "string" },
              label: {
                type: "string",
                description: "Relationship label, maximum 3 words. Can be empty."
              }
            },
            required: ["from", "to", "label"]
          }
        }
      },
      required: ["type", "title", "nodes", "edges"]
    }
  },
  required: [
    "title",
    "subtitle",
    "source",
    "core_takeaway",
    "key_ideas",
    "analogy",
    "diagram"
  ]
};

export function normalizeSheet(sheet, sourceUrl) {
  const diagramType = ["process", "concept", "none"].includes(sheet?.diagram?.type)
    ? sheet.diagram.type
    : "none";

  return {
    title: asText(sheet?.title),
    subtitle: asText(sheet?.subtitle),
    source: asText(sheet?.source) || sourceUrl,
    core_takeaway: asText(sheet?.core_takeaway),
    key_ideas: Array.isArray(sheet?.key_ideas)
      ? sheet.key_ideas.slice(0, 5).map((idea) => ({
          label: asText(idea?.label),
          summary: asText(idea?.summary)
        }))
      : [],
    analogy: {
      title: asText(sheet?.analogy?.title),
      explanation: asText(sheet?.analogy?.explanation)
    },
    diagram: {
      type: diagramType,
      title: asText(sheet?.diagram?.title),
      nodes: diagramType === "none" ? [] : asTextArray(sheet?.diagram?.nodes, 5),
      edges:
        diagramType === "none"
          ? []
          : Array.isArray(sheet?.diagram?.edges)
            ? sheet.diagram.edges
                .slice(0, 5)
                .map((edge) => ({
                  from: asText(edge?.from),
                  to: asText(edge?.to),
                  label: asText(edge?.label)
                }))
                .filter((edge) => edge.from && edge.to)
            : []
    }
  };
}

export function validateSheet(sheet) {
  const requiredText = [
    ["title", sheet.title],
    ["subtitle", sheet.subtitle],
    ["core_takeaway", sheet.core_takeaway],
    ["analogy.title", sheet.analogy.title],
    ["analogy.explanation", sheet.analogy.explanation]
  ];

  for (const [field, value] of requiredText) {
    if (!value) throw new Error(`Gemini response is missing ${field}.`);
  }

  if (sheet.key_ideas.length !== 5) {
    throw new Error("Gemini response must include exactly five key ideas.");
  }

  for (const idea of sheet.key_ideas) {
    if (!idea.label || !idea.summary) {
      throw new Error("Gemini response has an incomplete key idea.");
    }
  }
}

export function parseModelJson(text) {
  const trimmed = String(text || "").trim();
  const withoutFence = trimmed
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "");

  try {
    return JSON.parse(withoutFence);
  } catch {
    const start = withoutFence.indexOf("{");
    const end = withoutFence.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) {
      throw new Error("Gemini returned malformed JSON.");
    }
    return JSON.parse(withoutFence.slice(start, end + 1));
  }
}

function asText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function asTextArray(value, limit) {
  return Array.isArray(value) ? value.slice(0, limit).map(asText).filter(Boolean) : [];
}
