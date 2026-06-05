# Clarify Paper V0 Spec

## Product Intent

Paste a public research paper link and get one clear page that explains the paper in plain English.

The page should answer:

- What problem is this paper solving?
- What is the core idea?
- How does the method work?
- What evidence does the paper give?
- What is the main caveat?
- What analogy makes it click?
- What diagram helps the reader remember it?

## Scope Decision

The product promise can be "paste a paper link."

The engineering contract must be narrower:

1. arXiv abstract, HTML, and PDF links.
2. Direct public PDF links.
3. Public paper pages only when they expose accessible HTML text or a direct PDF without login, paywall, or browser-only scraping.

Do not support paywalled papers, browser sessions, local uploads, multi-paper comparison, citation graphs, chat, saved libraries, or reference chasing in Paper V0.

## Source Strategy

Paper extraction should be text-first, PDF-second.

Text is preferred because it is cheaper, faster, easier to debug, and preserves section boundaries. PDF is the fallback because many papers only have PDF, and Gemini can process PDFs directly.

Resolution order:

1. `arxiv.org/abs/<id>`, `arxiv.org/pdf/<id>`, or `arxiv.org/html/<id>`
   - Canonicalize to the arXiv ID.
   - Fetch metadata from the official arXiv Atom API with `id_list=<id>`.
   - Try `https://arxiv.org/html/<id>` and use it if it returns usable article text.
   - Otherwise use `https://arxiv.org/pdf/<id>`.
2. Direct public PDF URL
   - Fetch server-side.
   - Require `application/pdf` or a PDF file signature.
   - Enforce max size before calling Gemini.
3. Generic public paper URL
   - Fetch server-side.
   - If HTML contains enough paper-like text, extract readable main text.
   - If the page exposes a direct PDF link in metadata or obvious anchors, use that PDF.
   - Otherwise return a clean unsupported-source error.

## Why Not Parse PDFs Ourselves First

Do not add a local PDF text parser for V0.

PDF text extraction is often lossy for equations, columns, figures, tables, hyphenation, headers, and captions. A brittle parser would create more maintenance than value. Gemini's document pipeline supports PDF understanding directly, including native PDF text and visual context, so PDF fallback should use Gemini instead of homegrown extraction.

## Gemini Use

Keep the current architecture:

1. Resolve URL into a `PaperSource`.
2. Send exactly one extraction request to Gemini.
3. Receive structured JSON.
4. Render the page in code.

For HTML/text sources:

- Send sanitized paper text as a normal text part.
- Include metadata: title, authors, abstract, canonical URL, source mode.
- Strip nav, footers, references, and repeated boilerplate.
- Keep section headings, abstract, method, experiments/results, discussion, and limitations.

For PDF sources:

- Small PDF: send inline `application/pdf` data.
- Larger PDF: return a clean V0 limitation. Gemini Files API upload/polling is the first future upgrade, not part of this minimal pass.
- Do not set custom PDF media resolution in V0. Use Gemini defaults until a real paper class proves the need.

## Data Contract

Create a paper-specific extraction schema, then normalize to the existing rendered sheet shape.

Model JSON:

```json
{
  "kind": "paper",
  "title": "string",
  "subtitle": "string",
  "source": {
    "url": "string",
    "mode": "arxiv-html | arxiv-pdf | direct-pdf | html"
  },
  "authors": ["string"],
  "published": "string",
  "core_takeaway": "string",
  "problem": "string",
  "method": "string",
  "evidence": "string",
  "limitation": "string",
  "key_ideas": [
    { "label": "string", "summary": "string" }
  ],
  "analogy": {
    "title": "string",
    "explanation": "string"
  },
  "diagram": {
    "type": "process | concept | none",
    "title": "string",
    "nodes": ["string"],
    "edges": [
      { "from": "string", "to": "string", "label": "string" }
    ]
  }
}
```

Copy budgets:

