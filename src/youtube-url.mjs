const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "m.youtube.com",
  "youtu.be",
  "youtube-nocookie.com"
]);

export function parseYouTubeUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    const host = url.hostname.replace(/^www\./, "");
    if (!YOUTUBE_HOSTS.has(host)) return null;

    const videoId = extractVideoId(url, host);
    if (!videoId) return null;

    return {
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      videoId
    };
  } catch {
    return null;
  }
}

function extractVideoId(url, host) {
  if (host === "youtu.be") {
    return cleanVideoId(url.pathname.slice(1).split("/")[0]);
  }

  if (url.pathname === "/watch") {
    return cleanVideoId(url.searchParams.get("v"));
  }

  const pathParts = url.pathname.split("/").filter(Boolean);
  const knownPrefixes = new Set(["embed", "shorts", "live"]);
  if (knownPrefixes.has(pathParts[0])) {
    return cleanVideoId(pathParts[1]);
  }

  return null;
}

function cleanVideoId(value) {
  const id = String(value || "").trim();
  return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
}
