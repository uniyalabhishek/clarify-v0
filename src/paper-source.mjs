import { parsePublicHttpUrl } from "./source-url.mjs";

const ARXIV_API_URL = "https://export.arxiv.org/api/query";
const MAX_HTML_BYTES = 4_000_000;
const MAX_TEXT_CHARS = 160_000;
const MAX_PDF_BYTES = 20_000_000;
const MIN_READABLE_TEXT_CHARS = 2_500;
const FETCH_TIMEOUT_MS = 12_000;
const PDF_TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 3;

const REQUEST_HEADERS = {
  "User-Agent": "ClarifyV0/0.1 (+https://localhost)",
  Accept: "text/html,application/pdf,application/atom+xml,text/plain;q=0.8,*/*;q=0.2"
};

export class SourceError extends Error {
  constructor(status, message, detail = "") {
    super(message);
    this.name = "SourceError";
    this.status = status;
    this.detail = detail;
  }
}

export async function resolvePaperSource(source) {
  if (!source || source.type !== "paper") {
    throw new SourceError(400, "Paste a public paper URL.");
  }

  if (source.provider === "arxiv") {
    return resolveArxivSource(source);
  }

  return resolveGenericPaperSource(source);
}

async function resolveArxivSource(source) {
  const metadata = await fetchArxivMetadata(source.arxivId);
  const htmlUrl = `https://arxiv.org/html/${source.arxivId}`;
  const pdfUrl = `https://arxiv.org/pdf/${source.arxivId}`;

  try {
    const html = await fetchText(htmlUrl, {
      maxBytes: MAX_HTML_BYTES,
      timeoutMs: FETCH_TIMEOUT_MS
    });
    const text = extractReadableHtmlText(html.text);

    if (hasUsableText(text)) {
      return {
        type: "paper",
        contentKind: "text",
        mode: "arxiv-html",
        canonicalUrl: source.canonicalUrl,
        originalUrl: source.canonicalUrl,
        title: metadata.title,
        authors: metadata.authors,
        published: metadata.published,
        abstract: metadata.abstract,
        text
      };
    }
  } catch (error) {
    if (!(error instanceof SourceError) || error.status >= 500) {
      console.warn(`arXiv HTML fallback to PDF: ${error.message}`);
    }
  }

  const pdf = await fetchPdf(pdfUrl, "arxiv-pdf");
  return {
    type: "paper",
    contentKind: "pdf",
    mode: "arxiv-pdf",
    canonicalUrl: source.canonicalUrl,
    originalUrl: source.canonicalUrl,
    title: metadata.title,
    authors: metadata.authors,
    published: metadata.published,
    abstract: metadata.abstract,
    pdf
  };
}

async function resolveGenericPaperSource(source) {
  const response = await fetchBytes(source.canonicalUrl, {
    maxBytes: source.modeHint === "direct-pdf" ? MAX_PDF_BYTES : MAX_HTML_BYTES,
    timeoutMs: source.modeHint === "direct-pdf" ? PDF_TIMEOUT_MS : FETCH_TIMEOUT_MS
  });

  if (isPdfResponse(response)) {
    return {
      type: "paper",
      contentKind: "pdf",
      mode: "direct-pdf",
      canonicalUrl: response.url,
      originalUrl: source.canonicalUrl,
      title: "",
      authors: [],
      published: "",
      abstract: "",
      pdf: pdfPayload(response)
    };
  }

  if (!isHtmlResponse(response)) {
    throw new SourceError(400, "This link is not a readable paper page or PDF.");
  }

  const html = decodeUtf8(response.body);
  const text = extractReadableHtmlText(html);
  const title = extractHtmlTitle(html);

  if (hasUsableText(text)) {
    return {
      type: "paper",
      contentKind: "text",
      mode: "html",
      canonicalUrl: response.url,
      originalUrl: source.canonicalUrl,
      title,
      authors: [],
      published: "",
      abstract: "",
      text
    };
  }

  const pdfUrl = findPdfUrl(html, response.url);
  if (pdfUrl) {
    const pdf = await fetchPdf(pdfUrl.href, "direct-pdf");
    return {
      type: "paper",
      contentKind: "pdf",
      mode: "direct-pdf",
      canonicalUrl: response.url,
      originalUrl: source.canonicalUrl,
      title,
      authors: [],
      published: "",
      abstract: "",
      pdf
    };
  }

  throw new SourceError(400, "This paper page does not expose readable text or a public PDF.");
}

