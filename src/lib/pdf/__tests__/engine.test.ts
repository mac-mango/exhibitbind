import { describe, expect, it } from "vitest";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFString,
  StandardFonts,
} from "pdf-lib";
import {
  DEFAULT_BINDER_CONFIG,
  PAGE_DIMENSIONS,
  SAMPLE_CASE_CONFIG,
  type BinderConfig,
  type CompileProgress,
  type ExhibitItem,
} from "../../types";
import {
  TOC_ENTRIES_PER_PAGE,
  buildOutputFileName,
  compileExhibitBinder,
  deriveExhibitTitle,
  detectFileKind,
  estimateBinder,
  formatBatesNumber,
  formatBatesRange,
  formatExhibitLabel,
  formatExhibitShortTag,
  formatFileSize,
  generateSampleExhibits,
  inspectFileBytes,
  sanitizePdfText,
} from "../index";

function makeConfig(overrides: Partial<BinderConfig> = {}): BinderConfig {
  return {
    ...DEFAULT_BINDER_CONFIG,
    ...SAMPLE_CASE_CONFIG,
    ...overrides,
    bates: {
      ...DEFAULT_BINDER_CONFIG.bates,
      ...(SAMPLE_CASE_CONFIG.bates ?? {}),
      ...(overrides.bates ?? {}),
    },
  };
}

async function createCustomSizedPdf(
  sizes: Array<[number, number]>,
  labelPrefix = "Page",
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  sizes.forEach(([w, h], idx) => {
    const page = doc.addPage([w, h]);
    page.drawText(`${labelPrefix} ${idx + 1} (${w}x${h})`, {
      x: 36,
      y: h - 48,
      size: 14,
      font,
    });
  });
  return doc.save();
}

