export interface ParsedHtmlDocument {
  readonly htmlLang?: string;
  readonly title?: string;
  readonly description?: string;
  readonly canonical?: string;
  readonly hasFavicon: boolean;
  readonly ogTags: Record<string, string>;
  readonly twitterTags: Record<string, string>;
  readonly headings: readonly {
    readonly level: number;
    readonly text: string;
  }[];
  readonly hasMainLandmark: boolean;
  readonly imagesWithoutAlt: readonly string[];
  readonly internalLinks: readonly string[];
}

function readAttr(tag: string, attrName: string): string | undefined {
  const regex = new RegExp(
    `\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  );
  const match = regex.exec(tag);
  return match?.[1] ?? match?.[2] ?? match?.[3];
}

export function parseHtmlDocument(html: string): ParsedHtmlDocument {
  const htmlTagMatch = /<html\b[^>]*>/i.exec(html);
  const htmlLang = htmlTagMatch?.[0]
    ? readAttr(htmlTagMatch[0], "lang")?.trim()
    : undefined;

  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch?.[1]?.replace(/\s+/g, " ").trim();

  let description: string | undefined;
  const ogTags: Record<string, string> = {};
  const twitterTags: Record<string, string> = {};

  const metaRegex = /<meta\b[^>]*>/gi;
  let metaMatch = metaRegex.exec(html);
  while (metaMatch !== null) {
    const tag = metaMatch[0];
    const name = readAttr(tag, "name")?.toLowerCase();
    const property = readAttr(tag, "property")?.toLowerCase();
    const content = readAttr(tag, "content")?.trim();

    if (name === "description" && content) {
      description = content;
    }
    if (property?.startsWith("og:") && content) {
      ogTags[property] = content;
    }
    if (name?.startsWith("twitter:") && content) {
      twitterTags[name] = content;
    }
    metaMatch = metaRegex.exec(html);
  }

  let canonical: string | undefined;
  let hasFavicon = false;
  const linkRegex = /<link\b[^>]*>/gi;
  let linkMatch = linkRegex.exec(html);
  while (linkMatch !== null) {
    const tag = linkMatch[0];
    const rel = readAttr(tag, "rel")?.toLowerCase() ?? "";
    const href = readAttr(tag, "href")?.trim();
    if (rel === "canonical" && href) {
      canonical = href;
    }
    if (rel.includes("icon") && href) {
      hasFavicon = true;
    }
    linkMatch = linkRegex.exec(html);
  }

  const headings: { level: number; text: string }[] = [];
  const headingRegex = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let hMatch = headingRegex.exec(html);
  while (hMatch !== null) {
    const level = Number(hMatch[1]);
    const text = (hMatch[2] ?? "").replace(/<[^>]+>/g, "").trim();
    headings.push({ level, text });
    hMatch = headingRegex.exec(html);
  }

  const hasMainLandmark =
    /<main\b/i.test(html) || /\brole\s*=\s*["']main["']/i.test(html);

  const imagesWithoutAlt: string[] = [];
  const imgRegex = /<img\b[^>]*>/gi;
  let imgMatch = imgRegex.exec(html);
  while (imgMatch !== null) {
    const tag = imgMatch[0];
    const alt = readAttr(tag, "alt");
    if (alt === undefined) {
      imagesWithoutAlt.push(readAttr(tag, "src") ?? "<img without src>");
    }
    imgMatch = imgRegex.exec(html);
  }

  const internalLinksSet = new Set<string>();
  const anchorRegex = /<a\b[^>]*>/gi;
  let anchorMatch = anchorRegex.exec(html);
  while (anchorMatch !== null) {
    const href = readAttr(anchorMatch[0], "href")?.trim();
    if (
      href?.startsWith("/") &&
      !href.startsWith("//") &&
      !href.startsWith("/#")
    ) {
      const cleanPath = href.split("#")[0]?.split("?")[0] ?? "";
      if (cleanPath) {
        internalLinksSet.add(cleanPath);
      }
    }
    anchorMatch = anchorRegex.exec(html);
  }

  return {
    ...(htmlLang ? { htmlLang } : {}),
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(canonical ? { canonical } : {}),
    hasFavicon,
    ogTags,
    twitterTags,
    headings,
    hasMainLandmark,
    imagesWithoutAlt,
    internalLinks: Array.from(internalLinksSet),
  };
}
