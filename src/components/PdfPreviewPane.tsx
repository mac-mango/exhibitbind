"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FileCheck,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
} from "lucide-react";
import type {
  BinderConfig,
  BinderEstimate,
  CompileProgress,
  CompileResult,
  ExhibitLabelStyle,
} from "@/lib/types";
import {
  buildOutputFileName,
  formatExhibitShortTag,
  formatFileSize,
} from "@/lib/pdf";

export interface CompiledSnapshotMeta {
  includeCoverPage: boolean;
  includeTableOfContents: boolean;
  tocStartPage: number | null;
  labelStyle: ExhibitLabelStyle;
}

interface PdfPreviewPaneProps {
  config: BinderConfig;
  estimate: BinderEstimate;
  compileResult: CompileResult | null;
  compiledMeta: CompiledSnapshotMeta | null;
  pdfBlobUrl: string | null;
  isDirty: boolean;
  isCompiling: boolean;
  progress: CompileProgress | null;
  onCompile: () => void;
  onDownload: () => void;
}

export function PdfPreviewPane({
  config,
  estimate,
  compileResult,
  compiledMeta,
  pdfBlobUrl,
  isDirty,
  isCompiling,
  progress,
  onCompile,
  onDownload,
}: PdfPreviewPaneProps) {
  const [pageState, setPageState] = useState<{
    blobUrl: string | null;
    page: number;
    jumpToken: number;
  }>({
    blobUrl: null,
    page: 1,
    jumpToken: 0,
  });
  const [isExpanded, setIsExpanded] = useState(false);

  const totalPagesToDisplay = compileResult?.totalPages ?? 0;
  const activePage =
    totalPagesToDisplay > 0
      ? pageState.blobUrl === pdfBlobUrl
        ? Math.min(Math.max(1, pageState.page), totalPagesToDisplay)
        : 1
      : 1;
  const jumpToken = pageState.blobUrl === pdfBlobUrl ? pageState.jumpToken : 0;

  const navigateToPage = (targetPage: number) => {
    if (totalPagesToDisplay <= 0) return;
    const clamped = Math.min(Math.max(1, targetPage), totalPagesToDisplay);
    setPageState((prev) => ({
      blobUrl: pdfBlobUrl,
      page: clamped,
      jumpToken: prev.jumpToken + 1,
    }));
  };

  // Close full-screen modal on Escape
  useEffect(() => {
    if (!isExpanded) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsExpanded(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isExpanded]);

  const breakdownParts = useMemo(() => {
    const parts: string[] = [];
    if (estimate.coverPages > 0) parts.push(`${estimate.coverPages} Cover`);
    if (estimate.tocPages > 0) parts.push(`${estimate.tocPages} TOC`);
    if (estimate.dividerPages > 0)
      parts.push(`${estimate.dividerPages} Dividers`);
    parts.push(`${estimate.contentPages} Exhibit`);
    return parts.join(" · ");
  }, [estimate]);

  const activeSectionLabel = useMemo(() => {
    if (!compileResult) return "";
    if (compiledMeta?.includeCoverPage && activePage === 1) {
      return "Cover Page";
    }
    if (
      compiledMeta?.includeTableOfContents &&
      compiledMeta.tocStartPage !== null
    ) {
      const firstExhibitStart =
        compileResult.entries[0]?.startPage ?? compileResult.totalPages + 1;
      if (
        activePage >= compiledMeta.tocStartPage &&
        activePage < firstExhibitStart
      ) {
        return "Table of Contents";
      }
    }
    const matchingEntry = compileResult.entries.find(
      (entry) => activePage >= entry.startPage && activePage <= entry.endPage,
    );
    if (matchingEntry) {
      return `${matchingEntry.label} — ${matchingEntry.title}`;
    }
    return `Page ${activePage}`;
  }, [compileResult, compiledMeta, activePage]);

  const displayFileName =
    compileResult?.fileName ?? buildOutputFileName(config);

  const iframeSrc = pdfBlobUrl
    ? `${pdfBlobUrl}#page=${activePage}&navpanes=1&view=FitH`
    : null;

  return (
    <section
      aria-labelledby="binder-preview-heading"
      className="paper-card overflow-hidden rounded-xl"
    >
      {/* Live Estimate & Primary Compile/Download Strip */}
      <div className="border-b border-[#E2E6EC] bg-[#FCFBF9] p-4 sm:p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="binder-preview-heading"
                className="font-serif text-lg font-semibold tracking-tight text-[#0F172A]"
              >
                Binder Summary &amp; Preview
              </h2>
              {compileResult && !isDirty && !isCompiling && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#166534]">
                  <CheckCircle2 className="h-3 w-3" />
                  Compiled
                </span>
              )}
              {compileResult && isDirty && !isCompiling && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-[#92400E]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
                  Needs Recompile
                </span>
              )}
            </div>
            <p className="mt-0.5 font-mono text-xs text-[#64748B] truncate max-w-md">
              {displayFileName}
              {compileResult
                ? ` · ${formatFileSize(compileResult.pdfBytes.byteLength)}`
                : ""}
            </p>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              id="compile-binder-btn"
              type="button"
              disabled={isCompiling}
              onClick={onCompile}
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold shadow-xs transition-colors disabled:opacity-60 cursor-pointer ${
                !compileResult || isDirty
                  ? "bg-[#1B365D] text-white hover:bg-[#142947]"
                  : "border border-[#CBD5E1] bg-white text-[#1B365D] hover:border-[#1B365D] hover:bg-[#F8FAFC]"
              }`}
            >
              {isCompiling ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Compiling...</span>
                </>
              ) : compileResult ? (
                <>
                  <RefreshCw className="h-4 w-4" />
                  <span>{isDirty ? "Recompile PDF" : "Recompile"}</span>
                </>
              ) : (
                <>
                  <FileCheck className="h-4 w-4" />
                  <span>Compile Binder PDF</span>
                </>
              )}
            </button>

            <button
              id="download-pdf-btn"
              type="button"
              disabled={!compileResult || isCompiling}
              onClick={onDownload}
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold shadow-xs transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                compileResult && !isDirty
                  ? "bg-[#1B365D] text-white hover:bg-[#142947]"
                  : "border border-[#1B365D] bg-white text-[#1B365D] hover:bg-[#EEF2F7]"
              }`}
            >
              <Download className="h-4 w-4" />
              <span>
                Download Court-Ready PDF
                {compileResult
                  ? ` (${formatFileSize(compileResult.pdfBytes.byteLength)})`
                  : ""}
              </span>
            </button>
          </div>
        </div>

        {/* Estimate Metrics Row */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-lg border border-[#E2E6EC] bg-white px-3.5 py-2.5">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              Estimated Total Pages
            </span>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span
                id="estimate-total-pages"
                className="font-mono text-base font-semibold text-[#0F172A]"
              >
                {estimate.totalPages} pages
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-[#64748B] truncate">
              {breakdownParts}
            </p>
          </div>

          <div className="rounded-lg border border-[#E2E6EC] bg-white px-3.5 py-2.5">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              Projected Bates Range
            </span>
            <p
              id="estimate-bates-range"
              className="mt-0.5 font-mono text-sm font-semibold text-[#1B365D] truncate"
            >
              {estimate.batesStart && estimate.batesEnd
                ? estimate.batesStart === estimate.batesEnd
                  ? estimate.batesStart
                  : `${estimate.batesStart} → ${estimate.batesEnd}`
                : "Bates Stamping Disabled"}
            </p>
            <p className="mt-0.5 text-[11px] text-[#64748B]">
              {config.bates.enabled
                ? `${estimate.stampedPages} stamped ${
                    estimate.stampedPages === 1 ? "page" : "pages"
                  }`
                : "Enable in sidebar to stamp pages"}
            </p>
          </div>

          <div className="rounded-lg border border-[#E2E6EC] bg-white px-3.5 py-2.5">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              Build Status
            </span>
            <p className="mt-0.5 text-sm font-semibold text-[#0F172A]">
              {isCompiling
                ? "Assembling PDF..."
                : compileResult
                  ? isDirty
                    ? "Changes Pending"
                    : "Ready for Filing"
                  : "Not Yet Compiled"}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-[#64748B]">
              {compileResult
                ? `Built ${compileResult.totalPages} pp. in ${(
                    compileResult.durationMs / 1000
                  ).toFixed(2)}s`
                : "100% in-browser pdf-lib engine"}
            </p>
          </div>
        </div>

        {/* Compilation Progress Bar */}
        {isCompiling && progress && (
          <div
            id="compile-progress-bar"
            role="status"
            aria-live="polite"
            className="mt-3.5 rounded-lg border border-[#CBD5E1] bg-white p-3"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#0F172A]">
                {progress.message}
              </span>
              <span className="font-mono font-semibold text-[#1B365D]">
                {Math.round(progress.percent)}%
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
              <div
                className="h-full rounded-full bg-[#1B365D] transition-all duration-200"
                style={{
                  width: `${Math.min(100, Math.max(4, progress.percent))}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Stale Settings Notice */}
        {isDirty && compileResult && !isCompiling && (
          <div
            id="stale-compile-notice"
            className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2 text-xs text-[#92400E]"
          >
            <span className="flex items-center gap-2 font-medium">
              <AlertCircle className="h-4 w-4 shrink-0 text-[#D97706]" />
              Settings or exhibit order changed — recompile to update the PDF
              preview and download.
            </span>
            <button
              type="button"
              onClick={onCompile}
              className="font-semibold text-[#92400E] underline underline-offset-2 hover:text-[#78350F] cursor-pointer"
            >
              Recompile now
            </button>
          </div>
        )}
      </div>

      {/* PDF Viewer Area (Inline or Full-Screen Modal) */}
      {!compileResult || !iframeSrc ? (
        <div className="flex flex-col items-center justify-center bg-[#F8F7F4] px-6 py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#E2E6EC] bg-white text-[#1B365D] shadow-2xs">
            <Eye className="h-5 w-5" />
          </div>
          <h3 className="mt-3 font-serif text-lg font-medium text-[#0F172A]">
            Compile to Inspect Your Court-Ready Binder
          </h3>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-[#475569]">
            Review your exhibit order and sidebar settings, then click{" "}
            <strong className="font-semibold text-[#0F172A]">
              Compile Binder PDF
            </strong>{" "}
            to generate the Cover Page, clickable Table of Contents, Exhibit
            Dividers, and Bates stamps locally in your browser.
          </p>
        </div>
      ) : (
        <div
          className={
            isExpanded
              ? "fixed inset-0 z-50 flex flex-col bg-[#0F172A]/80 backdrop-blur-xs p-3 sm:p-6"
              : "flex flex-col"
          }
        >
          <div
            className={
              isExpanded
                ? "mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-[#CBD5E1] bg-white shadow-2xl"
                : "flex flex-col"
            }
          >
            {/* Viewer Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6EC] bg-white px-3.5 py-2.5">
              {/* Page Navigation */}
              <div className="flex items-center gap-1.5">
                <button
                  id="preview-prev-page"
                  type="button"
                  disabled={activePage <= 1}
                  onClick={() => navigateToPage(activePage - 1)}
                  aria-label="Previous page"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E6EC] bg-white text-[#334155] transition-colors hover:bg-[#F8FAFC] hover:text-[#0F172A] disabled:opacity-40 cursor-pointer disabled:cursor-default"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <span
                  id="preview-page-indicator"
                  className="px-2 font-mono text-xs font-medium text-[#0F172A]"
                >
                  Page {activePage} of {totalPagesToDisplay}
                </span>

                <button
                  id="preview-next-page"
                  type="button"
                  disabled={activePage >= totalPagesToDisplay}
                  onClick={() => navigateToPage(activePage + 1)}
                  aria-label="Next page"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E6EC] bg-white text-[#334155] transition-colors hover:bg-[#F8FAFC] hover:text-[#0F172A] disabled:opacity-40 cursor-pointer disabled:cursor-default"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>

                {activeSectionLabel && (
                  <span
                    id="preview-active-section"
                    className="hidden xl:inline-block ml-2 max-w-[280px] truncate text-xs text-[#64748B]"
                  >
                    {activeSectionLabel}
                  </span>
                )}
              </div>

              {/* Open in New Tab + Expand */}
              <div className="flex items-center gap-1.5">
                {pdfBlobUrl && (
                  <a
                    id="preview-open-native"
                    href={pdfBlobUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#E2E6EC] bg-white px-2.5 text-xs font-medium text-[#334155] transition-colors hover:border-[#CBD5E1] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Open in New Tab</span>
                  </a>
                )}

                <button
                  id="preview-expand-btn"
                  type="button"
                  onClick={() => setIsExpanded((v) => !v)}
                  aria-label={
                    isExpanded ? "Exit full-screen preview" : "Expand preview"
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#E2E6EC] bg-white px-2.5 text-xs font-medium text-[#334155] transition-colors hover:border-[#CBD5E1] hover:bg-[#F8FAFC] hover:text-[#0F172A] cursor-pointer"
                >
                  {isExpanded ? (
                    <>
                      <Minimize2 className="h-3.5 w-3.5" />
                      <span>Close</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Expand</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Quick Exhibit Jump Bar */}
            <div
              id="preview-exhibit-jump-bar"
              className="flex items-center gap-1.5 overflow-x-auto border-b border-[#E2E6EC] bg-[#FCFBF9] px-3.5 py-2"
            >
              <span className="mr-1 inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#64748B]">
                <BookOpen className="h-3 w-3" />
                Jump:
              </span>

              {compiledMeta?.includeCoverPage && (
                <button
                  id="jump-cover-btn"
                  type="button"
                  onClick={() => navigateToPage(1)}
                  className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    activePage === 1
                      ? "bg-[#1B365D] text-white"
                      : "border border-[#E2E6EC] bg-white text-[#334155] hover:border-[#1B365D]/40 hover:text-[#1B365D]"
                  }`}
                >
                  Cover
                </button>
              )}

              {compiledMeta?.includeTableOfContents &&
                compiledMeta.tocStartPage !== null && (
                  <button
                    id="jump-toc-btn"
                    type="button"
                    onClick={() =>
                      navigateToPage(compiledMeta.tocStartPage ?? 1)
                    }
                    className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      activePage >= compiledMeta.tocStartPage &&
                      activePage <
                        (compileResult.entries[0]?.startPage ??
                          totalPagesToDisplay + 1)
                        ? "bg-[#1B365D] text-white"
                        : "border border-[#E2E6EC] bg-white text-[#334155] hover:border-[#1B365D]/40 hover:text-[#1B365D]"
                    }`}
                  >
                    TOC
                  </button>
                )}

              {compileResult.entries.map((entry, idx) => {
                const isActive =
                  activePage >= entry.startPage && activePage <= entry.endPage;
                const shortTag = formatExhibitShortTag(
                  idx,
                  compiledMeta?.labelStyle ?? config.labelStyle,
                );

                return (
                  <button
                    key={entry.exhibitId}
                    id={`jump-exhibit-${idx}`}
                    type="button"
                    title={`${entry.label}: ${entry.title} (p. ${entry.startPage})`}
                    onClick={() => navigateToPage(entry.startPage)}
                    className={`shrink-0 rounded-md px-2.5 py-1 font-mono text-xs font-medium transition-colors cursor-pointer ${
                      isActive
                        ? "bg-[#1B365D] text-white"
                        : "border border-[#E2E6EC] bg-white text-[#334155] hover:border-[#1B365D]/40 hover:text-[#1B365D]"
                    }`}
                  >
                    {shortTag}
                  </button>
                );
              })}
            </div>

            {/* Embedded Native PDF Preview (preserves clickable TOC links & PDF bookmarks) */}
            <div
              id="pdf-viewer-container"
              className={
                isExpanded
                  ? "relative flex-1 bg-[#E5E7EB]"
                  : "relative h-[680px] bg-[#E5E7EB]"
              }
            >
              <iframe
                key={`${pdfBlobUrl}-p${activePage}-t${jumpToken}`}
                src={iframeSrc}
                className="h-full w-full border-0 bg-[#525659]"
                title="Compiled Exhibit Binder PDF"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E6EC] bg-[#FCFBF9] px-3.5 py-2 text-[11px] text-[#64748B]">
              <span>
                Includes clickable Table of Contents links and PDF sidebar
                bookmarks.
              </span>
              <span className="font-mono text-[#475569]">
                {config.pageSize === "LETTER" ? "US Letter (8.5×11)" : "A4"}
                {compileResult.batesStart && compileResult.batesEnd
                  ? ` · ${compileResult.batesStart} – ${compileResult.batesEnd}`
                  : ""}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