describe("labels & formatting utilities", () => {
  it("formats ALPHA and NUMERIC exhibit tags and labels accurately", () => {
    expect(formatExhibitShortTag(0, "ALPHA")).toBe("A");
    expect(formatExhibitShortTag(1, "ALPHA")).toBe("B");
    expect(formatExhibitShortTag(25, "ALPHA")).toBe("Z");
    expect(formatExhibitShortTag(26, "ALPHA")).toBe("AA");
    expect(formatExhibitShortTag(27, "ALPHA")).toBe("AB");
    expect(formatExhibitShortTag(51, "ALPHA")).toBe("AZ");
    expect(formatExhibitShortTag(52, "ALPHA")).toBe("BA");

    expect(formatExhibitLabel(0, "ALPHA")).toBe("Exhibit A");
    expect(formatExhibitLabel(26, "ALPHA")).toBe("Exhibit AA");

    expect(formatExhibitLabel(0, "NUMERIC")).toBe("Exhibit 1");
    expect(formatExhibitLabel(1, "NUMERIC")).toBe("Exhibit 2");
    expect(formatExhibitLabel(9, "NUMERIC")).toBe("Exhibit 10");
  });

  it("formats Bates numbers with prefix, padding clamping, and non-negative enforcement", () => {
    expect(formatBatesNumber("SMITH-", 1, 4)).toBe("SMITH-0001");
    expect(formatBatesNumber("EXH-", 42, 6)).toBe("EXH-000042");
    expect(formatBatesNumber("DOC-", 12345, 3)).toBe("DOC-12345");
    expect(formatBatesNumber("CLAMP-", 7, 0)).toBe("CLAMP-7");
    expect(formatBatesNumber("CLAMP-", 7, 15)).toBe("CLAMP-00000007");
    expect(formatBatesNumber("NEG-", -5, 4)).toBe("NEG-0000");
  });

  it("sanitizes non-WinAnsi Unicode text cleanly so pdf-lib StandardFonts never throw", async () => {
    const dirty =
      "“Smart Quotes” & ‘Single’ — En–Dash…\u00A0NBSP → Arrow • Bullet ₹500 ₿1 📄⚖️\x07\x00";
    const clean = sanitizePdfText(dirty);

    expect(clean).toContain('"Smart Quotes"');
    expect(clean).toContain("'Single'");
    expect(clean).toContain("...");
    expect(clean).toContain("->");
    expect(clean).toContain("INR ");
    expect(clean).not.toContain("📄");
    expect(clean).not.toContain("⚖");
    expect(clean).not.toContain("\x00");

    // Verify pdf-lib StandardFonts encode the sanitized string without throwing
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([612, 792]);
    expect(() => {
      page.drawText(clean, { x: 40, y: 700, size: 11, font });
    }).not.toThrow();
  });

  it("builds clean filesystem-safe output filenames", () => {
    expect(buildOutputFileName(DEFAULT_BINDER_CONFIG)).toBe(
      "ExhibitBind_Binder.pdf",
    );
    const custom = buildOutputFileName(
      makeConfig({
        caseName: 'Smith v. Acme: "Logistics" / Inc.',
        caseNumber: "2026-CV-04182",
      }),
    );
    expect(custom.endsWith(".pdf")).toBe(true);
    expect(custom).not.toMatch(/[<>:"/\\|?*]/);
    expect(custom).toContain("Smith_v._Acme");
    expect(custom).toContain("2026-CV-04182");
  });
});

describe("file inspection & validation", () => {
  it("formats file sizes and derives exhibit titles cleanly", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2.0 KB");
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe("2.50 MB");
    expect(deriveExhibitTitle("Master_Services-Agreement_2024.pdf")).toBe(
      "Master Services Agreement 2024",
    );
  });

  it("detects and validates PDF, PNG, and JPG bytes and rejects invalid inputs", async () => {
    const sample = await generateSampleExhibits();
    expect(sample).toHaveLength(5);

    expect(detectFileKind(sample[0].bytes, "unknown.bin")).toBe("pdf");
    expect(detectFileKind(sample[1].bytes, "unknown.bin")).toBe("png");
    expect(detectFileKind(sample[3].bytes, "unknown.bin")).toBe("jpg");
    expect(detectFileKind(new Uint8Array([1, 2, 3]), "notes.txt")).toBeNull();

    await expect(
      inspectFileBytes({
        fileName: "empty.pdf",
        bytes: new Uint8Array(0),
      }),
    ).rejects.toThrow(/empty/i);

    await expect(
      inspectFileBytes({
        fileName: "notes.txt",
        bytes: new Uint8Array([72, 101, 108, 108, 111]),
      }),
    ).rejects.toThrow(/unsupported/i);

    await expect(
      inspectFileBytes({
        fileName: "corrupt.pdf",
        bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x00]),
      }),
    ).rejects.toThrow(/corrupt|read|readable/i);

    await expect(
      inspectFileBytes({
        fileName: "fake.png",
        bytes: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]),
        mimeType: "image/png",
      }),
    ).rejects.toThrow(/not a valid PNG/i);

    await expect(
      inspectFileBytes({
        fileName: "fake.jpg",
        bytes: new Uint8Array([1, 2, 3, 4, 5, 6]),
        mimeType: "image/jpeg",
      }),
    ).rejects.toThrow(/not a valid JPEG/i);
  });
});

