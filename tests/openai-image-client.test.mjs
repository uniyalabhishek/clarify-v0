import assert from "node:assert/strict";
import test from "node:test";

import { buildVisualAnchorPrompt, generateVisualAnchor } from "../src/openai-image-client.mjs";

const sampleSheet = {
  kind: "paper",
  title: "Attention Is All You Need",
  subtitle: "Self-attention replaces recurrence.",
  core_takeaway: "Tokens can compare directly instead of moving step by step.",
  problem: "Recurrent models are hard to parallelize.",
  method: "Self-attention compares all token positions.",
  evidence: "Translation quality improved while training faster.",
  limitation: "Attention grows expensive for long sequences.",
  analogy: {
    title: "A roundtable",
    explanation: "Everyone listens at once before speaking."
  },
  diagram: {
    type: "concept",
    title: "Transformer flow",
    nodes: ["Tokens", "Attention", "Output"],
    edges: [{ from: "Tokens", to: "Attention", label: "compare" }]
  }
};

test("builds visual metaphor prompts from sheet JSON", () => {
  const prompt = buildVisualAnchorPrompt(sampleSheet);

  assert.match(prompt, /not the explanation and not the diagram/i);
  assert.match(prompt, /No words, letters, numbers/i);
  assert.match(prompt, /No arrows, dotted paths, flow lines/i);
  assert.match(prompt, /one memorable physical metaphor/i);
  assert.match(prompt, /Attention Is All You Need/);
  assert.match(prompt, /A roundtable/);
  assert.match(prompt, /Research problem: Recurrent models are hard to parallelize/);
  assert.doesNotMatch(prompt, /Diagram nodes/i);
  assert.doesNotMatch(prompt, /Tokens -> Attention -> Output/i);
  assert.match(prompt, /Not photorealistic/i);
});

test("requests a medium-quality landscape image by default", async () => {
  const originalFetch = globalThis.fetch;
  let requestBody;

  globalThis.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body);
    return new Response(JSON.stringify({ data: [{ b64_json: "abc123" }] }), { status: 200 });
  };

  try {
    const visual = await generateVisualAnchor({
      apiKey: "test-key",
      model: "gpt-image-2",
      sheet: sampleSheet
    });

    assert.equal(requestBody.quality, "medium");
    assert.equal(requestBody.size, "1536x1024");
    assert.equal(requestBody.output_format, "jpeg");
    assert.equal(requestBody.background, "opaque");
    assert.equal(visual.dataUrl, "data:image/jpeg;base64,abc123");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
