import assert from "node:assert/strict";
import test from "node:test";

import { classifySourceUrl, parsePublicHttpUrl } from "../src/source-url.mjs";

test("classifies YouTube URLs", () => {
  assert.deepEqual(classifySourceUrl("https://youtu.be/lXUZvyajciY?t=20"), {
    type: "youtube",
    canonicalUrl: "https://www.youtube.com/watch?v=lXUZvyajciY",
    videoId: "lXUZvyajciY"
  });
});

test("classifies arXiv paper URLs", () => {
  assert.deepEqual(classifySourceUrl("https://arxiv.org/pdf/1706.03762v7.pdf"), {
    type: "paper",
    provider: "arxiv",
    modeHint: "arxiv",
    arxivId: "1706.03762",
    canonicalUrl: "https://arxiv.org/abs/1706.03762"
  });

  assert.deepEqual(classifySourceUrl("https://arxiv.org/abs/cond-mat/0207270v1"), {
    type: "paper",
    provider: "arxiv",
    modeHint: "arxiv",
    arxivId: "cond-mat/0207270",
    canonicalUrl: "https://arxiv.org/abs/cond-mat/0207270"
  });
});

test("classifies generic public paper URLs", () => {
  assert.deepEqual(classifySourceUrl("https://example.com/paper.pdf"), {
    type: "paper",
    provider: "generic",
    modeHint: "direct-pdf",
    canonicalUrl: "https://example.com/paper.pdf"
  });

  assert.deepEqual(classifySourceUrl("https://example.com/article"), {
    type: "paper",
    provider: "generic",
    modeHint: "html",
    canonicalUrl: "https://example.com/article"
  });
});

test("rejects private and unsafe URLs", () => {
  assert.equal(parsePublicHttpUrl("file:///tmp/paper.pdf"), null);
  assert.equal(parsePublicHttpUrl("https://user:pass@example.com/paper"), null);
  assert.equal(parsePublicHttpUrl("http://localhost:3000/paper"), null);
  assert.equal(parsePublicHttpUrl("http://127.0.0.1/paper"), null);
  assert.equal(parsePublicHttpUrl("http://10.0.0.2/paper"), null);
  assert.equal(parsePublicHttpUrl("http://[::1]/paper"), null);
});