describe("core PDF binder compilation engine", () => {
  it("throws a clear error when compiling zero exhibits", async () => {
    await expect(compileExhibitBinder([], makeConfig())).rejects.toThrow(
      /at least one exhibit/i,
    );
  });

  it("compiles all 5 sample exhibits (mixed PDF + landscape + PNG + JPG) matching estimateBinder 1-to-1", async () => {
    const exhibits = await generateSampleExhibits();
    expect(exhibits.map((e) => [e.kind, e.pageCount])).toEqual([
      ["pdf", 3],
      ["png", 1],
      ["pdf", 2],
      ["jpg", 1],
      ["pdf", 2],
    ]);

    const config = makeConfig({ pageSize: "LETTER" });
    const estimate = estimateBinder(exhibits, config);
    const phases: CompileProgress["phase"][] = [];

    const result = await compileExhibitBinder(exhibits, config, (p) => {
      phases.push(p.phase);
    });

    // 1 cover + 1 TOC + 5 dividers + (3+1+2+1+2 = 9) content = 16 pages
    expect(estimate.coverPages).toBe(1);
    expect(estimate.tocPages).toBe(1);
    expect(estimate.dividerPages).toBe(5);
    expect(estimate.contentPages).toBe(9);
    expect(estimate.totalPages).toBe(16);
    expect(estimate.batesStart).toBe("SMITH-0001");
    expect(estimate.batesEnd).toBe("SMITH-0016");

    expect(result.totalPages).toBe(estimate.totalPages);
    expect(result.batesStart).toBe(estimate.batesStart);
    expect(result.batesEnd).toBe(estimate.batesEnd);
    expect(result.entries).toEqual(estimate.entries);
    expect(phases).toContain("preparing");
    expect(phases).toContain("merging");
    expect(phases).toContain("toc");
    expect(phases).toContain("bates");
    expect(phases[phases.length - 1]).toBe("finalizing");

    // Reload compiled PDF and verify page count and US Letter standardization
    const compiledDoc = await PDFDocument.load(result.pdfBytes);
    expect(compiledDoc.getPageCount()).toBe(16);

    for (const page of compiledDoc.getPages()) {
      expect(Math.abs(page.getWidth() - PAGE_DIMENSIONS.LETTER.width)).toBeLessThan(0.1);
      expect(Math.abs(page.getHeight() - PAGE_DIMENSIONS.LETTER.height)).toBeLessThan(0.1);
    }
  });

  it("matches estimateBinder across toggling Cover, TOC, Dividers, and stampFrontMatter", async () => {
    const exhibits = await generateSampleExhibits();

    const configs: BinderConfig[] = [
      // No cover, TOC on, no dividers, Bates skips front matter
      makeConfig({
        includeCoverPage: false,
        includeTableOfContents: true,
        includeDividerSheets: false,
        labelStyle: "NUMERIC",
        bates: {
          enabled: true,
          prefix: "DEF-",
          startNumber: 100,
          padding: 5,
          position: "top-right",
          stampFrontMatter: false,
        },
      }),
      // Cover on, TOC off, dividers on, Bates disabled
      makeConfig({
        includeCoverPage: true,
        includeTableOfContents: false,
        includeDividerSheets: true,
        bates: {
          enabled: false,
          prefix: "NO-",
          startNumber: 1,
          padding: 4,
          position: "bottom-left",
          stampFrontMatter: true,
        },
      }),
      // Everything off except raw exhibits, Bates on top-left
      makeConfig({
        includeCoverPage: false,
        includeTableOfContents: false,
        includeDividerSheets: false,
        bates: {
          enabled: true,
          prefix: "RAW-",
          startNumber: 1,
          padding: 3,
          position: "top-left",
          stampFrontMatter: true,
        },
      }),
    ];

    for (const cfg of configs) {
      const est = estimateBinder(exhibits, cfg);
      const res = await compileExhibitBinder(exhibits, cfg);
      const loaded = await PDFDocument.load(res.pdfBytes);

      expect(res.totalPages).toBe(est.totalPages);
      expect(loaded.getPageCount()).toBe(est.totalPages);
      expect(res.batesStart).toBe(est.batesStart);
      expect(res.batesEnd).toBe(est.batesEnd);
      expect(res.entries).toEqual(est.entries);
    }

    // Double check stampFrontMatter=false Bates numbering specifically
    const estSkip = estimateBinder(exhibits, configs[0]);
    expect(estSkip.tocPages).toBe(1);
    expect(estSkip.totalPages).toBe(10); // 1 TOC + 9 content
    expect(estSkip.stampedPages).toBe(9);
    expect(estSkip.batesStart).toBe("DEF-00100");
    expect(estSkip.batesEnd).toBe("DEF-00108");
    expect(estSkip.entries[0].startPage).toBe(2);
    expect(estSkip.entries[0].batesStart).toBe("DEF-00100");
  });

  it("standardizes mixed Landscape, Legal, and Tabloid PDFs into exact US Letter and A4 dimensions", async () => {
    const mixedBytes = await createCustomSizedPdf([
      [792, 612], // Landscape Letter
      [612, 1008], // US Legal
      [792, 1224], // Tabloid 11x17
      [595.28, 841.89], // A4
    ]);

    const exhibit = await inspectFileBytes({
      fileName: "Mixed_Sizes_Exhibit.pdf",
      bytes: mixedBytes,
      mimeType: "application/pdf",
    });

    // Compile as US Letter
    const letterRes = await compileExhibitBinder(
      [exhibit],
      makeConfig({ pageSize: "LETTER" }),
    );
    const letterDoc = await PDFDocument.load(letterRes.pdfBytes);
    for (const page of letterDoc.getPages()) {
      expect(Math.abs(page.getWidth() - 612)).toBeLessThan(0.1);
      expect(Math.abs(page.getHeight() - 792)).toBeLessThan(0.1);
    }

    // Compile as A4
    const a4Res = await compileExhibitBinder(
      [exhibit],
      makeConfig({ pageSize: "A4" }),
    );
    const a4Doc = await PDFDocument.load(a4Res.pdfBytes);
    for (const page of a4Doc.getPages()) {
      expect(Math.abs(page.getWidth() - 595.28)).toBeLessThan(0.1);
      expect(Math.abs(page.getHeight() - 841.89)).toBeLessThan(0.1);
    }
  });

  it("creates clickable TOC Link Annotations and PDF /Outlines bookmarks resolving to exact exhibit pages (including >18 exhibits multi-page TOC)", async () => {
    // Build 21 exhibits (> TOC_ENTRIES_PER_PAGE = 18) to exercise 2-page TOC pagination
    const singlePagePdf = await createCustomSizedPdf([[612, 792]], "Stub");
    const exhibits: ExhibitItem[] = [];
    for (let i = 0; i < TOC_ENTRIES_PER_PAGE + 3; i++) {
      exhibits.push(
        await inspectFileBytes({
          fileName: `Document_${i + 1}.pdf`,
          title: `Contract Addendum #${i + 1} — “Special Clause”`,
          bytes: singlePagePdf,
          mimeType: "application/pdf",
        }),
      );
    }

    const config = makeConfig({
      includeCoverPage: true,
      includeTableOfContents: true,
      includeDividerSheets: true,
    });
    const estimate = estimateBinder(exhibits, config);
    expect(estimate.tocPages).toBe(2);

    const result = await compileExhibitBinder(exhibits, config);
    expect(result.totalPages).toBe(estimate.totalPages);
    expect(result.entries).toEqual(estimate.entries);

    const loaded = await PDFDocument.load(result.pdfBytes);
    const allPages = loaded.getPages();

    // Verify clickable link annotations on TOC Page 1 (index 1) and TOC Page 2 (index 2)
    const tocPage1 = allPages[1];
    const tocPage2 = allPages[2];

    const extractLinkDestRefs = (page: (typeof allPages)[number]): PDFRef[] => {
      const annots = page.node.lookup(PDFName.of("Annots"), PDFArray);
      const refs: PDFRef[] = [];
      for (let i = 0; i < annots.size(); i++) {
        const annotDict = loaded.context.lookup(annots.get(i), PDFDict);
        expect(annotDict.get(PDFName.of("Subtype"))).toBe(PDFName.of("Link"));
        const dest = annotDict.lookup(PDFName.of("Dest"), PDFArray);
        const targetRef = dest.get(0);
        expect(targetRef).toBeInstanceOf(PDFRef);
        refs.push(targetRef as PDFRef);
      }
      return refs;
    };

    const toc1Dests = extractLinkDestRefs(tocPage1);
    const toc2Dests = extractLinkDestRefs(tocPage2);

    expect(toc1Dests).toHaveLength(TOC_ENTRIES_PER_PAGE);
    expect(toc2Dests).toHaveLength(3);

    const allLinkDestRefs = [...toc1Dests, ...toc2Dests];
    expect(allLinkDestRefs).toHaveLength(exhibits.length);

    for (let i = 0; i < exhibits.length; i++) {
      const expectedTargetPage = allPages[result.entries[i].startPage - 1];
      expect(allLinkDestRefs[i].toString()).toBe(
        expectedTargetPage.ref.toString(),
      );
    }

    // Verify PDF /Outlines bookmark tree on catalog
    const outlinesRef = loaded.catalog.get(PDFName.of("Outlines"));
    expect(outlinesRef).toBeInstanceOf(PDFRef);
    const outlinesDict = loaded.context.lookup(outlinesRef, PDFDict);
    expect(outlinesDict.get(PDFName.of("Type"))).toBe(PDFName.of("Outlines"));

    const expectedOutlineCount = 1 + 1 + exhibits.length; // Cover + TOC + 21 exhibits
    const countObj = outlinesDict.get(PDFName.of("Count"));
    expect(countObj).toBeInstanceOf(PDFNumber);
    expect((countObj as PDFNumber).asNumber()).toBe(expectedOutlineCount);

    // Walk doubly-linked outline items from /First to /Last
    const visitedTitles: string[] = [];
    const visitedDestRefs: PDFRef[] = [];
    let currentRef = outlinesDict.get(PDFName.of("First")) as PDFRef | undefined;
    let prevRef: PDFRef | undefined;

    while (currentRef) {
      const itemDict = loaded.context.lookup(currentRef, PDFDict);
      expect(itemDict.get(PDFName.of("Parent"))?.toString()).toBe(
        (outlinesRef as PDFRef).toString(),
      );
      if (prevRef) {
        expect(itemDict.get(PDFName.of("Prev"))?.toString()).toBe(
          prevRef.toString(),
        );
      }

      const titleObj = itemDict.get(PDFName.of("Title"));
      expect(titleObj).toBeInstanceOf(PDFString);
      visitedTitles.push((titleObj as PDFString).decodeText());

      const dest = itemDict.lookup(PDFName.of("Dest"), PDFArray);
      visitedDestRefs.push(dest.get(0) as PDFRef);

      prevRef = currentRef;
      currentRef = itemDict.get(PDFName.of("Next")) as PDFRef | undefined;
    }

    expect(prevRef?.toString()).toBe(
      (outlinesDict.get(PDFName.of("Last")) as PDFRef).toString(),
    );
    expect(visitedTitles).toHaveLength(expectedOutlineCount);
    expect(visitedTitles[0]).toBe("Cover Page");
    expect(visitedTitles[1]).toBe("Table of Contents");
    expect(visitedTitles[2]).toContain("Exhibit A");
    expect(visitedTitles[visitedTitles.length - 1]).toContain("Exhibit U");

    // Verify outline destinations match exact pages
    expect(visitedDestRefs[0].toString()).toBe(allPages[0].ref.toString());
    expect(visitedDestRefs[1].toString()).toBe(allPages[1].ref.toString());
    for (let i = 0; i < exhibits.length; i++) {
      const expectedTargetPage = allPages[result.entries[i].startPage - 1];
      expect(visitedDestRefs[i + 2].toString()).toBe(
        expectedTargetPage.ref.toString(),
      );
    }
  });

  it("standardizes Bates range display format via formatBatesRange", () => {
    expect(formatBatesRange("SMITH-0001", "SMITH-0016")).toBe(
      "SMITH-0001 – SMITH-0016",
    );
    expect(formatBatesRange("SMITH-0001", "SMITH-0001")).toBe("SMITH-0001");
    expect(formatBatesRange(null, "SMITH-0016")).toBeNull();
  });

  it("wraps long TOC exhibit titles dynamically across multiple lines, auto-paginates overflow onto TOC Page 2, and keeps link Rects aligned", async () => {
    const singlePagePdf = await createCustomSizedPdf([[612, 792]], "LongTitle");
    const exhibits: ExhibitItem[] = [];
    // 13 exhibits (< 18 single-line cap) with long multi-line titles that overflow 1 TOC page
    for (let i = 0; i < 13; i++) {
      exhibits.push(
        await inspectFileBytes({
          fileName: `Long_Title_Exhibit_${i + 1}.pdf`,
          title: `Executed Amended and Restated Master Logistics Services Agreement Schedule ${i + 1} Regarding Disputed Regional Freight Surcharges and Audit Credits`,
          bytes: singlePagePdf,
          mimeType: "application/pdf",
        }),
      );
    }

    const config = makeConfig({
      pageSize: "LETTER",
      includeCoverPage: true,
      includeTableOfContents: true,
      includeDividerSheets: true,
    });
    const estimate = estimateBinder(exhibits, config);
    expect(estimate.tocPages).toBe(2);

    const result = await compileExhibitBinder(exhibits, config);
    expect(result.totalPages).toBe(estimate.totalPages);
    expect(result.entries).toEqual(estimate.entries);

    const loaded = await PDFDocument.load(result.pdfBytes);
    const allPages = loaded.getPages();
    const tocPage1 = allPages[1];
    const tocPage2 = allPages[2];

    const inspectTocPageLinks = (page: (typeof allPages)[number]) => {
      const annots = page.node.lookup(PDFName.of("Annots"), PDFArray);
      const links: Array<{ y1: number; y2: number; destRef: PDFRef }> = [];
      for (let i = 0; i < annots.size(); i++) {
        const dict = loaded.context.lookup(annots.get(i), PDFDict);
        const rect = dict.lookup(PDFName.of("Rect"), PDFArray);
        const y1 = (rect.get(1) as PDFNumber).asNumber();
        const y2 = (rect.get(3) as PDFNumber).asNumber();
        const dest = dict.lookup(PDFName.of("Dest"), PDFArray);
        links.push({ y1, y2, destRef: dest.get(0) as PDFRef });
      }
      return links;
    };

    const page1Links = inspectTocPageLinks(tocPage1);
    const page2Links = inspectTocPageLinks(tocPage2);

    expect(page1Links.length).toBeGreaterThan(0);
    expect(page2Links.length).toBeGreaterThan(0);
    expect(page1Links.length + page2Links.length).toBe(exhibits.length);

    // Every wrapped row must be taller than a single-line row (> 40pt) and stay above bottom safe margin (52pt)
    for (const links of [page1Links, page2Links]) {
      for (let i = 0; i < links.length; i++) {
        const height = links[i].y2 - links[i].y1;
        expect(height).toBeGreaterThan(44);
        expect(links[i].y1).toBeGreaterThanOrEqual(52);
        if (i > 0) {
          // Contiguous non-overlapping vertical stacking
          expect(Math.abs(links[i].y2 - links[i - 1].y1)).toBeLessThan(0.1);
        }
      }
    }

    // Verify all links point to the exact compiled exhibit start pages
    const combinedLinks = [...page1Links, ...page2Links];
    for (let i = 0; i < exhibits.length; i++) {
      const expectedPage = allPages[result.entries[i].startPage - 1];
      expect(combinedLinks[i].destRef.toString()).toBe(
        expectedPage.ref.toString(),
      );
    }
  });
});
