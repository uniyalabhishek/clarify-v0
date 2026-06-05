# Clarify V0

Paste a YouTube lecture or public research paper URL and generate one clear visual page.

## Run

```sh
cp .env.example .env
# add GEMINI_API_KEY and OPENAI_API_KEY to .env or export them in your shell
npm run dev
```

Open `http://localhost:3000`.

## Deploy

The simplest V0 deployment is a single Render Web Service managed by the
checked-in `render.yaml` Blueprint.

1. Push this folder to a GitHub repo. Do not commit `.env`.
2. In Render, create a new Blueprint from that repo. Render reads `render.yaml`
   from the repo root.
3. If you create a Web Service manually instead, use these settings:
   - Build command: `npm install`
   - Start command: `npm start`
   - Health check path: `/healthz`
4. Add the secret environment variables when Render asks for them:
   - `GEMINI_API_KEY`
   - `OPENAI_API_KEY` only if you want generated visual metaphors enabled

The app is stateless: no database, no file uploads, no queue, and no client-side
secrets. Provider keys stay on the server.

## Scope

V0 supports:

- Public YouTube video URLs.
- arXiv abstract, HTML, and PDF URLs.
- Direct public PDF URLs up to the server-side size cap.
- Public paper pages only when they expose readable HTML text or an obvious public PDF.

Accounts, paywalled papers, local uploads, saved libraries, editors, citation graphs,
and multi-paper comparison are intentionally out of scope.

Gemini's direct YouTube URL input is a preview feature. The app canonicalizes
ordinary YouTube watch/short/link URLs, but Google can still reject specific
videos even when they look public in the browser. Very long videos can also
token-count successfully and still fail generation inside the provider.

Paper support is text-first and PDF-second. arXiv HTML is preferred when usable;
otherwise the server sends a small public PDF inline to Gemini as
`application/pdf`. Larger or blocked PDFs fail with a clean V0 limitation instead
of adding a fragile local PDF parser.

## API

`POST /api/generate-sheet`

```json
{
  "url": "https://arxiv.org/abs/1706.03762"
}
```

The server classifies the source, resolves paper text/PDF when needed, then calls
`gemini-3.5-flash:generateContent` for one structured extraction. The page is
rendered from JSON in local code. After the sheet is ready, the client asks the
server for an optional medium-quality `gpt-image-2` visual metaphor generated
from the same sheet JSON.

YouTube uses Gemini's direct URL input as `file_data.file_uri`. Paper PDFs use
inline `application/pdf` data for small public PDFs. Both paths ask for
structured JSON via `generationConfig.responseMimeType` and
`generationConfig.responseJsonSchema`. The request pins low thinking and a small
output cap because V0 is an extraction step, not an open-ended reasoning workflow.

The precise diagram remains code-rendered from JSON. The OpenAI image is only a
bottom-of-page visual metaphor. Its prompt intentionally avoids labels, arrows,
process chains, and diagram data because image models can still struggle with
exact text and structured diagram layout.

## Provider decision

This V0 deliberately uses `generateContent`, not the Interactions API. The job is
a single stateless extraction from one source URL into one JSON object, so
Interactions' server-side history, typed step timeline, background jobs, and
tool orchestration do not simplify the product yet. Interactions is also still
beta, while `generateContent` remains fully supported for stable stateless
requests.