async function fetchArxivMetadata(arxivId) {
  const url = new URL(ARXIV_API_URL);
  url.searchParams.set("id_list", arxivId);

  const response = await fetchText(url.href, {
    maxBytes: 1_000_000,
    timeoutMs: FETCH_TIMEOUT_MS
  });
  const metadata = parseArxivMetadata(response.text);

  if (!metadata.title) {
    throw new SourceError(404, "arXiv could not find this paper.");
  }

  return metadata;
}

async function fetchPdf(url, mode) {
  const response = await fetchBytes(url, {
    maxBytes: MAX_PDF_BYTES,
    timeoutMs: PDF_TIMEOUT_MS
  });

  if (!isPdfResponse(response)) {
    throw new SourceError(400, "This PDF link did not return a valid public PDF.");
  }

  return pdfPayload(response, mode);
}

function pdfPayload(response, mode = "direct-pdf") {
  return {
    url: response.url,
    mode,
    mimeType: "application/pdf",
    sizeBytes: response.body.length,
    data: response.body
  };
}

async function fetchText(url, options) {
  const response = await fetchBytes(url, options);
  if (!isTextLikeResponse(response)) {
    throw new SourceError(400, "This source did not return readable text.");
  }

  return {
    url: response.url,
    contentType: response.contentType,
    text: decodeUtf8(response.body)
  };
}

async function fetchBytes(url, { maxBytes, timeoutMs }, redirects = 0) {
  const parsedUrl = parsePublicHttpUrl(url);
  if (!parsedUrl) {
    throw new SourceError(400, "This link looks private or local. Paste a public paper URL.");
  }

  const response = await fetch(parsedUrl.href, {
    headers: REQUEST_HEADERS,
    redirect: "manual",
    signal: AbortSignal.timeout(timeoutMs)
  }).catch((error) => {
    throw new SourceError(502, "Could not fetch this public paper link.", error.message);
  });

  if (isRedirectStatus(response.status)) {
    if (redirects >= MAX_REDIRECTS) {
      throw new SourceError(400, "This source redirects too many times.");
    }

    const location = response.headers.get("location");
    const nextUrl = location ? new URL(location, parsedUrl.href) : null;
    if (!nextUrl) {
      throw new SourceError(400, "This source redirects without a target URL.");
    }

    return fetchBytes(nextUrl.href, { maxBytes, timeoutMs }, redirects + 1);
  }

  if (!response.ok) {
    throw new SourceError(
      response.status >= 500 ? 502 : 400,
      "Could not fetch this public paper link.",
      `HTTP ${response.status}`
    );
  }

  const declaredLength = Number(response.headers.get("content-length") || 0);
  if (declaredLength > maxBytes) {
    throw new SourceError(413, sizeErrorForContentType(response.headers.get("content-type")));
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    const buffer = Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBytes) {
      throw new SourceError(413, sizeErrorForContentType(response.headers.get("content-type")));
    }
    chunks.push(buffer);
  }

  return {
    url: parsedUrl.href,
    status: response.status,
    contentType: normalizeContentType(response.headers.get("content-type")),
    body: Buffer.concat(chunks)
  };
}

export function extractReadableHtmlText(html) {
  const cleaned = String(html || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ");

  const main = pickMainHtml(cleaned);
  const withLineBreaks = main
    .replace(/<(h[1-6]|p|li|blockquote|tr|section|article|div|br)\b[^>]*>/gi, "\n")
    .replace(/<\/(h[1-6]|p|li|blockquote|tr|section|article|div)>/gi, "\n");

  const text = decodeEntities(withLineBreaks.replace(/<[^>]+>/g, " "))
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !isBoilerplateLine(line))
    .join("\n");

  return trimAfterReferences(text).slice(0, MAX_TEXT_CHARS).trim();
}

