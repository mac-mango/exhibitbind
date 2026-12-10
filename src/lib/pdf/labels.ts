import type {
  BinderConfig,
  BinderEstimate,
  CompiledTocEntry,
  ExhibitItem,
  ExhibitLabelStyle,
} from "../types";

/**
 * Exact number of exhibit rows rendered per Table of Contents page in `engine.ts`.
 * Shared between `estimateBinder` and `compileExhibitBinder` so page counts and
 * Bates ranges always match 1-to-1.
 */
export const TOC_ENTRIES_PER_PAGE = 18;

/**
 * Formats a 0-based exhibit index into its short tag:
 * - ALPHA: 0 -> "A", ..., 25 -> "Z", 26 -> "AA", 27 -> "AB" (bijective base-26)
 * - NUMERIC: 0 -> "1", 1 -> "2", etc.
 */
export function formatExhibitShortTag(
  index: number,
  style: ExhibitLabelStyle,
): string {
  const safeIndex = Math.max(0, Math.floor(Number.isFinite(index) ? index : 0));

  if (style === "NUMERIC") {
    return String(safeIndex + 1);
  }

  let n = safeIndex + 1;
  let result = "";
  while (n > 0) {
    const remainder = (n - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

/**
 * Formats a 0-based exhibit index into a full exhibit label (e.g. "Exhibit A", "Exhibit 1").
 */
export function formatExhibitLabel(
  index: number,
  style: ExhibitLabelStyle,
): string {
  return `Exhibit ${formatExhibitShortTag(index, style)}`;
}

/**
 * Formats a Bates number with prefix and zero-padded sequence number.
 * Clamps padding to 1..8 and ensures sequence number is a non-negative integer.
 */
export function formatBatesNumber(
  prefix: string,
  number: number,
  padding: number,
): string {
  const safePadding = Math.min(
    8,
    Math.max(1, Math.floor(Number.isFinite(padding) ? padding : 4)),
  );
  const safeNumber = Math.max(
    0,
    Math.floor(Number.isFinite(number) ? number : 0),
  );
  const safePrefix = typeof prefix === "string" ? prefix : "";
  return `${safePrefix}${String(safeNumber).padStart(safePadding, "0")}`;
}

const UNICODE_REPLACEMENTS: Record<string, string> = {
  // Smart quotes and primes
  "\u2018": "'",
  "\u2019": "'",
  "\u201A": ",",
  "\u201B": "'",
  "\u201C": '"',
  "\u201D": '"',
  "\u201E": '"',
  "\u201F": '"',
  "\u2032": "'",
  "\u2033": '"',
  "\u2039": "<",
  "\u203A": ">",
  "\u00AB": '"',
  "\u00BB": '"',
  // Dashes and minus signs
  "\u2010": "-",
  "\u2011": "-",
  "\u2012": "-",
  "\u2013": "-",
  "\u2014": "-",
  "\u2015": "-",
  "\u2212": "-",
  // Ellipsis and bullets
  "\u2026": "...",
  "\u2022": "-",
  "\u2023": ">",
  "\u2043": "-",
  "\u25E6": "-",
  "\u25AA": "-",
  "\u25AB": "-",
  "\u25CF": "-",
  "\u25CB": "o",
  "\u00B7": ".",
  // Spaces and zero-width characters
  "\u00A0": " ",
  "\u1680": " ",
  "\u2000": " ",
  "\u2001": " ",
  "\u2002": " ",
  "\u2003": " ",
  "\u2004": " ",
  "\u2005": " ",
  "\u2006": " ",
  "\u2007": " ",
  "\u2008": " ",
  "\u2009": " ",
  "\u200A": " ",
  "\u202F": " ",
  "\u205F": " ",
  "\u3000": " ",
  "\u200B": "",
  "\u200C": "",
  "\u200D": "",
  "\u2060": "",
  "\uFEFF": "",
  "\u00AD": "",
  // Arrows
  "\u2190": "<-",
  "\u2192": "->",
  "\u2194": "<->",
  "\u21D0": "<=",
  "\u21D2": "=>",
  "\u21D4": "<=>",
  "\u2191": "^",
  "\u2193": "v",
  // Math, symbols, fractions
  "\u00D7": "x",
  "\u00F7": "/",
  "\u2264": "<=",
  "\u2265": ">=",
  "\u2260": "!=",
  "\u2248": "~=",
  "\u00B1": "+/-",
  "\u2122": "TM",
  "\u2120": "SM",
  "\u00A9": "(c)",
  "\u00AE": "(R)",
  "\u00BC": "1/4",
  "\u00BD": "1/2",
  "\u00BE": "3/4",
  "\u2713": "[x]",
  "\u2714": "[x]",
  "\u2717": "[ ]",
  "\u2718": "[ ]",
  // Non-WinAnsi currency symbols
  "\u20B9": "INR ",
  "\u20BF": "BTC ",
  "\u20A9": "KRW ",
  "\u20BD": "RUB ",
  "\u20BA": "TRY ",
  "\u20B4": "UAH ",
  "\u20AB": "VND ",
  "\u20B1": "PHP ",
  "\u20AA": "ILS ",
  "\u20A6": "NGN ",
  "\u0E3F": "THB ",
};

// Extra Unicode code points explicitly supported in Windows-1252 (WinAnsi) beyond 0x20-0x7E and 0xA1-0xFF.
const EXTRA_WINANSI_CODEPOINTS = new Set<number>([
  0x20ac, // €
  0x0192, // ƒ
  0x2020, // †
  0x2021, // ‡
  0x02c6, // ˆ
  0x2030, // ‰
  0x0160, // Š
  0x0152, // Œ
  0x017d, // Ž
  0x02dc, // ˜
  0x0161, // š
  0x0153, // œ
  0x017e, // ž
  0x0178, // Ÿ
]);

function isWinAnsiSafe(codePoint: number): boolean {
  if (codePoint === 0x0a) return true; // LF
  if (codePoint >= 0x20 && codePoint <= 0x7e) return true; // Printable ASCII
  if (codePoint >= 0xa1 && codePoint <= 0xff && codePoint !== 0xad) return true; // Latin-1 Supplement
  return EXTRA_WINANSI_CODEPOINTS.has(codePoint);
}

/**
 * Safely converts non-WinAnsi Unicode characters (smart quotes, dashes, ellipsis,
 * non-breaking spaces, arrows, bullets, unsupported currency symbols, emojis,
 * and control characters) into clean ASCII/WinAnsi equivalents so pdf-lib
 * StandardFonts never throw encoding errors.
 */
export function sanitizePdfText(input: string): string {
  if (!input) return "";

  const normalized = input
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\t/g, "  ");

  let out = "";
  for (const ch of normalized) {
    const mapped = UNICODE_REPLACEMENTS[ch];
    if (mapped !== undefined) {
      out += mapped;
      continue;
    }

    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;

    if (isWinAnsiSafe(cp)) {
      out += ch;
      continue;
    }

    // Attempt NFKD decomposition for Latin diacritics not directly in WinAnsi (e.g. Polish/Czech letters)
    const decomposed = ch.normalize("NFKD");
    let appended = false;
    for (const dch of decomposed) {
      const dcp = dch.codePointAt(0);
      if (dcp !== undefined && dcp >= 0x20 && dcp <= 0x7e) {
        out += dch;
        appended = true;
      }
    }
    if (!appended) {
      // Drop emojis, control chars, and other non-representable glyphs cleanly
    }
  }

  return out;
}

/**
 * Derives a clean filesystem-safe `.pdf` filename from the binder configuration.
 */
export function buildOutputFileName(config: BinderConfig): string {
  const parts: string[] = [];
  const caseName = sanitizePdfText(config.caseName ?? "").trim();
  const caseNumber = sanitizePdfText(config.caseNumber ?? "").trim();

  if (caseName) parts.push(caseName);
  if (caseNumber) parts.push(caseNumber);

  if (parts.length === 0) {
    return "ExhibitBind_Binder.pdf";
  }

  const raw = `${parts.join("_")}_Exhibit_Binder`;
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, " ")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[_.-]+|[_.-]+$/g, "")
    .slice(0, 96)
    .replace(/[_.-]+$/g, "");

  if (!cleaned) {
    return "ExhibitBind_Binder.pdf";
  }

  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
}

