import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { clientIp, createRateLimiter } from "@/lib/rateLimit";
import { isBlockedHostname, safeFetch } from "@/lib/ssrfGuard";
import { stripBetween, stripTags } from "@/lib/stripBetween";
import { charCount, hasAltAttr, isNoindex } from "@/lib/seoChecks";
import {
  canonicalOf,
  charsetOf,
  h1Texts,
  hasFaviconLink,
  hasJsonLdScript,
  langOf,
  rawMetaContent,
  scanHtml,
  tagsOf,
  titleOf,
  type Scan,
} from "@/lib/htmlScan";
import { readHtml } from "@/lib/pageBody";

const MAX_REQUESTS = 5;
const WINDOW_MS = 60_000;
const USER_AGENT = "miguelacm.es/seo-analyzer";

const checkRateLimit = createRateLimiter(MAX_REQUESTS, WINDOW_MS);

// Only public http(s) URLs. Internal addresses are refused here and again inside safeFetch.
function isPublicHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && !isBlockedHostname(url.hostname);
  } catch {
    return false;
  }
}

const schema = z.object({
  url: z.string().max(2000).refine(isPublicHttpUrl, "Enter a valid public http or https URL."),
});

export interface SeoCheck {
  id: string;
  label: string;
  passed: boolean;
  value?: string;
  tip?: string;
  impact: "high" | "medium" | "low";
  points: number;
  maxPoints: number;
}

export interface SeoResult {
  url: string;
  finalUrl: string;
  status: number;
  seo: {
    score: number;
    grade: string;
    checks: SeoCheck[];
    quickWins: SeoCheck[];
  };
}

function scoreToGrade(score: number): string {
  if (score >= 95) return "A+";
  if (score >= 85) return "A";
  if (score >= 75) return "B";
  if (score >= 65) return "C";
  if (score >= 55) return "D";
  return "F";
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…",
  laquo: "«", raquo: "»", copy: "©", reg: "®", iexcl: "¡", iquest: "¿",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", uuml: "ü",
  Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Ntilde: "Ñ", Uuml: "Ü",
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return NAMED_ENTITIES[e] ?? NAMED_ENTITIES[e.toLowerCase()] ?? m;
    const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
  });
}

function metaContent(scan: Scan, attr: string, val: string): string | undefined {
  const raw = rawMetaContent(scan, attr, val);
  return raw === undefined ? undefined : decodeEntities(raw);
}

function estimateWordCount(html: string): number {
  const text = stripTags(stripBetween(stripBetween(stripBetween(html, "<head", "</head>"), "<script", "</script>"), "<style", "</style>"))
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.split(/\s+/).length : 0;
}

function isTimeout(err: unknown): boolean {
  if (typeof err !== "object" || err === null || !("name" in err)) return false;
  return err.name === "TimeoutError" || err.name === "AbortError";
}

