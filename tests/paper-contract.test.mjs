import assert from "node:assert/strict";
import test from "node:test";

import { normalizePaperSheet, validatePaperSheet } from "../src/paper-contract.mjs";

const paperSource = {
  canonicalUrl: "https://arxiv.org/abs/1706.03762",
  mode: "arxiv-html",
  title: "Attention Is All You Need",
  authors: ["Ashish Vaswani"],
  published: "2017-06-12"
};

test("normalizes a valid paper sheet", () => {
  const sheet = normalizePaperSheet(
    {
      title: "Transformers Replace Recurrence",
      subtitle: "Attention lets sequence models compare all tokens directly.",
      authors: [],
      published: "",
      core_takeaway: "Self-attention turns sequence modeling into direct comparison between tokens.",
      problem: "Recurrent models process tokens too sequentially for efficient long-range learning.",
      method: "The Transformer uses stacked self-attention and feed-forward layers.",
      evidence: "It improves translation quality while training faster than recurrent baselines.",
      limitation: "Attention can be expensive as sequence length grows.",
      key_ideas: [1, 2, 3, 4, 5].map((number) => ({
        label: `Idea ${number}`,
        summary: `Summary ${number}`
      })),
      analogy: {
        title: "A roundtable",
        explanation: "Every token can talk to every other token before choosing what matters."
      },
      diagram: {
        type: "concept",
        title: "Transformer stack",
        nodes: ["Tokens", "Attention", "Layers"],
        edges: [{ from: "Tokens", to: "Attention", label: "compare" }]
      }
    },
    paperSource
  );

  validatePaperSheet(sheet);
  assert.equal(sheet.kind, "paper");
  assert.equal(sheet.source.url, paperSource.canonicalUrl);
  assert.equal(sheet.authors[0], "Ashish Vaswani");
});

test("rejects incomplete paper sheets", () => {
  const sheet = normalizePaperSheet(
    {
      title: "",
      subtitle: "Missing details.",
      key_ideas: [],
      analogy: { title: "A bridge", explanation: "Explanation." },
      diagram: { type: "none", title: "", nodes: [], edges: [] }
    },
    paperSource
  );

  assert.throws(() => validatePaperSheet(sheet), /missing core_takeaway/i);
});
