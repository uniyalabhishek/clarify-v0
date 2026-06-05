import assert from "node:assert/strict";
import test from "node:test";

import { normalizeSheet, validateSheet } from "../src/sheet-contract.mjs";

const sourceUrl = "https://www.youtube.com/watch?v=lXUZvyajciY";

test("normalizes a valid sheet", () => {
  const sheet = normalizeSheet(
    {
      title: "Lecture Title",
      subtitle: "A compact explanation of the lecture.",
      source: "",
      core_takeaway: "The main point is clear.",
      key_ideas: [1, 2, 3, 4, 5].map((number) => ({
        label: `Idea ${number}`,
        summary: `Summary ${number}`
      })),
      analogy: {
        title: "A bridge",
        explanation: "The concept works like a bridge between ideas."
      },
      diagram: {
        type: "process",
        title: "Flow",
        nodes: ["A", "B"],
        edges: [{ from: "A", to: "B", label: "then" }]
      }
    },
    sourceUrl
  );

  validateSheet(sheet);
  assert.equal(sheet.source, sourceUrl);
  assert.equal(sheet.key_ideas.length, 5);
  assert.equal(sheet.diagram.nodes.length, 2);
});

test("rejects incomplete sheets", () => {
  const sheet = normalizeSheet(
    {
      title: "",
      subtitle: "Missing title.",
      core_takeaway: "Main point.",
      key_ideas: [],
      analogy: { title: "A bridge", explanation: "Explanation." },
      diagram: { type: "none", title: "", nodes: [], edges: [] }
    },
    sourceUrl
  );

  assert.throws(() => validateSheet(sheet), /missing title/i);
});
