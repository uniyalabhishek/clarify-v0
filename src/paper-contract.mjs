export const paperSheetSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    kind: {
      type: "string",
      enum: ["paper"]
    },
    title: {
      type: "string",
      description: "Specific paper title, maximum 8 words."
    },
    subtitle: {
      type: "string",
      description: "A crisp plain-English summary, maximum 16 words."
    },
    source: {
      type: "object",
      additionalProperties: false,
      properties: {
        url: { type: "string" },
        mode: {
          type: "string",
          enum: ["arxiv-html", "arxiv-pdf", "direct-pdf", "html"]
        }
      },
      required: ["url", "mode"]
    },
    authors: {
      type: "array",
      maxItems: 8,
      items: { type: "string" }
    },
    published: {
      type: "string",
      description: "Publication date when known, otherwise empty."
    },
    core_takeaway: {
      type: "string",
      description: "One memorable sentence, maximum 26 words, that captures the paper's main idea."
    },
    problem: {
      type: "string",
      description: "The problem the paper is solving, one sentence, maximum 18 words."
    },
    method: {
      type: "string",
      description: "How the method works, one sentence, maximum 18 words."
    },
    evidence: {
      type: "string",
      description: "The main evidence or evaluation result, one sentence, maximum 18 words."
    },
    limitation: {
      type: "string",
      description: "The main caveat or weakness, one sentence, maximum 18 words."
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
          description: "A practical analogy, maximum 35 words, that makes the paper click."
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
    "kind",
    "title",
    "subtitle",
    "source",
    "authors",
    "published",
    "core_takeaway",
    "problem",
    "method",
    "evidence",
    "limitation",
    "key_ideas",
    "analogy",
    "diagram"
  ]
};

export function normalizePaperSheet(sheet, paperSource) {
  const diagramType = ["process", "concept", "none"].includes(sheet?.diagram?.type)
    ? sheet.diagram.type
    : "none";

  return {
    kind: "paper",
    title: asText(sheet?.title) || asText(paperSource?.title),
    subtitle: asText(sheet?.subtitle),
    source: {
      url: asText(paperSource?.canonicalUrl) || asText(sheet?.source?.url),
      mode: asSourceMode(paperSource?.mode || sheet?.source?.mode)
    },
    authors: asTextArray(sheet?.authors, 8).length
      ? asTextArray(sheet.authors, 8)
      : asTextArray(paperSource?.authors, 8),
    published: asText(sheet?.published) || asText(paperSource?.published),
    core_takeaway: asText(sheet?.core_takeaway),
    problem: asText(sheet?.problem),
    method: asText(sheet?.method),
    evidence: asText(sheet?.evidence),
    limitation: asText(sheet?.limitation),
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

export function validatePaperSheet(sheet) {
  const requiredText = [
    ["title", sheet.title],
    ["subtitle", sheet.subtitle],
    ["source.url", sheet.source.url],
    ["source.mode", sheet.source.mode],
    ["core_takeaway", sheet.core_takeaway],
    ["problem", sheet.problem],
    ["method", sheet.method],
    ["evidence", sheet.evidence],
    ["limitation", sheet.limitation],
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

  if (sheet.diagram.type !== "none") {
    const nodes = new Set(sheet.diagram.nodes);
    for (const edge of sheet.diagram.edges) {
      if (!nodes.has(edge.from) || !nodes.has(edge.to)) {
        throw new Error("Gemini response has a diagram edge with unknown nodes.");
      }
    }
  }
}

function asSourceMode(value) {
  return ["arxiv-html", "arxiv-pdf", "direct-pdf", "html"].includes(value) ? value : "";
}

function asText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function asTextArray(value, limit) {
  return Array.isArray(value) ? value.slice(0, limit).map(asText).filter(Boolean) : [];
}