- `title`: max 8 words.
- `subtitle`: max 16 words.
- `core_takeaway`: one sentence, max 26 words.
- `problem`, `method`, `evidence`, `limitation`: one sentence each, max 18 words.
- `key_ideas`: exactly 5; label max 3 words; summary max 14 words.
- `analogy.explanation`: max 35 words.
- `diagram.nodes`: 3 to 5 nodes, max 3 words each.

## UI

Do not create a separate product.

Use the same Clarify shell and result page with source-aware copy:

- Input label: `YouTube or paper URL`.
- Auto-detect source type after paste.
- Status examples:
  - `Reading paper text...`
  - `Reading PDF...`
  - `Generating paper sheet...`
- Sheet label:
  - YouTube: `Visual cheat sheet`
  - Paper: `Paper explainer`
- For paper sheets, keep the current visual hierarchy but rename content slots:
  - `Core takeaway`
  - `Problem`
  - `Method`
  - `Evidence`
  - `Caveat`
  - `Key ideas`
  - `Analogy`
  - `Diagram`

## Server Shape

Add source dispatch without changing the frontend API too much.

Preferred route:

`POST /api/generate-sheet`

Input:

```json
{
  "url": "https://arxiv.org/abs/1706.03762"
}
```

Output:

```json
{
  "sheet": {},
  "source": {
    "type": "paper",
    "mode": "arxiv-html",
    "canonicalUrl": "https://arxiv.org/abs/1706.03762"
  }
}
```

Internal modules:

- `src/source-url.mjs`: classify safe public URLs.
- `src/paper-source.mjs`: resolve paper links into text or PDF source objects.
- `src/paper-contract.mjs`: paper schema, normalization, validation.
- `src/gemini-paper-client.mjs`: Gemini request builder for paper extraction.
- Keep `src/gemini-client.mjs` for YouTube until shared helpers are actually needed.

## Safety And Reliability

Reject:

- non-HTTP(S) URLs
- localhost and private network URLs
- oversized PDFs
- pages requiring login
- paywalled pages
- unsupported content types

Timeouts:

- URL resolve: 10 seconds.
- PDF fetch: 20 seconds.
- Gemini extraction: normal provider timeout; surface clean error if provider fails.

Errors should be specific:

- `This paper page does not expose readable text or a public PDF.`
- `This PDF is too large for Paper V0.`
- `This link looks private or local. Paste a public paper URL.`
- `Gemini could not read this PDF. Try the arXiv abstract page or another public PDF.`

## Acceptance Tests

Use these as the first test set:

1. arXiv abstract URL with HTML available
   - Input: `https://arxiv.org/abs/1706.03762`
   - Expected mode: `arxiv-html`
   - Expected result: paper explainer renders with problem, method, evidence, caveat.
2. arXiv PDF URL
   - Input: `https://arxiv.org/pdf/1706.03762`
   - Expected mode: `arxiv-html` if resolver canonicalizes and HTML works, otherwise `arxiv-pdf`.
3. Direct public PDF URL
   - Expected mode: `direct-pdf`.
4. Publisher page without public text/PDF
   - Expected clean unsupported-source error.
5. Private/local URL
   - Expected validation error before fetch.

## Implementation Order

1. Add `source-url.mjs` and paper URL classification tests.
2. Add arXiv resolver and Atom metadata parsing.
3. Add arXiv HTML extraction.
4. Add direct PDF fetch and Gemini PDF request.
5. Add paper contract and Gemini paper prompt.
6. Dispatch `/api/generate-sheet` by source type.
7. Update UI labels and renderer for paper-specific sections.
8. Browser QA: arXiv HTML, arXiv PDF, direct PDF, invalid URL, mobile.

## Principal Decision

Paper V0 should not become a general web scraper.

The elegant path is:

text when the web gives us real text; Gemini PDF understanding when it does not; clean refusal when the page is not publicly readable.
