import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFPage,
  PDFRef,
  PDFString,
  PDFFont,
  StandardFonts,
  rgb,
  type RGB,
} from "pdf-lib";
import {
  PAGE_DIMENSIONS,
  type BinderConfig,
  type CompiledTocEntry,
  type CompileProgress,
  type CompileResult,
  type ExhibitItem,
} from "../types";
import {
  TOC_LAYOUT,
  buildOutputFileName,
  calculateTocRowHeight,
  formatBatesNumber,
  formatExhibitLabel,
  getTocGeometry,
  paginateTocItems,
  sanitizePdfText,
  wrapTextByMeasurer,
} from "./labels";

// Court-grade typography & palette
const COLORS = {
  navy: rgb(0.08, 0.13, 0.22),
  navyAccent: rgb(0.15, 0.24, 0.39),
  ink: rgb(0.14, 0.17, 0.22),
  muted: rgb(0.41, 0.46, 0.54),
  subtleRule: rgb(0.79, 0.82, 0.87),
  brassRule: rgb(0.56, 0.45, 0.24),
  softTint: rgb(0.962, 0.969, 0.982),
  cardFill: rgb(0.975, 0.98, 0.988),
  white: rgb(1, 1, 1),
  imageBorder: rgb(0.8, 0.83, 0.88),
  batesBorder: rgb(0.75, 0.79, 0.85),
};

// Safe court margins (extra vertical clearance ensures Bates stamps never collide with content)
const CONTENT_MARGIN_X = 36;
const CONTENT_MARGIN_Y = 44;

interface EmbeddedFonts {
  timesBold: PDFFont;
  timesRegular: PDFFont;
  timesItalic: PDFFont;
  helveticaBold: PDFFont;
  helveticaRegular: PDFFont;
  courierBold: PDFFont;
  courierRegular: PDFFont;
}

interface OutlineTarget {
  title: string;
  page: PDFPage;
}

