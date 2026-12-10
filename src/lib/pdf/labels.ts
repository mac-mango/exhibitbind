import {
  PAGE_DIMENSIONS,
  type BinderConfig,
  type BinderEstimate,
  type CompiledTocEntry,
  type ExhibitItem,
  type ExhibitLabelStyle,
  type PageSizeKey,
} from "../types";

/**
 * Maximum single-line exhibit rows that fit on a US Letter TOC page.
 * Multi-line wrapped titles dynamically adjust row heights and auto-paginate
 * across additional TOC pages via `paginateTocItems`.
 */
export const TOC_ENTRIES_PER_PAGE = 18;

/**
 * Shared Table of Contents geometry constants used by both `estimateBinder`
 * and `compileExhibitBinder` so TOC pagination and Bates counts always match 1-to-1.
 */
export const TOC_LAYOUT = {
  tableMarginX: 44,
  headerBottomOffset: 138,
  bottomSafeY: 52,
  titleFontSize: 9.2,
  titleLineHeight: 11.8,
  rowBasePadding: 21,
} as const;

export interface TocGeometry {
  tableLeft: number;
  tableRight: number;
  tableW: number;
  colExhibitX: number;
  colTitleX: number;
  colPagesRight: number;
  colBatesRight: number;
  colPageRight: number;
  titleMaxW: number;
  headerBottomY: number;
  availRowsHeight: number;
}

export function getTocGeometry(
  pageSize: PageSizeKey,
  showBates: boolean,
): TocGeometry {
  const { width: pageW, height: pageH } = PAGE_DIMENSIONS[pageSize];
  const tableLeft = TOC_LAYOUT.tableMarginX;
  const tableRight = pageW - TOC_LAYOUT.tableMarginX;
  const tableW = tableRight - tableLeft;

  const colExhibitX = tableLeft + 8;
  const colTitleX = tableLeft + 82;
  const colPageRight = tableRight - 8;
  const colBatesRight = showBates ? tableRight - 46 : colPageRight;
  const colPagesRight = showBates ? tableRight - 178 : tableRight - 54;
  const titleMaxW = Math.max(96, colPagesRight - colTitleX - 38);

  const headerBottomY = pageH - TOC_LAYOUT.headerBottomOffset;
  const availRowsHeight = Math.max(
    120,
    headerBottomY - TOC_LAYOUT.bottomSafeY,
  );

  return {
    tableLeft,
    tableRight,
    tableW,
    colExhibitX,
    colTitleX,
    colPagesRight,
    colBatesRight,
    colPageRight,
    titleMaxW,
    headerBottomY,
    availRowsHeight,
  };
}

/**
 * Adobe Standard Helvetica AFM glyph widths (1/1000 em) for printable ASCII 32..126.
 * Keeps `estimateBinder` aligned with `pdf-lib`'s `StandardFonts.Helvetica` wrapping.
 */
const HELVETICA_ASCII_WIDTHS: readonly number[] = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278,
  278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584,
  584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556,
  833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278,
  278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222,
  500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500,
  500, 334, 260, 334, 584,
];

export function estimateHelveticaTextWidth(
  text: string,
  fontSize: number,
): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 32 && code <= 126) {
      units += HELVETICA_ASCII_WIDTHS[code - 32];
    } else {
      units += 556;
    }
  }
  return (units / 1000) * fontSize;
}

/**
 * Wraps sanitized text cleanly across multiple lines without truncation,
 * breaking oversized single tokens only when a word exceeds `maxWidth`.
 */
export function wrapTextByMeasurer(
  rawText: string,
  measureWidth: (s: string) => number,
  maxWidth: number,
): string[] {
  const safe = sanitizePdfText(rawText).trim();
  if (!safe) return [""];

  const paragraphs = safe.split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      if (lines.length > 0) lines.push("");
      continue;
    }

    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureWidth(candidate) <= maxWidth) {
        current = candidate;
      } else if (!current) {
        let slice = "";
        for (const ch of word) {
          const next = slice + ch;
          if (measureWidth(next) <= maxWidth) {
            slice = next;
          } else {
            if (slice) lines.push(slice);
            slice = ch;
          }
        }
        current = slice;
      } else {
        lines.push(current);
        if (measureWidth(word) <= maxWidth) {
          current = word;
        } else {
          let slice = "";
          for (const ch of word) {
            const next = slice + ch;
            if (measureWidth(next) <= maxWidth) {
              slice = next;
            } else {
              if (slice) lines.push(slice);
              slice = ch;
            }
          }
          current = slice;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [""];
}

export function calculateTocRowHeight(titleLineCount: number): number {
  const safeLines = Math.max(1, Math.floor(titleLineCount));
  return TOC_LAYOUT.rowBasePadding + safeLines * TOC_LAYOUT.titleLineHeight;
}

/**
 * Greedily packs dynamically sized TOC rows onto pages without exceeding `availHeight`.
 * Always places at least one row per page so even extraordinarily long titles terminate cleanly.
 */
export function paginateTocItems<T extends { rowHeight: number }>(
  items: T[],
  availHeight: number,
): T[][] {
  if (items.length === 0) return [];

  const pages: T[][] = [];
  let currentPage: T[] = [];
  let usedHeight = 0;

  for (const item of items) {
    if (
      currentPage.length > 0 &&
      usedHeight + item.rowHeight > availHeight + 0.01
    ) {
      pages.push(currentPage);
      currentPage = [item];
      usedHeight = item.rowHeight;
    } else {
      currentPage.push(item);
      usedHeight += item.rowHeight;
    }
  }

  if (currentPage.length > 0) {
    pages.push(currentPage);
  }

  return pages;
}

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

/**
 * Standardizes Bates range display across the entire UI as `SMITH-0001 – SMITH-0016`.
 */
export function formatBatesRange(
  start: string | null | undefined,
  end: string | null | undefined,
): string | null {
  if (!start || !end) return null;
  return start === end ? start : `${start} – ${end}`;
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

    // Attempt NFKD decomposition for Latin diacritics not directly in WinAnsi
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
 * Computes the exact page layout, dynamically paginated TOC page count,
 * TOC entries, and Bates ranges for a binder prior to PDF compilation.
 */
export function estimateBinder(
  exhibits: Pick<ExhibitItem, "id" | "title" | "fileName" | "kind" | "pageCount">[],
  config: BinderConfig,
): BinderEstimate {
  const coverPages = config.includeCoverPage ? 1 : 0;

  let tocPages = 0;
  if (config.includeTableOfContents && exhibits.length > 0) {
    const geo = getTocGeometry(config.pageSize, config.bates.enabled);
    const measuredRows = exhibits.map((ex) => {
      const lines = wrapTextByMeasurer(
        ex.title,
        (s) => estimateHelveticaTextWidth(s, TOC_LAYOUT.titleFontSize),
        geo.titleMaxW,
      );
      return { rowHeight: calculateTocRowHeight(lines.length) };
    });
    tocPages = paginateTocItems(measuredRows, geo.availRowsHeight).length;
  }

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