export function findPdfUrl(html, baseUrl) {
  const metaMatch = String(html || "").match(
    /<meta[^>]+(?:name|property)=["'](?:citation_pdf_url|og:url)["'][^>]+content=["']([^"']+\.pdf(?:\?[^"']*)?)["'][^>]*>/i
  );
  if (metaMatch) {
    const url = safePublicUrl(metaMatch[1], baseUrl);
    if (url) return url;
  }

  const anchorPattern = /<a[^>]+href=["']([^"']+\.pdf(?:\?[^"']*)?)["'][^>]*>/gi;
  for (const match of String(html || "").matchAll(anchorPattern)) {
    const url = safePublicUrl(match[1], baseUrl);
    if (url) return url;
  }

  return null;
}

export function parseArxivMetadata(xml) {
  const entry = String(xml || "").match(/<entry[\s\S]*?<\/entry>/i)?.[0] || "";
  const authors = [...entry.matchAll(/<author\b[^>]*>[\s\S]*?<name\b[^>]*>([\s\S]*?)<\/name>[\s\S]*?<\/author>/gi)]
    .map((match) => cleanText(match[1]))
    .filter(Boolean);

  return {
    title: cleanText(tag(entry, "title")),
    authors,
    published: cleanText(tag(entry, "published")).slice(0, 10),
    abstract: cleanText(tag(entry, "summary"))
  };
}

function pickMainHtml(html) {
  return (
    firstMatch(html, /<main\b[^>]*>([\s\S]*?)<\/main>/i) ||
    firstMatch(html, /<article\b[^>]*>([\s\S]*?)<\/article>/i) ||
    firstMatch(html, /<body\b[^>]*>([\s\S]*?)<\/body>/i) ||
    html
  );
}

function firstMatch(value, pattern) {
  return String(value || "").match(pattern)?.[1] || "";
}

function extractHtmlTitle(html) {
  return cleanText(firstMatch(html, /<title\b[^>]*>([\s\S]*?)<\/title>/i));
}

function hasUsableText(text) {
  return String(text || "").replace(/\s+/g, " ").length >= MIN_READABLE_TEXT_CHARS;
}

function isPdfResponse(response) {
  return (
    response.contentType.includes("application/pdf") ||
    response.body.subarray(0, 4).toString("utf8") === "%PDF"
  );
}

function isHtmlResponse(response) {
  return response.contentType.includes("text/html") || looksLikeHtml(response.body);
}

function isTextLikeResponse(response) {
  return (
    response.contentType.includes("text/") ||
    response.contentType.includes("application/atom+xml") ||
    response.contentType.includes("application/xml") ||
    response.contentType.includes("application/xhtml+xml") ||
    looksLikeHtml(response.body)
  );
}

function looksLikeHtml(buffer) {
  const start = buffer.subarray(0, 256).toString("utf8").toLowerCase();
  return start.includes("<!doctype html") || start.includes("<html");
}

function isRedirectStatus(status) {
  return [301, 302, 303, 307, 308].includes(status);
}

function normalizeContentType(value) {
  return String(value || "").split(";")[0].trim().toLowerCase();
}

function sizeErrorForContentType(contentType) {
  const normalized = normalizeContentType(contentType);
  if (normalized.includes("pdf")) return "This PDF is too large for Paper V0.";
  return "This paper page is too large for Paper V0.";
}

function safePublicUrl(value, baseUrl) {
  try {
    return parsePublicHttpUrl(new URL(value, baseUrl).href);
  } catch {
    return null;
  }
}

function tag(xml, name) {
  return firstMatch(xml, new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, "i"));
}

function trimAfterReferences(text) {
  const match = text.match(/\n(?:references|bibliography)\n/i);
  return match ? text.slice(0, match.index).trim() : text;
}

function isBoilerplateLine(line) {
  const normalized = line.toLowerCase();
  return (
    normalized === "download pdf" ||
    normalized === "view pdf" ||
    normalized === "share" ||
    normalized === "sign in" ||
    normalized === "skip to content" ||
    normalized.startsWith("cookies") ||
    normalized.startsWith("javascript is disabled")
  );
}

function cleanText(value) {
  return decodeEntities(String(value || "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function decodeUtf8(buffer) {
  return new TextDecoder("utf-8", { fatal: false }).decode(buffer);
}

function decodeEntities(value) {
  return String(value || "")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'");
}
