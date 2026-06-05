import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { generateSheetFromYouTube, ProviderError } from "./src/gemini-client.mjs";
import { generateSheetFromPaper } from "./src/gemini-paper-client.mjs";
import { generateVisualAnchor, ImageProviderError } from "./src/openai-image-client.mjs";
import { resolvePaperSource, SourceError } from "./src/paper-source.mjs";
import { classifySourceUrl } from "./src/source-url.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.join(__dirname, "public");
const publicRoot = path.resolve(publicDir);

await loadDotEnv(path.join(__dirname, ".env"));

const config = {
  host: process.env.HOST || "127.0.0.1",
  port: Number(process.env.PORT || 3000),
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash",
  openaiImageModel: process.env.OPENAI_IMAGE_MODEL || "gpt-image-2"
};

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

const server = http.createServer(async (req, res) => {
  try {
    if ((req.method === "GET" || req.method === "HEAD") && req.url === "/healthz") {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === "POST" && req.url === "/api/generate-sheet") {
      await handleGenerateSheet(req, res);
      return;
    }

    if (req.method === "POST" && req.url === "/api/generate-visual-anchor") {
      await handleGenerateVisualAnchor(req, res);
      return;
    }

    if (req.method === "GET" || req.method === "HEAD") {
      await serveStatic(req, res);
      return;
    }

    sendJson(res, 405, { error: "Method not allowed." });
  } catch (error) {
    const response = responseForError(error);
    if (response.detail) {
      console.error(`${response.error} Detail: ${response.detail}`);
    } else if (response.status >= 500) {
      console.error(error);
    }
    sendJson(res, response.status, { error: response.error });
  }
});

server.listen(config.port, config.host, () => {
  console.log(`Clarify V0 running at http://${config.host}:${config.port}`);
  console.log(`Gemini model: ${config.geminiModel}`);
  console.log(`OpenAI image model: ${config.openaiImageModel}`);
});

async function handleGenerateSheet(req, res) {
  const body = await readJsonBody(req);
  const source = classifySourceUrl(body.url);

  if (!source) {
    sendJson(res, 400, { error: "Paste a public YouTube or paper URL." });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    sendJson(res, 500, {
      error: "Missing GEMINI_API_KEY. Add it to .env and restart the server."
    });
    return;
  }

  if (source.type === "youtube") {
    const sheet = await generateSheetFromYouTube({
      apiKey,
      model: config.geminiModel,
      sourceUrl: source.canonicalUrl
    });

    sendJson(res, 200, {
      sheet,
      source: {
        type: "youtube",
        canonicalUrl: source.canonicalUrl
      }
    });
    return;
  }

  const paperSource = await resolvePaperSource(source);
  const sheet = await generateSheetFromPaper({
    apiKey,
    model: config.geminiModel,
    paperSource
  });

  sendJson(res, 200, {
    sheet,
    source: {
      type: "paper",
      mode: paperSource.mode,
      canonicalUrl: paperSource.canonicalUrl
    }
  });
}

async function handleGenerateVisualAnchor(req, res) {
  const body = await readJsonBody(req, { maxBytes: 80_000 });
  const sheet = body.sheet;

  if (!isUsableSheet(sheet)) {
    sendJson(res, 400, { error: "Generate a sheet before creating a visual anchor." });
    return;
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    sendJson(res, 500, {
      error: "Missing OPENAI_API_KEY. Add it to .env and restart the server."
    });
    return;
  }

  const visual = await generateVisualAnchor({
    apiKey,
    model: config.openaiImageModel,
    sheet
  });

  sendJson(res, 200, { visual });
}

async function serveStatic(req, res) {
  const requestUrl = new URL(req.url, `http://${config.host}:${config.port}`);
  const pathname = requestUrl.pathname === "/" ? "/index.html" : requestUrl.pathname;
  const targetPath = path.resolve(publicRoot, `.${pathname}`);

  if (!isInsideDirectory(publicRoot, targetPath)) {
    sendJson(res, 403, { error: "Forbidden." });
    return;
  }

  try {
    const body = await fs.readFile(targetPath);
    const ext = path.extname(targetPath);
    res.writeHead(200, {
      "Content-Type": mimeTypes[ext] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    sendJson(res, 404, { error: "Not found." });
  }
}

async function readJsonBody(req, { maxBytes = 10_000 } = {}) {
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new HttpError(413, "Request body is too large.");
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw new HttpError(400, "Request body must be JSON.");
  }
}

function responseForError(error) {
  if (error instanceof ProviderError) {
    return {
      status: error.status,
      error: error.message,
      detail: error.detail
    };
  }

  if (error instanceof SourceError) {
    return {
      status: error.status,
      error: error.message,
      detail: error.detail
    };
  }

  if (error instanceof ImageProviderError) {
    return {
      status: error.status,
      error: error.message,
      detail: error.detail
    };
  }

  if (error instanceof HttpError) {
    return { status: error.status, error: error.message };
  }

  if (error instanceof Error) {
    return { status: 500, error: error.message };
  }

  return { status: 500, error: "Unexpected server error." };
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(body));
}

function isInsideDirectory(basePath, targetPath) {
  const relativePath = path.relative(basePath, targetPath);
  return relativePath === "" || (!relativePath.startsWith("..") && !path.isAbsolute(relativePath));
}

function isUsableSheet(sheet) {
  return Boolean(
    sheet &&
      typeof sheet === "object" &&
      typeof sheet.title === "string" &&
      typeof sheet.core_takeaway === "string" &&
      sheet.analogy &&
      typeof sheet.analogy === "object"
  );
}

async function loadDotEnv(filePath) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const equals = trimmed.indexOf("=");
      if (equals === -1) continue;

      const key = trimmed.slice(0, equals).trim();
      const value = trimmed.slice(equals + 1).trim().replace(/^["']|["']$/g, "");
      if (key && process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  } catch {
    // Local .env is optional.
  }
}
