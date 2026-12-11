import type {
  CitationMeta,
  GitHubMeta,
  MapMeta,
  SocialPostMeta,
  UnfurledLink,
} from "../types.js";

export interface SpecialUnfurlDeps {
  dataDir: string;
  fetchedAt: string;
  fetchText: (url: string, accept?: string) => Promise<string | null>;
  cacheImage: (imgUrl: string, baseUrl: string) => Promise<string | null>;
  /** Saves the first of these addresses that gives a video; null when none does (or when it comes later). */
  cacheVideo?: (addresses: string[], filenameHint: string, isGif: boolean) => Promise<string | null>;
  decodeEntities: (s: string) => string;
}

/** X's video host, by https, with no user name, password or port: the only place a post's video comes from. */
export function isXVideoAddress(a: string): boolean {
  try {
    const u = new URL(a);
    return u.protocol === "https:" && u.hostname === "video.twimg.com" && !u.username && !u.password && !u.port;
  } catch {
    return false;
  }
}

/**
 * A post's mp4 addresses in the order to try: those at or under 2.6 Mbps highest first, then
 * those above lowest first.
 */
export function mp4Variants(variants: unknown): string[] {
  if (!Array.isArray(variants)) return [];
  const mp4s: Array<{ url: string; bitrate: number }> = [];
  for (const v of variants) {
    if (!v || typeof v !== "object") continue;
    const url = typeof v.url === "string" ? v.url : typeof v.src === "string" ? v.src : "";
    if (!url) continue;
    const ct = String(v.content_type || v.type || "").toLowerCase();
    let isMp4 = ct === "video/mp4";
    if (!ct) {
      try {
        isMp4 = new URL(url).pathname.toLowerCase().endsWith(".mp4");
      } catch {
        isMp4 = false;
      }
    }
    if (!isMp4) continue;
    const bitrate = typeof v.bitrate === "number" && Number.isFinite(v.bitrate) ? v.bitrate : 1_000_000;
    mp4s.push({ url, bitrate });
  }
  const under = mp4s.filter((v) => v.bitrate <= 2_600_000).sort((a, b) => b.bitrate - a.bitrate);
  const over = mp4s.filter((v) => v.bitrate > 2_600_000).sort((a, b) => a.bitrate - b.bitrate);
  return [...under, ...over].map((v) => v.url);
}

function stripTagsToText(html: string, decode: (s: string) => string): string {
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return withBreaks
    .split("\n")
    .map((l) => decode(l).trim())
    .filter(Boolean)
    .join("\n")
    .trim();
}

function xmlTag(xml: string, tag: string): string | undefined {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = xml.match(re);
  return m?.[1]?.trim();
}

function xmlAllTags(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi");
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    if (m[1]?.trim()) out.push(m[1].trim());
  }
  return out;
}

export function buildCitationStrings(meta: {
  source: "arxiv" | "doi" | "pubmed";
  identifier: string;
  title: string;
  authors: string[];
  year?: string;
  venue?: string;
  url: string;
}): { apa: string; bibtex: string } {
  const cleanTitle = meta.title.replace(/\s+/g, " ").trim();
  const yr = meta.year || "n.d.";
  const authorStr =
    meta.authors.length === 0
      ? "Unknown Author"
      : meta.authors.length <= 6
        ? meta.authors.join(", ")
        : `${meta.authors.slice(0, 6).join(", ")}, et al.`;
  const venuePart = meta.venue ? ` ${meta.venue}.` : "";
  const idPart =
    meta.source === "doi"
      ? ` ${meta.url}`
      : meta.source === "arxiv"
        ? ` arXiv:${meta.identifier}. ${meta.url}`
        : ` PMID: ${meta.identifier}. ${meta.url}`;
  const apa = `${authorStr} (${yr}). ${cleanTitle}.${venuePart}${idPart}`.replace(/\.\./g, ".");

  const firstSurname = (meta.authors[0] || "paper")
    .split(/\s+/)
    .pop()!
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "") || "paper";
  const firstWord =
    cleanTitle
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .split(/\s+/)
      .find((w) => w.length > 3) || "work";
  const citeKey = `${firstSurname}${yr.replace(/\D/g, "") || "nd"}${firstWord}`;
  const bibAuthors = meta.authors.join(" and ") || "Unknown";
  const entryType = meta.source === "arxiv" && !meta.venue ? "misc" : "article";
  const bibLines = [
    `@${entryType}{${citeKey},`,
    `  title = {${cleanTitle}},`,
    `  author = {${bibAuthors}},`,
    ...(meta.year ? [`  year = {${meta.year}},`] : []),
    ...(meta.venue ? [`  journal = {${meta.venue}},`] : []),
    ...(meta.source === "doi" ? [`  doi = {${meta.identifier}},`] : []),
    ...(meta.source === "arxiv" ? [`  eprint = {${meta.identifier}},`, `  archivePrefix = {arXiv},`] : []),
    `  url = {${meta.url}}`,
    `}`,
  ];
  return { apa, bibtex: bibLines.join("\n") };
}