function nowMs(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function emitProgress(
  onProgress: ((p: CompileProgress) => void) | undefined,
  phase: CompileProgress["phase"],
  percent: number,
  message: string,
): void {
  if (!onProgress) return;
  onProgress({
    phase,
    percent: Math.min(100, Math.max(0, Math.round(percent))),
    message,
  });
}

/**
 * Wraps sanitized text to fit within `maxWidth` at `fontSize`, breaking long tokens if necessary.
 */
function wrapText(
  rawText: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
  maxLines?: number,
): string[] {
  const safe = sanitizePdfText(rawText).trim();
  if (!safe) return [];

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
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else if (!current) {
        // Hard-break an oversized single token
        let slice = "";
        for (const ch of word) {
          const next = slice + ch;
          if (font.widthOfTextAtSize(next, fontSize) <= maxWidth) {
            slice = next;
          } else {
            if (slice) lines.push(slice);
            slice = ch;
          }
        }
        current = slice;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  if (maxLines && lines.length > maxLines) {
    const clipped = lines.slice(0, maxLines);
    clipped[maxLines - 1] = truncateText(
      clipped[maxLines - 1],
      font,
      fontSize,
      maxWidth,
      true,
    );
    return clipped;
  }

  return lines;
}

/**
 * Truncates a single line of text with an ASCII "..." ellipsis so it fits inside `maxWidth`.
 */
function truncateText(
  rawText: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
  forceEllipsis = false,
): string {
  const safe = sanitizePdfText(rawText).replace(/\s+/g, " ").trim();
  if (!safe) return "";

  if (!forceEllipsis && font.widthOfTextAtSize(safe, fontSize) <= maxWidth) {
    return safe;
  }

  const ellipsis = "...";
  const ellipsisW = font.widthOfTextAtSize(ellipsis, fontSize);
  if (ellipsisW >= maxWidth) return ellipsis;

  let lo = 0;
  let hi = safe.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = safe.slice(0, mid).trimEnd();
    if (font.widthOfTextAtSize(candidate, fontSize) + ellipsisW <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  const truncated = safe.slice(0, lo).trimEnd();
  return `${truncated}${ellipsis}`;
}

function drawCenteredText(
  page: PDFPage,
  rawText: string,
  y: number,
  font: PDFFont,
  size: number,
  color: RGB,
): void {
  const text = sanitizePdfText(rawText);
  if (!text) return;
  const pageW = page.getWidth();
  const textW = font.widthOfTextAtSize(text, size);
  page.drawText(text, {
    x: (pageW - textW) / 2,
    y,
    size,
    font,
    color,
  });
}

function drawRightAlignedText(
  page: PDFPage,
  rawText: string,
  rightX: number,
  y: number,
  font: PDFFont,
  size: number,
  color: RGB,
): void {
  const text = sanitizePdfText(rawText);
  if (!text) return;
  const textW = font.widthOfTextAtSize(text, size);
  page.drawText(text, {
    x: rightX - textW,
    y,
    size,
    font,
    color,
  });
}

function formatCompilationDate(date: Date): string {
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

function addAnnotationToPage(
  doc: PDFDocument,
  page: PDFPage,
  annotRef: PDFRef,
): void {
  let annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
  if (!annots) {
    annots = doc.context.obj([]);
    page.node.set(PDFName.of("Annots"), annots);
  }
  annots.push(annotRef);
}

/**
 * Attaches a compliant PDF 1.7 `/Outlines` bookmark tree to `doc.catalog`.
 */
function attachDocumentOutlines(
  doc: PDFDocument,
  targets: OutlineTarget[],
): void {
  if (targets.length === 0) return;

  const outlinesRef = doc.context.nextRef();
  const itemRefs: PDFRef[] = targets.map(() => doc.context.nextRef());

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    const dest = doc.context.obj([target.page.ref, PDFName.of("Fit")]);
    const itemDict = PDFDict.withContext(doc.context);
    itemDict.set(
      PDFName.of("Title"),
      PDFString.of(sanitizePdfText(target.title)),
    );
    itemDict.set(PDFName.of("Parent"), outlinesRef);
    if (i > 0) {
      itemDict.set(PDFName.of("Prev"), itemRefs[i - 1]);
    }
    if (i < targets.length - 1) {
      itemDict.set(PDFName.of("Next"), itemRefs[i + 1]);
    }
    itemDict.set(PDFName.of("Dest"), dest);

    doc.context.assign(itemRefs[i], itemDict);
  }

  const rootDict = PDFDict.withContext(doc.context);
  rootDict.set(PDFName.of("Type"), PDFName.of("Outlines"));
  rootDict.set(PDFName.of("First"), itemRefs[0]);
  rootDict.set(PDFName.of("Last"), itemRefs[itemRefs.length - 1]);
  rootDict.set(PDFName.of("Count"), PDFNumber.of(targets.length));

  doc.context.assign(outlinesRef, rootDict);
  doc.catalog.set(PDFName.of("Outlines"), outlinesRef);
  doc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));
}

/**
 * Renders the formal courtroom Cover Page inside safe vertical margins (44pt..pageH-44pt).
 */
function renderCoverPage(
  page: PDFPage,
  fonts: EmbeddedFonts,
  config: BinderConfig,
  summary: {
    exhibitCount: number;
    totalPages: number;
    batesStart: string | null;
    batesEnd: string | null;
    compiledAt: Date;
  },
): void {
  const pageW = page.getWidth();
  const pageH = page.getHeight();
  const frameX = 42;
  const frameY = 46;
  const frameW = pageW - frameX * 2;
  const frameH = pageH - frameY * 2;

  // Formal double-rule court frame
  page.drawRectangle({
    x: frameX,
    y: frameY,
    width: frameW,
    height: frameH,
    borderColor: COLORS.navy,
    borderWidth: 1.5,
  });
  page.drawRectangle({
    x: frameX + 4,
    y: frameY + 4,
    width: frameW - 8,
    height: frameH - 8,
    borderColor: COLORS.subtleRule,
    borderWidth: 0.6,
  });

  // Top navy accent bar inside inner border
  const innerX = frameX + 4;
  const innerW = frameW - 8;
  const innerTop = frameY + frameH - 4;
  page.drawRectangle({
    x: innerX,
    y: innerTop - 10,
    width: innerW,
    height: 10,
    color: COLORS.navy,
  });

  const textMaxW = innerW - 64;
  let cursorY = innerTop - 52;

  // Court Name (optional)
  const courtName = sanitizePdfText(config.courtName ?? "").trim();
  if (courtName) {
    const courtLines = wrapText(
      courtName.toUpperCase(),
      fonts.timesBold,
      11.5,
      textMaxW,
      3,
    );
    for (const line of courtLines) {
      drawCenteredText(page, line, cursorY, fonts.timesBold, 11.5, COLORS.navy);
      cursorY -= 17;
    }
    cursorY -= 8;
    page.drawLine({
      start: { x: pageW / 2 - 90, y: cursorY },
      end: { x: pageW / 2 + 90, y: cursorY },
      thickness: 0.9,
      color: COLORS.brassRule,
    });
    cursorY -= 38;
  } else {
    cursorY -= 24;
  }

  // Eyebrow title
  drawCenteredText(
    page,
    "INDEX OF EXHIBITS & DOCUMENT BINDER",
    cursorY,
    fonts.helveticaBold,
    10,
    COLORS.muted,
  );
  cursorY -= 34;

  // Case Name (or fallback)
  const caseName =
    sanitizePdfText(config.caseName ?? "").trim() || "EXHIBIT BINDER";
  const caseNameSize = caseName.length > 48 ? 20 : 25;
  const caseLines = wrapText(
    caseName,
    fonts.timesBold,
    caseNameSize,
    textMaxW,
    4,
  );
  for (const line of caseLines) {
    drawCenteredText(
      page,
      line,
      cursorY,
      fonts.timesBold,
      caseNameSize,
      COLORS.navy,
    );
    cursorY -= caseNameSize + 7;
  }

  // Case Number (optional)
  const caseNumber = sanitizePdfText(config.caseNumber ?? "").trim();
  if (caseNumber) {
    cursorY -= 6;
    drawCenteredText(
      page,
      caseNumber,
      cursorY,
      fonts.helveticaBold,
      12,
      COLORS.navyAccent,
    );
    cursorY -= 24;
  } else {
    cursorY -= 16;
  }

  // Decorative separator rule
  page.drawLine({
    start: { x: innerX + 36, y: cursorY },
    end: { x: innerX + innerW - 36, y: cursorY },
    thickness: 0.8,
    color: COLORS.subtleRule,
  });

  // Summary Metadata Card
  const cardX = innerX + 36;
  const cardW = innerW - 72;
  const pageSpec = PAGE_DIMENSIONS[config.pageSize];
  const batesSummary =
    config.bates.enabled && summary.batesStart && summary.batesEnd
      ? `${summary.batesStart} to ${summary.batesEnd}`
      : "Not Enabled";
  const labelStyleText =
    config.labelStyle === "ALPHA"
      ? "Alphabetical (Exhibit A, B, ...)"
      : "Numerical (Exhibit 1, 2, ...)";

  const metadataRows: Array<[string, string]> = [
    [
      "EXHIBITS INCLUDED",
      `${summary.exhibitCount} ${summary.exhibitCount === 1 ? "Exhibit" : "Exhibits"}`,
    ],
    [
      "TOTAL BINDER PAGES",
      `${summary.totalPages} ${summary.totalPages === 1 ? "Page" : "Pages"}`,
    ],
    ["BATES NUMBER RANGE", batesSummary],
    [
      "PAGE FORMAT",
      `${pageSpec.label} (${sanitizePdfText(pageSpec.dimensionsText)})`,
    ],
    ["LABEL CONVENTION", labelStyleText],
    ["COMPILATION DATE", formatCompilationDate(summary.compiledAt)],
  ];

  const rowH = 26;
  const cardPadY = 16;
  const cardH = metadataRows.length * rowH + cardPadY * 2;
  const cardTop = Math.min(cursorY - 28, frameY + 340);
  const cardBottom = Math.max(frameY + 128, cardTop - cardH);

  page.drawRectangle({
    x: cardX,
    y: cardBottom,
    width: cardW,
    height: cardH,
    color: COLORS.cardFill,
    borderColor: COLORS.subtleRule,
    borderWidth: 0.75,
  });

  // Left accent strip on summary card
  page.drawRectangle({
    x: cardX,
    y: cardBottom,
    width: 3.5,
    height: cardH,
    color: COLORS.navy,
  });

  let rowY = cardBottom + cardH - cardPadY - 14;
  for (let i = 0; i < metadataRows.length; i++) {
    const [label, value] = metadataRows[i];
    page.drawText(sanitizePdfText(label), {
      x: cardX + 18,
      y: rowY,
      size: 8.5,
      font: fonts.helveticaBold,
      color: COLORS.muted,
    });

    const isBatesRow = label === "BATES NUMBER RANGE" && config.bates.enabled;
    const valueFont = isBatesRow ? fonts.courierBold : fonts.helveticaRegular;
    const valueSize = isBatesRow ? 9.5 : 10;
    const valueMaxW = cardW - 185;
    const displayValue = truncateText(value, valueFont, valueSize, valueMaxW);

    page.drawText(displayValue, {
      x: cardX + 168,
      y: rowY,
      size: valueSize,
      font: valueFont,
      color: COLORS.ink,
    });

    if (i < metadataRows.length - 1) {
      page.drawLine({
        start: { x: cardX + 16, y: rowY - 9 },
        end: { x: cardX + cardW - 16, y: rowY - 9 },
        thickness: 0.4,
        color: COLORS.subtleRule,
      });
    }

    rowY -= rowH;
  }

  // Prepared By block near bottom of inner frame
  const preparedBy = sanitizePdfText(config.preparedBy ?? "").trim();
  if (preparedBy) {
    let prepY = frameY + 86;
    drawCenteredText(
      page,
      "PREPARED BY",
      prepY,
      fonts.helveticaBold,
      8,
      COLORS.muted,
    );
    prepY -= 16;
    const prepLines = wrapText(
      preparedBy,
      fonts.timesRegular,
      11.5,
      textMaxW,
      2,
    );
    for (const line of prepLines) {
      drawCenteredText(page, line, prepY, fonts.timesRegular, 11.5, COLORS.ink);
      prepY -= 15;
    }
  }

  // Subtle legal footer inside frame
  drawCenteredText(
    page,
    "Compiled locally via ExhibitBind - Zero Cloud Uploads",
    frameY + 18,
    fonts.helveticaRegular,
    8,
    COLORS.muted,
  );
}

interface PlannedTocRow {
  exhibitIndex: number;
  titleLines: string[];
  rowHeight: number;
}

interface RenderedTocRow {
  entry: CompiledTocEntry;
  targetPage: PDFPage;
  titleLines: string[];
  rowHeight: number;
}

/**
 * Renders one dynamically paginated Table of Contents page with full wrapped
 * exhibit titles (no `...` truncation), dynamic row heights, and aligned
 * clickable PDF Link Annotations (`/Subtype /Link`) for every row.
 */
function renderTocPage(
  doc: PDFDocument,
  page: PDFPage,
  fonts: EmbeddedFonts,
  config: BinderConfig,
  rows: RenderedTocRow[],
  tocPageIndex: number,
  totalTocPages: number,
): void {
  const pageH = page.getHeight();
  const showBates = config.bates.enabled;
  const geo = getTocGeometry(config.pageSize, showBates);
  const {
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
  } = geo;

  // Header caption
  let y = pageH - 54;
  const headerCaption = [
    sanitizePdfText(config.caseName ?? "").trim(),
    sanitizePdfText(config.caseNumber ?? "").trim(),
  ]
    .filter(Boolean)
    .join("  |  ");

  if (headerCaption) {
    page.drawText(
      truncateText(headerCaption, fonts.helveticaRegular, 8.5, tableW - 90),
      {
        x: tableLeft,
        y,
        size: 8.5,
        font: fonts.helveticaRegular,
        color: COLORS.muted,
      },
    );
  }

  if (totalTocPages > 1) {
    drawRightAlignedText(
      page,
      `TOC Page ${tocPageIndex + 1} of ${totalTocPages}`,
      tableRight,
      y,
      fonts.helveticaBold,
      8.5,
      COLORS.muted,
    );
  }

  y -= 28;
  page.drawText("TABLE OF CONTENTS", {
    x: tableLeft,
    y,
    size: 19,
    font: fonts.timesBold,
    color: COLORS.navy,
  });

  y -= 16;
  page.drawText(
    "Index of Exhibits - Click any row to navigate directly to the exhibit.",
    {
      x: tableLeft,
      y,
      size: 9,
      font: fonts.timesItalic,
      color: COLORS.muted,
    },
  );

  y -= 10;
  page.drawLine({
    start: { x: tableLeft, y },
    end: { x: tableRight, y },
    thickness: 1.2,
    color: COLORS.navy,
  });

  // Table header bar (pinned to shared headerBottomY)
  const headerH = 22;
  const headerBottom = headerBottomY;
  page.drawRectangle({
    x: tableLeft,
    y: headerBottom,
    width: tableW,
    height: headerH,
    color: COLORS.navy,
  });

  const headerTextY = headerBottom + 7.5;
  page.drawText("EXHIBIT", {
    x: colExhibitX,
    y: headerTextY,
    size: 8,
    font: fonts.helveticaBold,
    color: COLORS.white,
  });
  page.drawText("DOCUMENT TITLE", {
    x: colTitleX,
    y: headerTextY,
    size: 8,
    font: fonts.helveticaBold,
    color: COLORS.white,
  });
  drawRightAlignedText(
    page,
    "PAGES",
    colPagesRight,
    headerTextY,
    fonts.helveticaBold,
    8,
    COLORS.white,
  );
  if (showBates) {
    drawRightAlignedText(
      page,
      "BATES RANGE",
      colBatesRight,
      headerTextY,
      fonts.helveticaBold,
      8,
      COLORS.white,
    );
  }
  drawRightAlignedText(
    page,
    "PAGE",
    colPageRight,
    headerTextY,
    fonts.helveticaBold,
    8,
    COLORS.white,
  );

  // Render dynamically sized wrapped rows
  let rowTop = headerBottom;

  for (let i = 0; i < rows.length; i++) {
    const { entry, targetPage, titleLines, rowHeight } = rows[i];
    const rowBottom = rowTop - rowHeight;

    // Alternating subtle row tint across full dynamic row height
    if (i % 2 === 1) {
      page.drawRectangle({
        x: tableLeft,
        y: rowBottom,
        width: tableW,
        height: rowHeight,
        color: COLORS.softTint,
      });
    }

    // Hairline bottom divider
    page.drawLine({
      start: { x: tableLeft, y: rowBottom },
      end: { x: tableRight, y: rowBottom },
      thickness: 0.4,
      color: COLORS.subtleRule,
    });

    const primaryY = rowTop - 13.5;

    // Exhibit Label (top-aligned with line 1 of wrapped title)
    page.drawText(sanitizePdfText(entry.label), {
      x: colExhibitX,
      y: primaryY,
      size: TOC_LAYOUT.titleFontSize,
      font: fonts.helveticaBold,
      color: COLORS.navy,
    });

    // Document Title (fully wrapped across multiple lines, never truncated with ...)
    for (let lineIdx = 0; lineIdx < titleLines.length; lineIdx++) {
      const lineY = primaryY - lineIdx * TOC_LAYOUT.titleLineHeight;
      page.drawText(titleLines[lineIdx], {
        x: colTitleX,
        y: lineY,
        size: TOC_LAYOUT.titleFontSize,
        font: fonts.helveticaRegular,
        color: COLORS.ink,
      });
    }

    // Source File Caption cleanly positioned below the final wrapped title line
    const secondaryY = rowBottom + 6;
    const fileCaption = `${entry.kind.toUpperCase()} - ${entry.fileName}`;
    page.drawText(
      truncateText(fileCaption, fonts.helveticaRegular, 7.2, titleMaxW),
      {
        x: colTitleX,
        y: secondaryY,
        size: 7.2,
        font: fonts.helveticaRegular,
        color: COLORS.muted,
      },
    );

    // Content page count
    const pagesLabel =
      entry.pageCount === 1 ? "1 p." : `${entry.pageCount} pp.`;
    drawRightAlignedText(
      page,
      pagesLabel,
      colPagesRight,
      primaryY,
      fonts.helveticaRegular,
      8.5,
      COLORS.muted,
    );

    // Bates range
    if (showBates && entry.batesStart && entry.batesEnd) {
      const batesText =
        entry.batesStart === entry.batesEnd
          ? entry.batesStart
          : `${entry.batesStart} - ${entry.batesEnd}`;
      drawRightAlignedText(
        page,
        truncateText(batesText, fonts.courierRegular, 7.8, 126),
        colBatesRight,
        primaryY,
        fonts.courierRegular,
        7.8,
        COLORS.ink,
      );
    }

    // Target 1-based page number
    drawRightAlignedText(
      page,
      String(entry.startPage),
      colPageRight,
      primaryY,
      fonts.helveticaBold,
      9.2,
      COLORS.navyAccent,
    );

    // Real clickable PDF Link Annotation aligned to the exact wrapped row bounds
    const destArray = doc.context.obj([targetPage.ref, PDFName.of("Fit")]);
    const linkAnnot = doc.context.obj({
      Type: PDFName.of("Annot"),
      Subtype: PDFName.of("Link"),
      Rect: [tableLeft, rowBottom, tableRight, rowTop],
      Border: [0, 0, 0],
      Dest: destArray,
    });
    const linkAnnotRef = doc.context.register(linkAnnot);
    addAnnotationToPage(doc, page, linkAnnotRef);

    rowTop = rowBottom;
  }
}

/**
 * Renders a high-contrast courtroom Exhibit Divider Sheet before an exhibit's content pages.
 */
function renderDividerSheet(
  page: PDFPage,
  fonts: EmbeddedFonts,
  config: BinderConfig,
  entry: CompiledTocEntry,
): void {
  const pageW = page.getWidth();
  const pageH = page.getHeight();
  const marginX = 56;
  const maxTextW = pageW - marginX * 2;

  // Subtle top caption bar
  const caption = [
    sanitizePdfText(config.caseName ?? "").trim(),
    sanitizePdfText(config.caseNumber ?? "").trim(),
  ]
    .filter(Boolean)
    .join("  |  ");

  if (caption) {
    drawCenteredText(
      page,
      truncateText(caption, fonts.timesRegular, 9.5, maxTextW),
      pageH - 64,
      fonts.timesRegular,
      9.5,
      COLORS.muted,
    );
    page.drawLine({
      start: { x: marginX, y: pageH - 76 },
      end: { x: pageW - marginX, y: pageH - 76 },
      thickness: 0.5,
      color: COLORS.subtleRule,
    });
  }

  // Centerpiece exhibit header
  const centerY = pageH * 0.56;

  page.drawLine({
    start: { x: pageW / 2 - 110, y: centerY + 62 },
    end: { x: pageW / 2 + 110, y: centerY + 62 },
    thickness: 2,
    color: COLORS.navy,
  });

  drawCenteredText(
    page,
    entry.label.toUpperCase(),
    centerY + 12,
    fonts.timesBold,
    38,
    COLORS.navy,
  );

  page.drawLine({
    start: { x: pageW / 2 - 70, y: centerY - 6 },
    end: { x: pageW / 2 + 70, y: centerY - 6 },
    thickness: 1,
    color: COLORS.brassRule,
  });

  // Exhibit Title (wrapped cleanly)
  const titleLines = wrapText(
    entry.title,
    fonts.timesRegular,
    18,
    maxTextW,
    4,
  );
  let titleY = centerY - 38;
  for (const line of titleLines) {
    drawCenteredText(page, line, titleY, fonts.timesRegular, 18, COLORS.ink);
    titleY -= 25;
  }

  // Metadata card beneath title
  const kindLabel =
    entry.kind === "pdf"
      ? "PDF Document"
      : entry.kind === "png"
        ? "PNG Image"
        : "JPEG Image";
  const contentPagesText =
    entry.pageCount === 1 ? "1 Content Page" : `${entry.pageCount} Content Pages`;
  const binderRangeText =
    entry.startPage === entry.endPage
      ? `Binder Page ${entry.startPage}`
      : `Binder Pages ${entry.startPage} - ${entry.endPage}`;

  const metaLines: Array<[string, string]> = [
    ["SOURCE FILE", entry.fileName],
    ["DOCUMENT TYPE", `${kindLabel}  (${contentPagesText})`],
    ["BINDER LOCATION", binderRangeText],
  ];

  if (config.bates.enabled && entry.batesStart && entry.batesEnd) {
    const batesRange =
      entry.batesStart === entry.batesEnd
        ? entry.batesStart
        : `${entry.batesStart} to ${entry.batesEnd}`;
    metaLines.push(["BATES RANGE", batesRange]);
  }

  const cardW = Math.min(390, maxTextW);
  const cardX = (pageW - cardW) / 2;
  const rowH = 22;
  const cardH = metaLines.length * rowH + 20;
  const cardTop = Math.min(titleY - 22, centerY - 82);
  const cardBottom = Math.max(82, cardTop - cardH);

  page.drawRectangle({
    x: cardX,
    y: cardBottom,
    width: cardW,
    height: cardH,
    color: COLORS.cardFill,
    borderColor: COLORS.subtleRule,
    borderWidth: 0.7,
  });

  let metaY = cardBottom + cardH - 22;
  for (const [k, v] of metaLines) {
    page.drawText(sanitizePdfText(k), {
      x: cardX + 16,
      y: metaY,
      size: 7.8,
      font: fonts.helveticaBold,
      color: COLORS.muted,
    });
    const isBates = k === "BATES RANGE";
    const valFont = isBates ? fonts.courierBold : fonts.helveticaRegular;
    const valSize = isBates ? 8.8 : 9;
    page.drawText(truncateText(v, valFont, valSize, cardW - 142), {
      x: cardX + 124,
      y: metaY,
      size: valSize,
      font: valFont,
      color: COLORS.ink,
    });
    metaY -= rowH;
  }

  // Subtle bottom rule within safe zone
  page.drawLine({
    start: { x: marginX, y: 60 },
    end: { x: pageW - marginX, y: 60 },
    thickness: 0.5,
    color: COLORS.subtleRule,
  });
}

/**
 * Renders a crisp, opaque-backed Bates stamp in the configured corner of a page.
 */
function drawBatesStamp(
  page: PDFPage,
  text: string,
  font: PDFFont,
  position: BinderConfig["bates"]["position"],
): void {
  const safeText = sanitizePdfText(text);
  if (!safeText) return;

  const fontSize = 9.5;
  const padX = 6;
  const padY = 3.5;
  const edgeX = 18;
  const edgeY = 14;

  const pageW = page.getWidth();
  const pageH = page.getHeight();
  const textW = font.widthOfTextAtSize(safeText, fontSize);
  const boxW = textW + padX * 2;
  const boxH = fontSize + padY * 2;

  let x = pageW - boxW - edgeX;
  let y = edgeY;

  switch (position) {
    case "bottom-right":
      x = pageW - boxW - edgeX;
      y = edgeY;
      break;
    case "bottom-left":
      x = edgeX;
      y = edgeY;
      break;
    case "top-right":
      x = pageW - boxW - edgeX;
      y = pageH - boxH - edgeY;
      break;
    case "top-left":
      x = edgeX;
      y = pageH - boxH - edgeY;
      break;
  }

  page.drawRectangle({
    x,
    y,
    width: boxW,
    height: boxH,
    color: COLORS.white,
    borderColor: COLORS.batesBorder,
    borderWidth: 0.6,
  });

  page.drawText(safeText, {
    x: x + padX,
    y: y + padY + 1.5,
    size: fontSize,
    font,
    color: COLORS.navy,
  });
}

/**
 * Compiles all exhibits into a standardized, court-ready PDF binder 100% client-side.
 */
export async function compileExhibitBinder(
  exhibits: ExhibitItem[],
  config: BinderConfig,
  onProgress?: (p: CompileProgress) => void,
): Promise<CompileResult> {
  if (!exhibits || exhibits.length === 0) {
    throw new Error(
      "Cannot compile an empty binder. Please add at least one exhibit.",
    );
  }

  const startedAt = nowMs();
  const compiledAt = new Date();
  const { width: pageW, height: pageH } = PAGE_DIMENSIONS[config.pageSize];
  const availW = pageW - CONTENT_MARGIN_X * 2;
  const availH = pageH - CONTENT_MARGIN_Y * 2;

  emitProgress(onProgress, "preparing", 4, "Initializing PDF engine and fonts...");

  const outDoc = await PDFDocument.create();
  const fonts: EmbeddedFonts = {
    timesBold: await outDoc.embedFont(StandardFonts.TimesRomanBold),
    timesRegular: await outDoc.embedFont(StandardFonts.TimesRoman),
    timesItalic: await outDoc.embedFont(StandardFonts.TimesRomanItalic),
    helveticaBold: await outDoc.embedFont(StandardFonts.HelveticaBold),
    helveticaRegular: await outDoc.embedFont(StandardFonts.Helvetica),
    courierBold: await outDoc.embedFont(StandardFonts.CourierBold),
    courierRegular: await outDoc.embedFont(StandardFonts.Courier),
  };

  // Pre-allocate front matter pages so 1-based page numbers are locked before merging exhibits
  const coverPage: PDFPage | null = config.includeCoverPage
    ? outDoc.addPage([pageW, pageH])
    : null;

  let plannedTocPages: PlannedTocRow[][] = [];
  if (config.includeTableOfContents) {
    const tocGeo = getTocGeometry(config.pageSize, config.bates.enabled);
    const plannedRows: PlannedTocRow[] = exhibits.map((exhibit, idx) => {
      const titleLines = wrapTextByMeasurer(
        exhibit.title,
        (text) =>
          fonts.helveticaRegular.widthOfTextAtSize(
            text,
            TOC_LAYOUT.titleFontSize,
          ),
        tocGeo.titleMaxW,
      );
      return {
        exhibitIndex: idx,
        titleLines,
        rowHeight: calculateTocRowHeight(titleLines.length),
      };
    });
    plannedTocPages = paginateTocItems(plannedRows, tocGeo.availRowsHeight);
  }

  const tocPages: PDFPage[] = [];
  for (let i = 0; i < plannedTocPages.length; i++) {
    tocPages.push(outDoc.addPage([pageW, pageH]));
  }

  const frontMatterPages = (coverPage ? 1 : 0) + tocPages.length;
  const batesStartPage = config.bates.stampFrontMatter
    ? 1
    : frontMatterPages + 1;

  const batesForPage = (pageNum: number): string | null => {
    if (!config.bates.enabled) return null;
    if (pageNum < batesStartPage) return null;
    const seq = config.bates.startNumber + (pageNum - batesStartPage);
    return formatBatesNumber(config.bates.prefix, seq, config.bates.padding);
  };

  const compiledRows: Array<{ entry: CompiledTocEntry; targetPage: PDFPage }> =
    [];

  // Merge each exhibit sequentially
  for (let idx = 0; idx < exhibits.length; idx++) {
    const exhibit = exhibits[idx];
    const label = formatExhibitLabel(idx, config.labelStyle);
    const mergePercent = 10 + Math.round(((idx + 0.2) / exhibits.length) * 65);
    emitProgress(
      onProgress,
      "merging",
      mergePercent,
      `Processing ${label}: ${exhibit.title}`,
    );

    const startPage = outDoc.getPageCount() + 1;
    let dividerPage: PDFPage | null = null;
    if (config.includeDividerSheets) {
      dividerPage = outDoc.addPage([pageW, pageH]);
    }

    const contentStartPage = outDoc.getPageCount() + 1;
    let firstContentPage: PDFPage | null = null;
    let actualContentPages = 0;

    if (exhibit.kind === "png" || exhibit.kind === "jpg") {
      const embeddedImg =
        exhibit.kind === "png"
          ? await outDoc.embedPng(exhibit.bytes)
          : await outDoc.embedJpg(exhibit.bytes);

      const page = outDoc.addPage([pageW, pageH]);
      firstContentPage = page;
      actualContentPages = 1;

      const imgW = Math.max(1, embeddedImg.width);
      const imgH = Math.max(1, embeddedImg.height);
      const scale = Math.min(availW / imgW, availH / imgH);
      const drawW = imgW * scale;
      const drawH = imgH * scale;
      const drawX = CONTENT_MARGIN_X + (availW - drawW) / 2;
      const drawY = CONTENT_MARGIN_Y + (availH - drawH) / 2;

      page.drawImage(embeddedImg, {
        x: drawX,
        y: drawY,
        width: drawW,
        height: drawH,
      });

      // Subtle 0.5pt light slate border so white-background screenshots remain clearly framed
      page.drawRectangle({
        x: drawX,
        y: drawY,
        width: drawW,
        height: drawH,
        borderColor: COLORS.imageBorder,
        borderWidth: 0.5,
      });
    } else {
      // Multi-page (potentially mixed-size / landscape / legal) PDF exhibit
      let srcDoc: PDFDocument;
      try {
        srcDoc = await PDFDocument.load(exhibit.bytes, {
          ignoreEncryption: true,
          throwOnInvalidObject: false,
        });
      } catch {
        throw new Error(
          `Failed to load PDF exhibit "${exhibit.fileName}" during compilation.`,
        );
      }

      if (srcDoc.isEncrypted) {
        throw new Error(
          `Exhibit "${exhibit.fileName}" is encrypted/password-protected and cannot be embedded. Please unlock it first.`,
        );
      }

      const srcPages = srcDoc.getPages();
      if (srcPages.length === 0) {
        throw new Error(
          `Exhibit "${exhibit.fileName}" contains 0 readable pages.`,
        );
      }

      // Attempt fast batch embed; fall back to per-page embed if any source page has missing Contents
      let embeddedList: Array<Awaited<ReturnType<PDFDocument["embedPage"]>> | null>;
      try {
        embeddedList = await outDoc.embedPages(srcPages);
      } catch {
        embeddedList = [];
        for (const srcPage of srcPages) {
          try {
            embeddedList.push(await outDoc.embedPage(srcPage));
          } catch {
            embeddedList.push(null);
          }
        }
      }

      for (const embedded of embeddedList) {
        const page = outDoc.addPage([pageW, pageH]);
        if (!firstContentPage) firstContentPage = page;
        actualContentPages += 1;

        if (!embedded) continue;

        const srcW = Math.max(1, embedded.width);
        const srcH = Math.max(1, embedded.height);
        const scale = Math.min(availW / srcW, availH / srcH);
        const drawW = srcW * scale;
        const drawH = srcH * scale;
        const drawX = CONTENT_MARGIN_X + (availW - drawW) / 2;
        const drawY = CONTENT_MARGIN_Y + (availH - drawH) / 2;

        page.drawPage(embedded, {
          x: drawX,
          y: drawY,
          width: drawW,
          height: drawH,
        });
      }
    }

    const endPage = outDoc.getPageCount();
    const targetPage = dividerPage ?? firstContentPage;
    if (!targetPage) {
      throw new Error(`No pages were generated for exhibit "${exhibit.fileName}".`);
    }

    const entry: CompiledTocEntry = {
      exhibitId: exhibit.id,
      label,
      title: exhibit.title,
      fileName: exhibit.fileName,
      kind: exhibit.kind,
      startPage,
      contentStartPage,
      endPage,
      pageCount: actualContentPages,
      batesStart: batesForPage(startPage),
      batesEnd: batesForPage(endPage),
    };

    if (dividerPage) {
      renderDividerSheet(dividerPage, fonts, config, entry);
    }

    compiledRows.push({ entry, targetPage });
  }

  const totalPages = outDoc.getPageCount();
  const stampedPages = config.bates.enabled
    ? config.bates.stampFrontMatter
      ? totalPages
      : Math.max(0, totalPages - frontMatterPages)
    : 0;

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

  // Populate Cover Page with exact final stats
  if (coverPage) {
    renderCoverPage(coverPage, fonts, config, {
      exhibitCount: exhibits.length,
      totalPages,
      batesStart,
      batesEnd,
      compiledAt,
    });
  }

  // Populate dynamically paginated Table of Contents with clickable link annotations
  if (tocPages.length > 0) {
    emitProgress(
      onProgress,
      "toc",
      80,
      "Generating clickable Table of Contents and bookmarks...",
    );

    for (let pageIdx = 0; pageIdx < tocPages.length; pageIdx++) {
      const pageRows: RenderedTocRow[] = plannedTocPages[pageIdx].map(
        (plan) => {
          const compiled = compiledRows[plan.exhibitIndex];
          return {
            entry: compiled.entry,
            targetPage: compiled.targetPage,
            titleLines: plan.titleLines,
            rowHeight: plan.rowHeight,
          };
        },
      );
      renderTocPage(
        outDoc,
        tocPages[pageIdx],
        fonts,
        config,
        pageRows,
        pageIdx,
        tocPages.length,
      );
    }
  }

  // Attach PDF Document Outlines (Bookmarks)
  const outlineTargets: OutlineTarget[] = [];
  if (coverPage) {
    outlineTargets.push({ title: "Cover Page", page: coverPage });
  }
  if (tocPages.length > 0) {
    outlineTargets.push({ title: "Table of Contents", page: tocPages[0] });
  }
  for (const { entry, targetPage } of compiledRows) {
    outlineTargets.push({
      title: `${entry.label} - ${entry.title}`,
      page: targetPage,
    });
  }
  attachDocumentOutlines(outDoc, outlineTargets);

  // Apply Bates Stamping across all applicable pages
  if (config.bates.enabled && stampedPages > 0) {
    emitProgress(
      onProgress,
      "bates",
      90,
      `Applying Bates stamps (${batesStart} to ${batesEnd})...`,
    );

    const allPages = outDoc.getPages();
    const startIdx = config.bates.stampFrontMatter ? 0 : frontMatterPages;
    for (let i = startIdx; i < allPages.length; i++) {
      const seq = config.bates.startNumber + (i - startIdx);
      const batesText = formatBatesNumber(
        config.bates.prefix,
        seq,
        config.bates.padding,
      );
      drawBatesStamp(
        allPages[i],
        batesText,
        fonts.courierBold,
        config.bates.position,
      );
    }
  }

  emitProgress(onProgress, "finalizing", 96, "Finalizing PDF binary...");

  // Set PDF metadata
  const docTitle = sanitizePdfText(
    config.caseName?.trim()
      ? `${config.caseName.trim()} - Exhibit Binder`
      : "ExhibitBind - Legal Exhibit Binder",
  );
  outDoc.setTitle(docTitle);
  if (config.preparedBy?.trim()) {
    outDoc.setAuthor(sanitizePdfText(config.preparedBy.trim()));
  }
  if (config.caseNumber?.trim()) {
    outDoc.setSubject(sanitizePdfText(config.caseNumber.trim()));
  }
  outDoc.setCreator("ExhibitBind (Client-Side PDF Engine)");
  outDoc.setProducer("ExhibitBind / pdf-lib");
  outDoc.setCreationDate(compiledAt);
  outDoc.setModificationDate(compiledAt);

  const pdfBytes = await outDoc.save();
  const durationMs = Math.max(1, Math.round(nowMs() - startedAt));
  const fileName = buildOutputFileName(config);

  emitProgress(onProgress, "finalizing", 100, "Binder compiled successfully.");

  return {
    pdfBytes,
    totalPages,
    entries: compiledRows.map((r) => r.entry),
    batesStart,
    batesEnd,
    durationMs,
    fileName,
  };
}
