import assert from "node:assert/strict";
import test from "node:test";

import {
  extractReadableHtmlText,
  findPdfUrl,
  parseArxivMetadata
} from "../src/paper-source.mjs";

test("extracts readable HTML text without navigation chrome", () => {
  const html = `
    <html>
      <body>
        <nav>Sign in</nav>
        <main>
          <h1>Paper Title</h1>
          <p>Abstract. This paper introduces a simple method.</p>
          <p>The method compares two stages and reports better accuracy.</p>
          <h2>References</h2>
          <p>[1] Another paper.</p>
        </main>
      </body>
    </html>
  `;

  const text = extractReadableHtmlText(html);
  assert.match(text, /Paper Title/);
  assert.match(text, /simple method/);
  assert.doesNotMatch(text, /Sign in/);
  assert.doesNotMatch(text, /Another paper/);
});

test("finds safe public PDF URLs in paper pages", () => {
  const html = `
    <html>
      <head>
        <meta name="citation_pdf_url" content="/files/paper.pdf">
      </head>
    </html>
  `;

  assert.equal(findPdfUrl(html, "https://example.com/article")?.href, "https://example.com/files/paper.pdf");
  assert.equal(findPdfUrl(`<a href="http://127.0.0.1/private.pdf">PDF</a>`, "https://example.com"), null);
});

test("parses arXiv Atom metadata", () => {
  const metadata = parseArxivMetadata(`
    <feed>
      <entry>
        <title> Attention Is All You Need </title>
        <published>2017-06-12T17:57:34Z</published>
        <summary> A new sequence transduction architecture. </summary>
        <author><name>Ashish Vaswani</name></author>
        <author><name>Noam Shazeer</name></author>
      </entry>
    </feed>
  `);

  assert.deepEqual(metadata, {
    title: "Attention Is All You Need",
    authors: ["Ashish Vaswani", "Noam Shazeer"],
    published: "2017-06-12",
    abstract: "A new sequence transduction architecture."
  });
});
