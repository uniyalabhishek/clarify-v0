import net from "node:net";

import { parseYouTubeUrl } from "./youtube-url.mjs";

const ARXIV_HOSTS = new Set(["arxiv.org", "www.arxiv.org"]);
const PRIVATE_HOSTS = new Set(["localhost", "localhost.localdomain", "0.0.0.0"]);

export function classifySourceUrl(value) {
  const youtube = parseYouTubeUrl(value);
  if (youtube) {
    return {
      type: "youtube",
      canonicalUrl: youtube.canonicalUrl,
      videoId: youtube.videoId
    };
  }

  const url = parsePublicHttpUrl(value);
  if (!url) return null;

  const arxiv = parseArxivUrl(url);
  if (arxiv) {
    return {
      type: "paper",
      provider: "arxiv",
      modeHint: "arxiv",
      arxivId: arxiv.arxivId,
      canonicalUrl: `https://arxiv.org/abs/${arxiv.arxivId}`
    };
  }

  return {
    type: "paper",
    provider: "generic",
    modeHint: looksLikePdfUrl(url) ? "direct-pdf" : "html",
    canonicalUrl: url.href
  };
}

export function parsePublicHttpUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    if (!["http:", "https:"].includes(url.protocol)) return null;
    if (url.username || url.password) return null;

    const host = normalizeHost(url.hostname);
    if (!host || isPrivateHost(host)) return null;

    return url;
  } catch {
    return null;
  }
}

export function parseArxivUrl(url) {
  const host = normalizeHost(url.hostname);
  if (!ARXIV_HOSTS.has(host)) return null;

  const [kind, ...idParts] = url.pathname.split("/").filter(Boolean);
  const rawId = idParts.join("/");
  if (!["abs", "pdf", "html"].includes(kind) || !rawId) return null;

  const arxivId = cleanArxivId(rawId.replace(/\.pdf$/i, ""));
  return arxivId ? { arxivId, kind } : null;
}

function looksLikePdfUrl(url) {
  return /\.pdf$/i.test(url.pathname);
}

function cleanArxivId(value) {
  const id = String(value || "").trim();
  const withoutVersion = id.replace(/v\d+$/i, "");

  if (/^\d{4}\.\d{4,6}$/.test(withoutVersion)) return withoutVersion;
  if (/^[a-z-]+(?:\.[A-Z]{2})?\/\d{7}$/i.test(withoutVersion)) {
    return withoutVersion;
  }

  return null;
}

function normalizeHost(value) {
  return String(value || "")
    .trim()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();
}

function isPrivateHost(host) {
  if (PRIVATE_HOSTS.has(host) || host.endsWith(".localhost") || host.endsWith(".local")) {
    return true;
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4) return isPrivateIpv4(host);
  if (ipVersion === 6) return isPrivateIpv6(host);

  return false;
}

function isPrivateIpv4(host) {
  const [a, b] = host.split(".").map((part) => Number(part));
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

function isPrivateIpv6(host) {
  return (
    host === "::1" ||
    host === "::" ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("fe80:")
  );
}