// HEAD request for robots.txt / sitemap.xml. Any failure counts as "missing".
async function headOk(target: string): Promise<boolean> {
  try {
    const r = await safeFetch(target, {
      method: "HEAD",
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(5_000),
    });
    return r.ok && r.res.ok;
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  if (!checkRateLimit(clientIp(req.headers))) {
    return NextResponse.json({ error: "Too many requests, try again in a minute." }, { status: 429 });
  }

  const parsed = schema.safeParse({ url: req.nextUrl.searchParams.get("url") ?? "" });
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid public http or https URL." }, { status: 400 });
  }

  const { url } = parsed.data;

  let res: Response;
  let finalUrl: string;
  try {
    const safe = await safeFetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
    if (!safe.ok) {
      return safe.unresolved
        ? NextResponse.json({ error: "The domain does not resolve to any address." }, { status: 502 })
        : NextResponse.json({ error: safe.reason }, { status: 400 });
    }
    res = safe.res;
    finalUrl = safe.finalUrl;
  } catch (err) {
    if (isTimeout(err)) return NextResponse.json({ error: "The site took too long to respond." }, { status: 504 });
    return NextResponse.json({ error: "Could not connect to the site." }, { status: 502 });
  }

  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html")) {
    return NextResponse.json({ error: "URL does not return HTML." }, { status: 422 });
  }

  let rawText: string;
  try {
    rawText = await readHtml(res);
  } catch (err) {
    if (isTimeout(err)) return NextResponse.json({ error: "The site took too long to respond." }, { status: 504 });
    return NextResponse.json({ error: "The page download was interrupted." }, { status: 502 });
  }

  const html = stripBetween(rawText.slice(0, 500_000), "<!--", "-->");
  const scan = scanHtml(html);

  const origin = (() => {
    try {
      return new URL(finalUrl).origin;
    } catch {
      return "";
    }
  })();
  const [hasRobots, hasSitemap] = origin
    ? await Promise.all([headOk(`${origin}/robots.txt`), headOk(`${origin}/sitemap.xml`)])
    : [false, false];

  const rawTitle = titleOf(scan);
  const title = rawTitle === undefined ? undefined : decodeEntities(rawTitle).replace(/\s+/g, " ").trim();
  const metaDesc = metaContent(scan, "name", "description");
  const ogTitle = metaContent(scan, "property", "og:title");
  const ogDesc = metaContent(scan, "property", "og:description");
  const ogImage = metaContent(scan, "property", "og:image");
  const twitterCard = metaContent(scan, "name", "twitter:card");
  const viewport = metaContent(scan, "name", "viewport");
  const robotsMeta = [metaContent(scan, "name", "robots"), metaContent(scan, "name", "googlebot"), res.headers.get("x-robots-tag")]
    .filter(Boolean)
    .join(", ") || undefined;
  const charset = charsetOf(scan);
  const htmlLang = langOf(scan);
  const canonical = canonicalOf(scan);
  const hasFavicon = hasFaviconLink(scan);
  const hasJsonLd = hasJsonLdScript(scan);
  const h1s = h1Texts(scan);
  const imgTags = tagsOf(scan, "<img");
  const totalImgs = imgTags.length;
  const imgsWithAlt = imgTags.filter(hasAltAttr).length;
  const wordCount = estimateWordCount(html);
  const isIndexable = !robotsMeta || !isNoindex(robotsMeta);
  const ogComplete = !!(ogTitle && ogDesc && ogImage);
  const imgAltRatio = totalImgs === 0 ? 1 : imgsWithAlt / totalImgs;
  const titleLen = title ? charCount(title) : 0;
  const descLen = metaDesc ? charCount(metaDesc) : 0;

  const missingOg: string[] = [];
  if (!ogTitle) missingOg.push("og:title");
  if (!ogDesc) missingOg.push("og:description");
  if (!ogImage) missingOg.push("og:image");

  const checks: SeoCheck[] = [
    {
      id: "title_present",
      label: "Title tag",
      passed: !!title,
      value: title,
      tip: !title ? "Add a <title> tag — critical for SEO and browser tabs." : undefined,
      impact: "high",
      points: title ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "title_length",
      label: "Title length (50–60 chars)",
      passed: titleLen >= 50 && titleLen <= 60,
      value: `${titleLen} chars`,
      tip: titleLen > 0 && (titleLen < 50 || titleLen > 60) ? `Aim for 50–60 characters. Current: ${titleLen}.` : undefined,
      impact: "medium",
      points: titleLen >= 50 && titleLen <= 60 ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "meta_desc_present",
      label: "Meta description",
      passed: !!metaDesc,
      value: metaDesc,
      tip: !metaDesc ? 'Add <meta name="description"> — shown in Google search results.' : undefined,
      impact: "high",
      points: metaDesc ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "meta_desc_length",
      label: "Meta description length (120–160 chars)",
      passed: descLen >= 120 && descLen <= 160,
      value: `${descLen} chars`,
      tip: descLen > 0 && (descLen < 120 || descLen > 160) ? `Aim for 120–160 characters. Current: ${descLen}.` : undefined,
      impact: "medium",
      points: descLen >= 120 && descLen <= 160 ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "h1_present",
      label: "H1 heading",
      passed: h1s.length > 0,
      value: h1s[0],
      tip: h1s.length === 0 ? "Add a single <h1> that describes the main topic of the page." : undefined,
      impact: "high",
      points: h1s.length > 0 ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "h1_single",
      label: "Single H1",
      passed: h1s.length === 1,
      value: `${h1s.length} H1${h1s.length !== 1 ? "s" : ""} found`,
      tip: h1s.length > 1 ? `Multiple H1s found (${h1s.length}). Use only one per page.` : undefined,
      impact: "medium",
      points: h1s.length === 1 ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "canonical",
      label: "Canonical URL",
      passed: !!canonical,
      value: canonical,
      tip: !canonical ? 'Add <link rel="canonical"> to avoid duplicate content penalties.' : undefined,
      impact: "high",
      points: canonical ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "viewport",
      label: "Viewport meta",
      passed: !!viewport,
      value: viewport,
      tip: !viewport ? 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.' : undefined,
      impact: "high",
      points: viewport ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "lang",
      label: "Language attribute",
      passed: !!htmlLang,
      value: htmlLang,
      tip: !htmlLang ? 'Add lang attribute to <html>, e.g. <html lang="es">.' : undefined,
      impact: "medium",
      points: htmlLang ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "charset",
      label: "Charset declaration",
      passed: !!charset,
      value: charset,
      tip: !charset ? 'Add <meta charset="UTF-8"> inside <head>.' : undefined,
      impact: "low",
      points: charset ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "robots",
      label: "Indexable by search engines",
      passed: isIndexable,
      value: robotsMeta ?? "no restrictions",
      tip: !isIndexable ? "Remove 'noindex' from robots meta to allow search engine indexing." : undefined,
      impact: "high",
      points: isIndexable ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "og_tags",
      label: "Open Graph tags",
      passed: ogComplete,
      value: ogComplete ? "Complete (title + description + image)" : `Missing: ${missingOg.join(", ")}`,
      tip: !ogComplete ? "Add og:title, og:description and og:image for better sharing on social media." : undefined,
      impact: "medium",
      points: ogComplete ? 10 : 0,
      maxPoints: 10,
    },
    {
      id: "twitter_card",
      label: "Twitter/X card",
      passed: !!twitterCard,
      value: twitterCard,
      tip: !twitterCard ? 'Add <meta name="twitter:card" content="summary_large_image">.' : undefined,
      impact: "low",
      points: twitterCard ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "json_ld",
      label: "Structured data (JSON-LD)",
      passed: hasJsonLd,
      tip: !hasJsonLd ? "Add JSON-LD schema markup to help search engines understand your content." : undefined,
      impact: "medium",
      points: hasJsonLd ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "favicon",
      label: "Favicon",
      passed: hasFavicon,
      tip: !hasFavicon ? 'Add <link rel="icon" href="/favicon.ico"> for browser tab branding.' : undefined,
      impact: "low",
      points: hasFavicon ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "images_alt",
      label: "Images with alt text",
      passed: imgAltRatio >= 0.9,
      value: totalImgs > 0 ? `${imgsWithAlt}/${totalImgs} images` : "No images",
      tip:
        totalImgs > 0 && imgAltRatio < 0.9
          ? `${totalImgs - imgsWithAlt} image(s) missing alt attribute — needed for accessibility and image SEO.`
          : undefined,
      impact: "medium",
      points: imgAltRatio >= 0.9 ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "word_count",
      label: "Content depth (300+ words)",
      passed: wordCount >= 300,
      value: `~${wordCount} words`,
      tip: wordCount < 300 ? "Pages with 300+ words of quality content tend to rank better." : undefined,
      impact: "low",
      points: wordCount >= 300 ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "robots_txt",
      label: "robots.txt present",
      passed: hasRobots,
      tip: !hasRobots ? "Create /robots.txt to guide search engine crawlers." : undefined,
      impact: "medium",
      points: hasRobots ? 5 : 0,
      maxPoints: 5,
    },
    {
      id: "sitemap",
      label: "XML sitemap",
      passed: hasSitemap,
      tip: !hasSitemap ? "Create /sitemap.xml and submit it to Google Search Console." : undefined,
      impact: "medium",
      points: hasSitemap ? 5 : 0,
      maxPoints: 5,
    },
  ];

  const score = checks.reduce((acc, c) => acc + c.points, 0);

  const impactOrder: Record<string, number> = { high: 0, medium: 1, low: 2 };
  const quickWins = checks
    .filter((c) => !c.passed)
    .sort((a, b) => (impactOrder[a.impact] ?? 2) - (impactOrder[b.impact] ?? 2) || b.maxPoints - a.maxPoints)
    .slice(0, 3);

  return NextResponse.json({
    url,
    finalUrl,
    status: res.status,
    seo: { score, grade: scoreToGrade(score), checks, quickWins },
  } satisfies SeoResult);
}
