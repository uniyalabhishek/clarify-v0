import assert from "node:assert/strict";
import test from "node:test";

import { parseYouTubeUrl } from "../src/youtube-url.mjs";

test("normalizes watch URLs", () => {
  assert.deepEqual(parseYouTubeUrl("https://www.youtube.com/watch?v=lXUZvyajciY"), {
    canonicalUrl: "https://www.youtube.com/watch?v=lXUZvyajciY",
    videoId: "lXUZvyajciY"
  });
});

test("normalizes shortened URLs", () => {
  assert.deepEqual(parseYouTubeUrl("https://youtu.be/lXUZvyajciY?t=12"), {
    canonicalUrl: "https://www.youtube.com/watch?v=lXUZvyajciY",
    videoId: "lXUZvyajciY"
  });
});

test("rejects non-video URLs", () => {
  assert.equal(parseYouTubeUrl("https://youtube.com/results?search_query=gemini"), null);
  assert.equal(parseYouTubeUrl("https://example.com/watch?v=lXUZvyajciY"), null);
});