/**
 * Computes the exact page layout, TOC entries, and Bates ranges for a binder
 * prior to (and matching 1-to-1 with) PDF compilation.
 */
export function estimateBinder(
  exhibits: Pick<ExhibitItem, "id" | "title" | "fileName" | "kind" | "pageCount">[],
  config: BinderConfig,
): BinderEstimate {
  const coverPages = config.includeCoverPage ? 1 : 0;
  const tocPages =
    config.includeTableOfContents && exhibits.length > 0
      ? Math.ceil(exhibits.length / TOC_ENTRIES_PER_PAGE)
      : 0;
  const frontMatterPages = coverPages + tocPages;

  const batesEnabled = config.bates.enabled;
  const batesStartPage = config.bates.stampFrontMatter
    ? 1
    : frontMatterPages + 1;

  const batesForPage = (pageNum: number): string | null => {
    if (!batesEnabled) return null;
    if (pageNum < batesStartPage) return null;
    const seq = config.bates.startNumber + (pageNum - batesStartPage);
    return formatBatesNumber(config.bates.prefix, seq, config.bates.padding);
  };

  let currentPage = frontMatterPages + 1;
  let dividerPages = 0;
  let contentPages = 0;
  const entries: CompiledTocEntry[] = [];

  for (let i = 0; i < exhibits.length; i++) {
    const exhibit = exhibits[i];
    const hasDivider = config.includeDividerSheets;
    const pageCount = Math.max(0, Math.floor(exhibit.pageCount));

    const startPage = currentPage;
    const contentStartPage = hasDivider ? startPage + 1 : startPage;
    const exhibitTotalPages = (hasDivider ? 1 : 0) + pageCount;
    const endPage =
      exhibitTotalPages > 0 ? startPage + exhibitTotalPages - 1 : startPage;

    if (hasDivider) dividerPages += 1;
    contentPages += pageCount;

    entries.push({
      exhibitId: exhibit.id,
      label: formatExhibitLabel(i, config.labelStyle),
      title: exhibit.title,
      fileName: exhibit.fileName,
      kind: exhibit.kind,
      startPage,
      contentStartPage,
      endPage,
      pageCount,
      batesStart: exhibitTotalPages > 0 ? batesForPage(startPage) : null,
      batesEnd: exhibitTotalPages > 0 ? batesForPage(endPage) : null,
    });

    currentPage = startPage + exhibitTotalPages;
  }

  const totalPages = frontMatterPages + dividerPages + contentPages;
  let stampedPages = 0;
  if (batesEnabled && totalPages > 0) {
    stampedPages = config.bates.stampFrontMatter
      ? totalPages
      : Math.max(0, totalPages - frontMatterPages);
  }

  const batesStart =
    stampedPages > 0
      ? formatBatesNumber(
          config.bates.prefix,
          config.bates.startNumber,
          config.bates.padding,
        )
      : null;

  const batesEnd =
    stampedPages > 0
      ? formatBatesNumber(
          config.bates.prefix,
          config.bates.startNumber + stampedPages - 1,
          config.bates.padding,
        )
      : null;

  return {
    coverPages,
    tocPages,
    dividerPages,
    contentPages,
    totalPages,
    stampedPages,
    batesStart,
    batesEnd,
    entries,
  };
}
