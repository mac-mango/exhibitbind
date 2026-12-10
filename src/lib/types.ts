export type PageSizeKey = "LETTER" | "A4";

export type ExhibitLabelStyle = "ALPHA" | "NUMERIC";

export type BatesPosition =
  | "bottom-right"
  | "bottom-left"
  | "top-right"
  | "top-left";

export interface BatesConfig {
  enabled: boolean;
  prefix: string;
  startNumber: number;
  padding: number;
  position: BatesPosition;
  stampFrontMatter: boolean;
}

export interface BinderConfig {
  caseName: string;
  caseNumber: string;
  courtName: string;
  preparedBy: string;
  pageSize: PageSizeKey;
  labelStyle: ExhibitLabelStyle;
  includeCoverPage: boolean;
  includeTableOfContents: boolean;
  includeDividerSheets: boolean;
  bates: BatesConfig;
}

export type ExhibitFileKind = "pdf" | "png" | "jpg";

export interface ExhibitItem {
  id: string;
  title: string;
  fileName: string;
  fileSize: number;
  kind: ExhibitFileKind;
  mimeType: string;
  bytes: Uint8Array;
  pageCount: number;
  thumbnailUrl?: string;
}

export interface CompiledTocEntry {
  exhibitId: string;
  label: string;
  title: string;
  fileName: string;
  kind: ExhibitFileKind;
  /** 1-based page number where this exhibit starts (divider sheet if enabled, else first content page) */
  startPage: number;
  /** 1-based page number of the first actual content page of this exhibit */
  contentStartPage: number;
  /** 1-based inclusive ending page number */
  endPage: number;
  /** Number of content pages in the original exhibit file */
  pageCount: number;
  batesStart: string | null;
  batesEnd: string | null;
}

export interface BinderEstimate {
  coverPages: number;
  tocPages: number;
  dividerPages: number;
  contentPages: number;
  totalPages: number;
  stampedPages: number;
  batesStart: string | null;
  batesEnd: string | null;
  entries: CompiledTocEntry[];
}

export interface CompileProgress {
  phase: "preparing" | "merging" | "toc" | "bates" | "finalizing";
  percent: number;
  message: string;
}

export interface CompileResult {
  pdfBytes: Uint8Array;
  totalPages: number;
  entries: CompiledTocEntry[];
  batesStart: string | null;
  batesEnd: string | null;
  durationMs: number;
  fileName: string;
}

export const PAGE_DIMENSIONS: Record<
  PageSizeKey,
  { width: number; height: number; label: string; dimensionsText: string }
> = {
  LETTER: {
    width: 612,
    height: 792,
    label: "US Letter",
    dimensionsText: "8.5 × 11 in",
  },
  A4: {
    width: 595.28,
    height: 841.89,
    label: "A4",
    dimensionsText: "210 × 297 mm",
  },
};

export const DEFAULT_BINDER_CONFIG: BinderConfig = {
  caseName: "",
  caseNumber: "",
  courtName: "",
  preparedBy: "",
  pageSize: "LETTER",
  labelStyle: "ALPHA",
  includeCoverPage: true,
  includeTableOfContents: true,
  includeDividerSheets: true,
  bates: {
    enabled: true,
    prefix: "EXH-",
    startNumber: 1,
    padding: 4,
    position: "bottom-right",
    stampFrontMatter: true,
  },
};

export const SAMPLE_CASE_CONFIG: Partial<BinderConfig> = {
  caseName: "Smith v. Acme Logistics, Inc.",
  caseNumber: "Case No. 2026-CV-04182",
  courtName: "Superior Court of the State of California, County of San Francisco",
  preparedBy: "Vance & Mercer LLP — Counsel for Plaintiff",
  bates: {
    enabled: true,
    prefix: "SMITH-",
    startNumber: 1,
    padding: 4,
    position: "bottom-right",
    stampFrontMatter: true,
  },
};