/**
 * Parses Map URLs (Google Maps, Apple Maps, OpenStreetMap) without needing external API keys.
 */
export function parseMapUrl(rawUrl: string): MapMeta | null {
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");

  // 1. OpenStreetMap: openstreetmap.org/#map=15/38.7139/-9.1394 or ?mlat=..&mlon=.. or /search?query=..
  if (host === "openstreetmap.org" || host === "osm.org") {
    const hashMatch = u.hash.match(/map=(\d+)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/);
    const mlat = u.searchParams.get("mlat");
    const mlon = u.searchParams.get("mlon");
    const q = (u.searchParams.get("query") || u.searchParams.get("q") || "").trim();
    const lat = hashMatch ? Number(hashMatch[2]) : mlat ? Number(mlat) : undefined;
    const lon = hashMatch ? Number(hashMatch[3]) : mlon ? Number(mlon) : undefined;
    const zoom = hashMatch ? Number(hashMatch[1]) : 13;
    if (lat !== undefined && lon !== undefined && Number.isFinite(lat) && Number.isFinite(lon)) {
      return {
        label: q || `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
        lat,
        lon,
        zoom,
      };
    }
    if (q) {
      return { label: q, query: q, zoom };
    }
  }

  // 2. Google Maps: google.com/maps/place/Name/@38.7139,-9.1394,15z or maps.google.com/?q=lat,lon
  if (
    (host.startsWith("google.") && u.pathname.startsWith("/maps")) ||
    host.startsWith("maps.google.")
  ) {
    const atMatch = (u.pathname + u.hash).match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?)z)?/);
    const placeMatch = u.pathname.match(/\/maps\/place\/([^/@]+)/);
    const q = u.searchParams.get("q") || u.searchParams.get("query") || "";
    const qCoord = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    const lat = atMatch ? Number(atMatch[1]) : qCoord ? Number(qCoord[1]) : undefined;
    const lon = atMatch ? Number(atMatch[2]) : qCoord ? Number(qCoord[2]) : undefined;
    const zoom = atMatch?.[3] ? Math.round(Number(atMatch[3])) : 14;
    const placeName = placeMatch?.[1]
      ? decodeURIComponent(placeMatch[1].replace(/\+/g, " "))
      : q || (lat !== undefined && lon !== undefined ? `${lat.toFixed(4)}, ${lon.toFixed(4)}` : "Google Maps");
    return {
      label: placeName,
      ...(lat !== undefined && Number.isFinite(lat) ? { lat } : {}),
      ...(lon !== undefined && Number.isFinite(lon) ? { lon } : {}),
      zoom,
      ...(q ? { query: q } : {}),
    };
  }

  // 3. Apple Maps: maps.apple.com/?ll=38.7139,-9.1394&q=Lisbon
  if (host === "maps.apple.com") {
    const ll = (u.searchParams.get("ll") || u.searchParams.get("sll") || "").split(",");
    const q = u.searchParams.get("q") || u.searchParams.get("address") || "";
    const lat = ll.length === 2 ? Number(ll[0]) : undefined;
    const lon = ll.length === 2 ? Number(ll[1]) : undefined;
    return {
      label: q || (lat !== undefined && lon !== undefined ? `${lat.toFixed(4)}, ${lon.toFixed(4)}` : "Apple Maps"),
      ...(lat !== undefined && Number.isFinite(lat) ? { lat } : {}),
      ...(lon !== undefined && Number.isFinite(lon) ? { lon } : {}),
      zoom: Number(u.searchParams.get("z") || 14) || 14,
      ...(q ? { query: q } : {}),
    };
  }

  return null;
}

/**
 * Recognizes Spotify, SoundCloud, and Apple Podcasts URLs for inline audio playback.
 */
export function isEmbedAudioUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "open.spotify.com" && /^\/(?:intl-[a-z-]+\/)?(?:track|album|playlist|episode|show)\/[A-Za-z0-9]+/.test(u.pathname)) {
      return true;
    }
    if (host === "soundcloud.com" && u.pathname.split("/").filter(Boolean).length >= 2) {
      return true;
    }
    if (host === "podcasts.apple.com" && u.pathname.includes("/podcast/")) {
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export async function tryUnfurlSpecialUrl(
  rawUrl: string,
  deps: SpecialUnfurlDeps,
): Promise<UnfurledLink | null> {
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  const proto = u.protocol;
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const parts = u.pathname.split("/").filter(Boolean);

  // ---- 1. Map URLs (OpenStreetMap, Google Maps, Apple Maps) ----
  const mapInfo = parseMapUrl(rawUrl);
  if (mapInfo) {
    if ((mapInfo.lat === undefined || mapInfo.lon === undefined) && mapInfo.query) {
      const geoRaw = await deps.fetchText(
        `${proto}//nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(mapInfo.query)}`,
        "application/json",
      );
      if (geoRaw) {
        try {
          const hits = JSON.parse(geoRaw) as Array<{ lat?: string; lon?: string; display_name?: string; name?: string }>;
          const hit = Array.isArray(hits) ? hits[0] : undefined;
          const glat = hit?.lat ? Number(hit.lat) : NaN;
          const glon = hit?.lon ? Number(hit.lon) : NaN;
          if (Number.isFinite(glat) && Number.isFinite(glon)) {
            mapInfo.lat = glat;
            mapInfo.lon = glon;
            if (hit?.name && mapInfo.label === mapInfo.query) {
              mapInfo.label = hit.display_name ? hit.display_name.split(",").slice(0, 2).join(",").trim() : hit.name;
            }
          }
        } catch {
          // keep fallback query map card
        }
      }
    }
    return {
      url: rawUrl,
      domain: u.hostname,
      kind: "map",
      title: mapInfo.label,
      description:
        mapInfo.lat !== undefined && mapInfo.lon !== undefined
          ? `${mapInfo.lat.toFixed(5)}, ${mapInfo.lon.toFixed(5)}`
          : mapInfo.query,
      map: mapInfo,
      fetchedAt: deps.fetchedAt,
    };
  }

  // ---- 2. Academic Citations: arXiv, DOI, PubMed ----
  // 2a. arXiv (/abs/<id>)
  if ((host === "arxiv.org" || host === "export.arxiv.org") && parts[0] === "abs" && parts[1]) {
    const arxivId = parts.slice(1).join("/").replace(/\.pdf$/i, "");
    const xml = await deps.fetchText(
      `${proto}//export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivId)}`,
      "application/atom+xml,text/xml",
    );
    if (xml) {
      const entry = xmlTag(xml, "entry") || "";
      const rawTitle = xmlTag(entry, "title");
      if (rawTitle) {
        const title = deps.decodeEntities(rawTitle.replace(/\s+/g, " "));
        const authorBlocks = xmlAllTags(entry, "author");
        const authors = authorBlocks
          .map((b) => xmlTag(b, "name"))
          .filter((n): n is string => Boolean(n))
          .map((n) => deps.decodeEntities(n));
        const published = xmlTag(entry, "published") || "";
        const year = published.slice(0, 4) || undefined;
        const abstract = deps.decodeEntities((xmlTag(entry, "summary") || "").replace(/\s+/g, " "));
        const pdfUrl = `${proto}//arxiv.org/pdf/${arxivId}.pdf`;
        const { apa, bibtex } = buildCitationStrings({
          source: "arxiv",
          identifier: arxivId,
          title,
          authors,
          year,
          venue: `arXiv:${arxivId}`,
          url: rawUrl,
        });
        const citation: CitationMeta = {
          source: "arxiv",
          identifier: arxivId,
          title,
          authors,
          ...(year ? { year } : {}),
          venue: "arXiv",
          ...(abstract ? { abstract } : {}),
          pdfUrl,
          apa,
          bibtex,
        };
        return {
          url: rawUrl,
          domain: u.hostname,
          kind: "citation",
          title,
          description: abstract ? abstract.slice(0, 360) : apa,
          siteName: "arXiv",
          citation,
          fetchedAt: deps.fetchedAt,
        };
      }
    }
  }

  // 2b. DOI (doi.org/10.* or dx.doi.org/10.*)
  if ((host === "doi.org" || host === "dx.doi.org") && /^\/10\.\d{4,9}\//.test(u.pathname)) {
    const doi = decodeURIComponent(u.pathname.slice(1));
    const jsonRaw = await deps.fetchText(
      `${proto}//api.crossref.org/works/${encodeURIComponent(doi)}`,
      "application/json",
    );
    if (jsonRaw) {
      try {
        const parsed = JSON.parse(jsonRaw) as { message?: Record<string, unknown> };
        const msg = parsed.message;
        if (msg) {
          const titleArr = Array.isArray(msg.title) ? msg.title : [];
          const title = deps.decodeEntities(String(titleArr[0] || doi));
          const rawAuthors = Array.isArray(msg.author) ? (msg.author as Array<Record<string, unknown>>) : [];
          const authors = rawAuthors
            .map((a) => [a.given, a.family].filter(Boolean).join(" ").trim() || String(a.name || ""))
            .filter(Boolean);
          const issued = (msg.issued as { "date-parts"?: number[][] } | undefined)?.["date-parts"]?.[0]?.[0];
          const year = issued ? String(issued) : undefined;
          const venueArr = Array.isArray(msg["container-title"]) ? msg["container-title"] : [];
          const venue = venueArr[0] ? deps.decodeEntities(String(venueArr[0])) : undefined;
          const rawAbs = typeof msg.abstract === "string" ? stripTagsToText(msg.abstract, deps.decodeEntities) : undefined;
          const { apa, bibtex } = buildCitationStrings({
            source: "doi",
            identifier: doi,
            title,
            authors,
            year,
            venue,
            url: rawUrl,
          });
          const citation: CitationMeta = {
            source: "doi",
            identifier: doi,
            title,
            authors,
            ...(year ? { year } : {}),
            ...(venue ? { venue } : {}),
            ...(rawAbs ? { abstract: rawAbs } : {}),
            apa,
            bibtex,
          };
          return {
            url: rawUrl,
            domain: u.hostname,
            kind: "citation",
            title,
            description: rawAbs ? rawAbs.slice(0, 360) : apa,
            siteName: venue || "DOI",
            citation,
            fetchedAt: deps.fetchedAt,
          };
        }
      } catch {
        // fall through
      }
    }
  }

  // 2c. PubMed (pubmed.ncbi.nlm.nih.gov/<pmid> or ncbi.nlm.nih.gov/pubmed/<pmid>)
  const pmidMatch =
    host === "pubmed.ncbi.nlm.nih.gov" && /^\d+$/.test(parts[0] || "")
      ? parts[0]!
      : host.endsWith("ncbi.nlm.nih.gov") && parts[0] === "pubmed" && /^\d+$/.test(parts[1] || "")
        ? parts[1]!
        : null;
  if (pmidMatch) {
    const sumRaw = await deps.fetchText(
      `${proto}//eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${pmidMatch}&retmode=json`,
      "application/json",
    );
    if (sumRaw) {
      try {
        const sumJson = JSON.parse(sumRaw) as { result?: Record<string, Record<string, unknown>> };
        const rec = sumJson.result?.[pmidMatch];
        if (rec && rec.title) {
          const title = deps.decodeEntities(String(rec.title).replace(/\.$/, ""));
          const rawAuthors = Array.isArray(rec.authors) ? (rec.authors as Array<{ name?: string }>) : [];
          const authors = rawAuthors.map((a) => String(a.name || "").trim()).filter(Boolean);
          const pubdate = String(rec.pubdate || "");
          const year = pubdate.match(/\b(19|20)\d{2}\b/)?.[0];
          const venue = String(rec.fulljournalname || rec.source || "").trim() || undefined;
          let abstract: string | undefined;
          const xmlRaw = await deps.fetchText(
            `${proto}//eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&id=${pmidMatch}&retmode=xml`,
            "text/xml",
          );
          if (xmlRaw) {
            const absParts = xmlAllTags(xmlRaw, "AbstractText").map((p) => stripTagsToText(p, deps.decodeEntities));
            if (absParts.length > 0) abstract = absParts.join("\n");
          }
          const { apa, bibtex } = buildCitationStrings({
            source: "pubmed",
            identifier: pmidMatch,
            title,
            authors,
            year,
            venue,
            url: rawUrl,
          });
          const citation: CitationMeta = {
            source: "pubmed",
            identifier: pmidMatch,
            title,
            authors,
            ...(year ? { year } : {}),
            ...(venue ? { venue } : {}),
            ...(abstract ? { abstract } : {}),
            apa,
            bibtex,
          };
          return {
            url: rawUrl,
            domain: u.hostname,
            kind: "citation",
            title,
            description: abstract ? abstract.slice(0, 360) : apa,
            siteName: venue || "PubMed",
            citation,
            fetchedAt: deps.fetchedAt,
          };
        }
      } catch {
        // fall through
      }
    }
  }

  // ---- 3. Social Posts: X / Twitter, Bluesky, Reddit, TikTok ----
  // 3a. X / Twitter
  if ((host === "x.com" || host === "twitter.com" || host === "mobile.twitter.com") && parts[1] === "status" && /^\d+$/.test(parts[2] || "")) {
    const handle = parts[0]!;
    const tweetId = parts[2]!;
    const synRaw = await deps.fetchText(
      `${proto}//cdn.syndication.twimg.com/tweet-result?id=${tweetId}&token=a`,
      "application/json",
    );
    if (synRaw) {
      try {
        const syn = JSON.parse(synRaw) as Record<string, any>;
        if (syn && typeof syn.text === "string") {
          const authorName = String(syn.user?.name || handle);
          const authorHandle = `@${syn.user?.screen_name || handle}`;
          const media: any[] = Array.isArray(syn.mediaDetails) ? syn.mediaDetails : [];
          let text = deps.decodeEntities(syn.text);
          for (const m of media) if (typeof m?.url === "string" && m.url) text = text.split(m.url).join("");
          text = text.trimEnd();
          const mediaUrl =
            syn.mediaDetails?.[0]?.media_url_https ||
            syn.photos?.[0]?.url ||
            syn.video?.poster ||
            null;
          const vid = media.find((m) => m?.type === "video" || m?.type === "animated_gif");
          let tries = mp4Variants(vid?.video_info?.variants);
          if (!tries.length) tries = mp4Variants(syn.video?.variants);
          tries = tries.filter(isXVideoAddress).slice(0, 3);
          const saveVideo = async (): Promise<string | null> =>
            deps.cacheVideo && tries.length ? deps.cacheVideo(tries, `x-${tweetId}.mp4`, vid?.type === "animated_gif") : null;
          const [previewAssetId, videoAssetId] = await Promise.all([
            mediaUrl ? deps.cacheImage(String(mediaUrl), rawUrl) : null,
            saveVideo(),
          ]);
          const likes = typeof syn.favorite_count === "number" ? `♥ ${syn.favorite_count.toLocaleString()}` : "";
          const replies = typeof syn.conversation_count === "number" ? `💬 ${syn.conversation_count.toLocaleString()}` : "";
          const stats = [likes, replies].filter(Boolean).join(" · ") || undefined;
          const publishedAt = typeof syn.created_at === "string" ? syn.created_at.slice(0, 10) : undefined;
          const social: SocialPostMeta = {
            platform: "x",
            authorName,
            authorHandle,
            text,
            ...(publishedAt ? { publishedAt } : {}),
            ...(stats ? { stats } : {}),
            ...(videoAssetId ? { videoAssetId } : {}),
            ...(videoAssetId && vid?.type === "animated_gif" ? { isGif: true } : {}),
          };
          return {
            url: rawUrl,
            domain: "x.com",
            kind: "social",
            title: `${authorName} (${authorHandle}) on X`,
            description: text,
            siteName: "X",
            previewAssetId,
            social,
            fetchedAt: deps.fetchedAt,
          };
        }
      } catch {
        // try oEmbed fallback
      }
    }
    const oemRaw = await deps.fetchText(
      `${proto}//publish.twitter.com/oembed?url=${encodeURIComponent(`${proto}//twitter.com/${handle}/status/${tweetId}`)}&omit_script=true`,
      "application/json",
    );
    if (oemRaw) {
      try {
        const oem = JSON.parse(oemRaw) as { author_name?: string; html?: string };
        const pInner = oem.html?.match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1] || oem.html || "";
        const text = stripTagsToText(pInner, deps.decodeEntities);
        const authorName = String(oem.author_name || handle);
        const social: SocialPostMeta = {
          platform: "x",
          authorName,
          authorHandle: `@${handle}`,
          text,
        };
        return {
          url: rawUrl,
          domain: "x.com",
          kind: "social",
          title: `${authorName} (@${handle}) on X`,
          description: text,
          siteName: "X",
          previewAssetId: null,
          social,
          fetchedAt: deps.fetchedAt,
        };
      } catch {
        // fall through
      }
    }
  }

  // 3b. Bluesky (bsky.app/profile/<actor>/post/<rkey>)
  if (host === "bsky.app" && parts[0] === "profile" && parts[1] && parts[2] === "post" && parts[3]) {
    const actor = parts[1];
    const rkey = parts[3];
    const atUri = `at://${actor}/app.bsky.feed.post/${rkey}`;
    const bskyRaw = await deps.fetchText(
      `${proto}//public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=${encodeURIComponent(atUri)}&depth=0`,
      "application/json",
    );
    if (bskyRaw) {
      try {
        const parsed = JSON.parse(bskyRaw) as Record<string, any>;
        const post = parsed?.thread?.post;
        if (post) {
          const authorName = String(post.author?.displayName || post.author?.handle || actor);
          const authorHandle = `@${post.author?.handle || actor}`;
          const text = String(post.record?.text || "");
          const imgUrl =
            post.embed?.images?.[0]?.fullsize ||
            post.embed?.images?.[0]?.thumb ||
            post.embed?.media?.images?.[0]?.fullsize ||
            null;
          const previewAssetId = imgUrl ? await deps.cacheImage(String(imgUrl), rawUrl) : null;
          const stats = [
            typeof post.likeCount === "number" ? `♥ ${post.likeCount.toLocaleString()}` : "",
            typeof post.repostCount === "number" ? `↻ ${post.repostCount.toLocaleString()}` : "",
          ]
            .filter(Boolean)
            .join(" · ") || undefined;
          const publishedAt =
            typeof post.record?.createdAt === "string" ? post.record.createdAt.slice(0, 10) : undefined;
          const social: SocialPostMeta = {
            platform: "bluesky",
            authorName,
            authorHandle,
            text,
            ...(publishedAt ? { publishedAt } : {}),
            ...(stats ? { stats } : {}),
          };
          return {
            url: rawUrl,
            domain: "bsky.app",
            kind: "social",
            title: `${authorName} (${authorHandle}) on Bluesky`,
            description: text,
            siteName: "Bluesky",
            previewAssetId,
            social,
            fetchedAt: deps.fetchedAt,
          };
        }
      } catch {
        // fall through
      }
    }
  }

  // 3c. Reddit (reddit.com/r/<sub>/comments/<id>...)
  if ((host === "reddit.com" || host === "old.reddit.com") && parts[0] === "r" && parts[1] && parts[2] === "comments" && parts[3]) {
    const sub = parts[1];
    const postId = parts[3];
    const redRaw = await deps.fetchText(
      `${proto}//www.reddit.com/r/${encodeURIComponent(sub)}/comments/${encodeURIComponent(postId)}.json?raw_json=1`,
      "application/json",
    );
    if (redRaw) {
      try {
        const listing = JSON.parse(redRaw) as any[];
        const d = listing?.[0]?.data?.children?.[0]?.data;
        if (d && d.title) {
          const title = String(d.title);
          const selftext = typeof d.selftext === "string" ? d.selftext.trim().slice(0, 1200) : "";
          const text = selftext ? `${title}\n\n${selftext}` : title;
          const imgCandidate =
            (typeof d.url_overridden_by_dest === "string" && /\.(?:png|jpe?g|gif|webp)$/i.test(d.url_overridden_by_dest)
              ? d.url_overridden_by_dest
              : d.preview?.images?.[0]?.source?.url) || null;
          const previewAssetId = imgCandidate ? await deps.cacheImage(String(imgCandidate), rawUrl) : null;
          const stats = [
            typeof d.score === "number" ? `▲ ${d.score.toLocaleString()}` : "",
            typeof d.num_comments === "number" ? `💬 ${d.num_comments.toLocaleString()}` : "",
          ]
            .filter(Boolean)
            .join(" · ") || undefined;
          const social: SocialPostMeta = {
            platform: "reddit",
            authorName: `r/${sub}`,
            authorHandle: d.author ? `u/${d.author}` : undefined,
            text,
            ...(stats ? { stats } : {}),
          };
          return {
            url: rawUrl,
            domain: "reddit.com",
            kind: "social",
            title,
            description: text.slice(0, 360),
            siteName: `r/${sub}`,
            previewAssetId,
            social,
            fetchedAt: deps.fetchedAt,
          };
        }
      } catch {
        // try oEmbed
      }
    }
    const oemRaw = await deps.fetchText(
      `${proto}//www.reddit.com/oembed?url=${encodeURIComponent(rawUrl)}`,
      "application/json",
    );
    if (oemRaw) {
      try {
        const oem = JSON.parse(oemRaw) as { title?: string; author_name?: string };
        if (oem.title) {
          const social: SocialPostMeta = {
            platform: "reddit",
            authorName: `r/${sub}`,
            authorHandle: oem.author_name ? `u/${oem.author_name}` : undefined,
            text: oem.title,
          };
          return {
            url: rawUrl,
            domain: "reddit.com",
            kind: "social",
            title: oem.title,
            description: oem.title,
            siteName: `r/${sub}`,
            previewAssetId: null,
            social,
            fetchedAt: deps.fetchedAt,
          };
        }
      } catch {
        // fall through
      }
    }
  }

  // 3d. TikTok (tiktok.com/@<user>/video/<id>)
  if (host === "tiktok.com" && (parts[1] === "video" || parts[0] === "t")) {
    const oemRaw = await deps.fetchText(
      `${proto}//www.tiktok.com/oembed?url=${encodeURIComponent(rawUrl)}`,
      "application/json",
    );
    if (oemRaw) {
      try {
        const oem = JSON.parse(oemRaw) as {
          title?: string;
          author_name?: string;
          author_unique_id?: string;
          thumbnail_url?: string;
        };
        const authorName = String(oem.author_name || parts[0]?.replace(/^@/, "") || "TikTok");
        const handle = oem.author_unique_id
          ? `@${oem.author_unique_id}`
          : parts[0]?.startsWith("@")
            ? parts[0]
            : undefined;
        const text = String(oem.title || "");
        const previewAssetId = oem.thumbnail_url ? await deps.cacheImage(oem.thumbnail_url, rawUrl) : null;
        const social: SocialPostMeta = {
          platform: "tiktok",
          authorName,
          ...(handle ? { authorHandle: handle } : {}),
          text,
        };
        return {
          url: rawUrl,
          domain: "tiktok.com",
          kind: "social",
          title: `${authorName} on TikTok`,
          description: text,
          siteName: "TikTok",
          previewAssetId,
          social,
          fetchedAt: deps.fetchedAt,
        };
      } catch {
        // fall through
      }
    }
  }

  // ---- 4. GitHub Native Cards: Repo, Issue, PR, File with #L10-L25 ----
  if (host === "github.com" && parts.length >= 2) {
    const owner = parts[0]!;
    const repo = parts[1]!;
    const fullRepo = `${owner}/${repo}`;

    // 4a. File blob with optional #L10-L25 line range
    if (parts[2] === "blob" && parts.length >= 5) {
      const ref = parts[3]!;
      const filePath = parts.slice(4).join("/");
      const hashMatch = u.hash.match(/^#L(\d+)(?:-L?(\d+))?$/i);
      const lineStart = hashMatch ? Math.max(1, Number(hashMatch[1])) : 1;
      const lineEnd = hashMatch
        ? Math.max(lineStart, Number(hashMatch[2] || hashMatch[1]))
        : lineStart + 27;
      const rawCode = await deps.fetchText(
        `${proto}//raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(ref)}/${filePath.split("/").map(encodeURIComponent).join("/")}`,
        "text/plain",
      );
      if (rawCode !== null) {
        const codeLines = rawCode.replace(/\r\n/g, "\n").split("\n");
        const sliced = codeLines.slice(lineStart - 1, Math.min(codeLines.length, Math.min(lineEnd, lineStart + 45)));
        const ext = (filePath.split(".").pop() || "").toLowerCase();
        const github: GitHubMeta = {
          kind: "blob",
          repo: fullRepo,
          title: `${filePath}${hashMatch ? ` (L${lineStart}${lineEnd > lineStart ? `–L${lineEnd}` : ""})` : ""}`,
          filePath,
          lineStart,
          lineEnd: lineStart + sliced.length - 1,
          language: ext,
          codeSnippet: sliced.join("\n"),
        };
        return {
          url: rawUrl,
          domain: "github.com",
          kind: "github",
          title: `${fullRepo} · ${github.title}`,
          description: sliced.slice(0, 6).join("\n"),
          siteName: "GitHub",
          github,
          fetchedAt: deps.fetchedAt,
        };
      }
    }

    // 4b. Issue or Pull Request
    if ((parts[2] === "issues" || parts[2] === "pull") && /^\d+$/.test(parts[3] || "")) {
      const num = Number(parts[3]);
      const isPr = parts[2] === "pull";
      const apiRaw = await deps.fetchText(
        `${proto}//api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${num}`,
        "application/vnd.github+json",
      );
      if (apiRaw) {
        try {
          const item = JSON.parse(apiRaw) as Record<string, any>;
          if (item && item.title) {
            const state = item.pull_request?.merged_at ? "merged" : String(item.state || "open");
            const body = typeof item.body === "string" ? item.body.trim().slice(0, 900) : undefined;
            const github: GitHubMeta = {
              kind: isPr ? "pr" : "issue",
              repo: fullRepo,
              number: num,
              title: String(item.title),
              state,
              author: item.user?.login ? `@${item.user.login}` : undefined,
              ...(body ? { body } : {}),
            };
            return {
              url: rawUrl,
              domain: "github.com",
              kind: "github",
              title: `${item.title} · ${fullRepo}#${num}`,
              description: body ? body.slice(0, 320) : `${isPr ? "Pull Request" : "Issue"} #${num} (${state})`,
              siteName: "GitHub",
              github,
              fetchedAt: deps.fetchedAt,
            };
          }
        } catch {
          // fall through
        }
      }
    }

    // 4c. Repository root
    if (parts.length === 2) {
      const apiRaw = await deps.fetchText(
        `${proto}//api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
        "application/vnd.github+json",
      );
      if (apiRaw) {
        try {
          const r = JSON.parse(apiRaw) as Record<string, any>;
          if (r && r.full_name) {
            const desc = typeof r.description === "string" ? r.description.trim() : "";
            const github: GitHubMeta = {
              kind: "repo",
              repo: String(r.full_name),
              title: String(r.full_name),
              ...(typeof r.stargazers_count === "number" ? { stars: r.stargazers_count } : {}),
              ...(typeof r.language === "string" ? { language: r.language } : {}),
              ...(desc ? { body: desc } : {}),
            };
            return {
              url: rawUrl,
              domain: "github.com",
              kind: "github",
              title: String(r.full_name),
              ...(desc ? { description: desc } : {}),
              siteName: "GitHub",
              github,
              fetchedAt: deps.fetchedAt,
            };
          }
        } catch {
          // fall through
        }
      }
    }
  }

  // ---- 5. Music & Podcasts: Spotify, SoundCloud, Apple Podcasts ----
  if (isEmbedAudioUrl(rawUrl)) {
    let title = u.hostname;
    let previewAssetId: string | null = null;
    if (host === "open.spotify.com" || host === "soundcloud.com") {
      const oemEndpoint =
        host === "open.spotify.com"
          ? `${proto}//open.spotify.com/oembed?url=${encodeURIComponent(rawUrl)}`
          : `${proto}//soundcloud.com/oembed?format=json&url=${encodeURIComponent(rawUrl)}`;
      const oemRaw = await deps.fetchText(oemEndpoint, "application/json");
      if (oemRaw) {
        try {
          const oem = JSON.parse(oemRaw) as { title?: string; thumbnail_url?: string };
          if (oem.title) title = oem.title;
          if (oem.thumbnail_url) previewAssetId = await deps.cacheImage(oem.thumbnail_url, rawUrl);
        } catch {
          // ignore
        }
      }
    } else if (host === "podcasts.apple.com") {
      const slug = parts.find((p) => p !== "podcast" && !/^[a-z]{2}$/i.test(p) && !/^id\d+$/.test(p));
      if (slug) title = decodeURIComponent(slug.replace(/-/g, " "));
    }
    return {
      url: rawUrl,
      domain: u.hostname,
      kind: "embed_audio",
      title,
      siteName: host === "open.spotify.com" ? "Spotify" : host === "soundcloud.com" ? "SoundCloud" : "Apple Podcasts",
      previewAssetId,
      fetchedAt: deps.fetchedAt,
    };
  }

  // ---- 6. Google Docs & Google Slides Page Strip ----
  if (host === "docs.google.com" && (parts[0] === "document" || parts[0] === "presentation") && parts[1] === "d" && parts[2]) {
    const gKind = parts[0];
    const gId = parts[2];
    const txtExport = await deps.fetchText(
      `${proto}//docs.google.com/${gKind}/d/${encodeURIComponent(gId)}/export?format=txt`,
      "text/plain",
    );
    if (txtExport && !txtExport.trimStart().startsWith("<!DOCTYPE") && !txtExport.trimStart().startsWith("<html")) {
      const cleanTxt = txtExport.replace(/\r\n/g, "\n").trim();
      const firstHeading = cleanTxt.split("\n").map((l) => l.trim()).find(Boolean) || (gKind === "presentation" ? "Google Slides" : "Google Doc");
      return {
        url: rawUrl,
        domain: "docs.google.com",
        kind: "webpage",
        title: firstHeading.slice(0, 120),
        description: cleanTxt.slice(0, 260),
        siteName: gKind === "presentation" ? "Google Slides" : "Google Docs",
        readableText: cleanTxt.slice(0, 14_000),
        previewAssetId: null,
        fetchedAt: deps.fetchedAt,
      };
    }
  }

  // ---- 7. Shared iCloud Apple Notes Links (icloud.com/notes/<token>) ----
  if (host === "icloud.com" && parts[0] === "notes" && parts[1]) {
    let title = "Shared Apple Note";
    let desc = "Shared iCloud Apple Note — click Open in Notes ↗ to view or edit.";
    let readableText: string | undefined;
    const html = await deps.fetchText(rawUrl, "text/html");
    if (html) {
      const ogTitle =
        html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
        html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
      const ogDesc = html.match(/<meta[^>]+(?:property=["']og:description["']|name=["']description["'])[^>]+content=["']([^"']+)["']/i)?.[1];
      if (ogTitle) {
        const cleaned = deps.decodeEntities(ogTitle).replace(/\s*[-–|]\s*iCloud.*$/i, "").trim();
        if (cleaned && !/^icloud(?:\s+notes)?$/i.test(cleaned)) title = cleaned;
      }
      if (ogDesc) {
        const cleanedD = deps.decodeEntities(ogDesc).trim();
        if (cleanedD) desc = cleanedD;
      }
      readableText = extractReadableArticleText(html, deps.decodeEntities, 8000);
    }
    return {
      url: rawUrl,
      domain: "icloud.com",
      kind: "apple_note",
      title,
      description: desc,
      siteName: "Apple Notes",
      readableText,
      appleNote: {
        title,
        folder: "iCloud Shared",
        sharedUrl: rawUrl,
      },
      previewAssetId: null,
      fetchedAt: deps.fetchedAt,
    };
  }

  return null;
}

/**
 * Zero-dependency readable article text extractor for HTML web pages, so AI Tinks wired to a
 * webpage link can read the article's actual prose rather than only its title.
 */
export function extractReadableArticleText(
  html: string,
  decodeEntities: (s: string) => string,
  maxChars = 10_000,
): string | undefined {
  let cleaned = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(?:script|style|noscript|svg|canvas|iframe|form|nav|footer|aside|header)\b[^>]*>[\s\S]*?<\/(?:script|style|noscript|svg|canvas|iframe|form|nav|footer|aside|header)>/gi, " ");

  const mainMatch =
    cleaned.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ??
    cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ??
    cleaned.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ??
    cleaned;
  cleaned = mainMatch;

  const blockRe = /<(h[1-4]|p|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  const paragraphs: string[] = [];
  let total = 0;
  let m: RegExpExecArray | null;

  while ((m = blockRe.exec(cleaned)) !== null) {
    const tag = m[1]!.toLowerCase();
    const inner = decodeEntities(m[2]!.replace(/<[^>]+>/g, " ")).trim();
    if (!inner) continue;
    // Skip tiny nav crumbs unless it's a heading
    if (!tag.startsWith("h") && inner.length < 28) continue;
    const formatted = tag.startsWith("h") ? `## ${inner}` : tag === "li" ? `- ${inner}` : inner;
    if (paragraphs[paragraphs.length - 1] === formatted) continue;
    paragraphs.push(formatted);
    total += formatted.length + 2;
    if (total >= maxChars) break;
  }

  if (paragraphs.length === 0) return undefined;
  const joined = paragraphs.join("\n\n").trim();
  return joined.length >= 40 ? joined.slice(0, maxChars) : undefined;
}
