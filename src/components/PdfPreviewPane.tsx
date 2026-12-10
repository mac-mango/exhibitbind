"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  ZoomIn,
  ZoomOut,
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
  formatBatesRange,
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
  compileVersion: number;
  pdfBlobUrl: string | null;
  isDirty: boolean;
  isCompiling: boolean;
  progress: CompileProgress | null;
  onCompile: () => void;
  onDownload: () => void;
}

interface PdfJsViewport {
  width: number;
  height: number;
  convertToViewportRectangle: (
    rect: [number, number, number, number],
  ) => [number, number, number, number];
}

interface PdfJsAnnotation {
  subtype?: string;
  dest?: unknown;
  rect?: [number, number, number, number];
}

interface PdfJsRenderTask {
  promise: Promise<void>;
  cancel: () => void;
}

interface PdfJsPage {
  getViewport: (params: { scale: number }) => PdfJsViewport;
  render: (params: {
    canvas?: HTMLCanvasElement;
    canvasContext?: CanvasRenderingContext2D | null;
    viewport: PdfJsViewport;
    transform?: number[];
  }) => PdfJsRenderTask;
  getAnnotations: () => Promise<PdfJsAnnotation[]>;
}

interface PdfJsDoc {
  numPages: number;
  getPage: (pageNum: number) => Promise<PdfJsPage>;
  getPageIndex: (ref: unknown) => Promise<number>;
  destroy?: () => Promise<void>;
  loadingTask?: { destroy: () => Promise<void> };
}

interface PdfJsLoadingTask {
  promise: Promise<PdfJsDoc>;
  destroy: () => Promise<void>;
}

interface PdfJsModule {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (params: { data: Uint8Array }) => PdfJsLoadingTask;
}

interface CanvasLinkHotspot {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
  targetPage: number;
}

const ZOOM_MIN = 0.75;
const ZOOM_MAX = 1.75;
const ZOOM_STEP = 0.15;

let cachedPdfJsModulePromise: Promise<PdfJsModule> | null = null;

function loadLocalPdfJs(): Promise<PdfJsModule> {
  if (!cachedPdfJsModulePromise) {
    const runtimeImport = new Function(
      "url",
      "return import(url);",
    ) as (url: string) => Promise<PdfJsModule>;

    cachedPdfJsModulePromise = runtimeImport("/pdfjs/pdf.min.mjs").then(
      (mod) => {
        mod.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
        return mod;
      },
    );
  }
  return cachedPdfJsModulePromise;
}

export function PdfPreviewPane({
  config,
  estimate,
  compileResult,
  compiledMeta,
  compileVersion,
  pdfBlobUrl,
  isDirty,
  isCompiling,
  progress,
  onCompile,
  onDownload,
}: PdfPreviewPaneProps) {
  // Page navigation is keyed to `compileVersion`, so starting a recompile
  // immediately resets the active Jump button highlight back to Page 1.
  const [pageState, setPageState] = useState<{
    version: number;
    page: number;
  }>({
    version: compileVersion,
    page: 1,
  });
  const [zoom, setZoom] = useState(1.0);
  const [isExpanded, setIsExpanded] = useState(false);

  const [loadedDocState, setLoadedDocState] = useState<{
    bytes: Uint8Array;
    doc: PdfJsDoc | null;
    numPages: number;
    failed: boolean;
    docSeq: number;
  } | null>(null);
  const [hasPaintedOnce, setHasPaintedOnce] = useState(false);
  const [renderFailedSeq, setRenderFailedSeq] = useState<number | null>(null);
  const [hotspots, setHotspots] = useState<CanvasLinkHotspot[]>([]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<PdfJsRenderTask | null>(null);
  const docSeqRef = useRef(0);

  const pdfBytes = compileResult?.pdfBytes ?? null;
  const isCurrentBytesLoaded =
    pdfBytes !== null && loadedDocState?.bytes === pdfBytes;
  const pdfDoc = isCurrentBytesLoaded ? loadedDocState.doc : null;
  const numPages = isCurrentBytesLoaded ? loadedDocState.numPages : 0;
  const currentDocSeq = isCurrentBytesLoaded ? loadedDocState.docSeq : 0;
  const pdfJsFailed =
    (isCurrentBytesLoaded && loadedDocState.failed) ||
    (currentDocSeq > 0 && renderFailedSeq === currentDocSeq);

  const totalPagesToDisplay = numPages || compileResult?.totalPages || 0;
  const rawActivePage =
    pageState.version === compileVersion ? pageState.page : 1;
  const activePage =
    totalPagesToDisplay > 0
      ? Math.min(Math.max(1, rawActivePage), totalPagesToDisplay)
      : 1;

  const navigateToPage = (targetPage: number) => {
    if (totalPagesToDisplay <= 0) return;
    const clamped = Math.min(Math.max(1, targetPage), totalPagesToDisplay);
    setPageState({ version: compileVersion, page: clamped });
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

  // Load compiled PDF bytes locally using /pdfjs/pdf.min.mjs (zero external CDNs)
  useEffect(() => {
    if (!pdfBytes) return;

    let cancelled = false;
    let loadingTask: PdfJsLoadingTask | null = null;
    const seq = ++docSeqRef.current;

    (async () => {
      try {
        const pdfjsLib = await loadLocalPdfJs();
        if (cancelled) return;

        loadingTask = pdfjsLib.getDocument({ data: pdfBytes.slice() });
        const doc = await loadingTask.promise;

        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        setLoadedDocState({
          bytes: pdfBytes,
          doc,
          numPages: doc.numPages,
          failed: false,
          docSeq: seq,
        });
      } catch (err) {
        if (!cancelled) {
          console.error(
            "Local pdf.js canvas preview failed; falling back to native viewer:",
            err,
          );
          setLoadedDocState({
            bytes: pdfBytes,
            doc: null,
            numPages: 0,
            failed: true,
            docSeq: seq,
          });
        }
      }
    })();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
        renderTaskRef.current = null;
      }
      if (loadingTask) {
        void loadingTask.destroy();
      }
    };
  }, [pdfBytes]);

  // Double-buffered HiDPI canvas rendering: keeps previous page painted
  // untouched until the new page finishes rendering -> ZERO dark flash.
  useEffect(() => {
    if (!pdfDoc || pdfJsFailed) return;

    let cancelled = false;
    const targetPage = Math.min(Math.max(1, activePage), pdfDoc.numPages);
    const docSeqSnapshot = currentDocSeq;

    const renderPage = async () => {
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
        renderTaskRef.current = null;
      }

      try {
        const page = await pdfDoc.getPage(targetPage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const targetCssWidth = (isExpanded ? 760 : 600) * zoom;
        const cssScale = targetCssWidth / baseViewport.width;
        const viewport = page.getViewport({ scale: cssScale });
        const outputScale = Math.min(window.devicePixelRatio || 1, 2);

        // Render offscreen so the visible canvas never blanks or flashes
        const buffer = document.createElement("canvas");
        buffer.width = Math.floor(viewport.width * outputScale);
        buffer.height = Math.floor(viewport.height * outputScale);

        const bufferCtx = buffer.getContext("2d");
        const renderTask = page.render({
          canvas: buffer,
          canvasContext: bufferCtx,
          viewport,
          transform:
            outputScale !== 1
              ? [outputScale, 0, 0, outputScale, 0, 0]
              : undefined,
        });

        renderTaskRef.current = renderTask;
        await renderTask.promise;

        if (cancelled || !canvasRef.current) return;

        const visibleCanvas = canvasRef.current;
        const cssW = Math.floor(viewport.width);
        const cssH = Math.floor(viewport.height);
        visibleCanvas.width = buffer.width;
        visibleCanvas.height = buffer.height;
        visibleCanvas.style.width = `${cssW}px`;
        visibleCanvas.style.height = `${cssH}px`;

        const visibleCtx = visibleCanvas.getContext("2d");
        if (visibleCtx) {
          visibleCtx.drawImage(buffer, 0, 0);
        }

        renderTaskRef.current = null;
        setHasPaintedOnce(true);

        // Resolve interactive clickable PDF /Link annotations (e.g. TOC rows)
        const annots = await page.getAnnotations();
        if (cancelled) return;

        const resolvedHotspots: CanvasLinkHotspot[] = [];
        for (let i = 0; i < annots.length; i++) {
          const annot = annots[i];
          if (
            annot.subtype !== "Link" ||
            !annot.rect ||
            !Array.isArray(annot.dest) ||
            annot.dest.length === 0
          ) {
            continue;
          }
          try {
            const pageIndex = await pdfDoc.getPageIndex(annot.dest[0]);
            const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(
              annot.rect,
            );
            const left = Math.min(x1, x2);
            const top = Math.min(y1, y2);
            const width = Math.abs(x2 - x1);
            const height = Math.abs(y2 - y1);
            if (width > 2 && height > 2) {
              resolvedHotspots.push({
                id: `${targetPage}-${i}`,
                left,
                top,
                width,
                height,
                targetPage: pageIndex + 1,
              });
            }
          } catch {
            // Skip external or non-page link destinations
          }
        }
        if (!cancelled) {
          setHotspots(resolvedHotspots);
        }
      } catch (err) {
        const errorName =
          err && typeof err === "object" && "name" in err
            ? String((err as { name?: unknown }).name)
            : "";
        if (errorName === "RenderingCancelledException" || cancelled) {
          return;
        }
        console.error("Failed to render PDF page on canvas:", err);
        setRenderFailedSeq(docSeqSnapshot);
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
        renderTaskRef.current = null;
      }
    };
  }, [pdfDoc, activePage, zoom, isExpanded, pdfJsFailed, currentDocSeq]);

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
  const projectedBatesDisplay = formatBatesRange(
    estimate.batesStart,
    estimate.batesEnd,
  );
  const compiledBatesDisplay = formatBatesRange(
    compileResult?.batesStart,
    compileResult?.batesEnd,
  );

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
              title={projectedBatesDisplay ?? "Bates Stamping Disabled"}
              className="mt-0.5 font-mono text-sm font-semibold text-[#1B365D] truncate"
            >
              {projectedBatesDisplay ?? "Bates Stamping Disabled"}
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
      {!compileResult ? (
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

              {/* Zoom + Open in New Tab + Expand */}
              <div className="flex items-center gap-1.5">
                {!pdfJsFailed && (
                  <div className="inline-flex items-center rounded-md border border-[#E2E6EC] bg-[#F8F7F4] p-0.5">
                    <button
                      id="preview-zoom-out"
                      type="button"
                      disabled={zoom <= ZOOM_MIN}
                      onClick={() =>
                        setZoom((z) =>
                          Math.max(
                            ZOOM_MIN,
                            Number((z - ZOOM_STEP).toFixed(2)),
                          ),
                        )
                      }
                      aria-label="Zoom out"
                      className="flex h-7 w-7 items-center justify-center rounded text-[#334155] hover:bg-white disabled:opacity-40 cursor-pointer"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[44px] text-center font-mono text-[11px] font-medium text-[#334155]">
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      id="preview-zoom-in"
                      type="button"
                      disabled={zoom >= ZOOM_MAX}
                      onClick={() =>
                        setZoom((z) =>
                          Math.min(
                            ZOOM_MAX,
                            Number((z + ZOOM_STEP).toFixed(2)),
                          ),
                        )
                      }
                      aria-label="Zoom in"
                      className="flex h-7 w-7 items-center justify-center rounded text-[#334155] hover:bg-white disabled:opacity-40 cursor-pointer"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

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

            {/* Smooth Flash-Free Double-Buffered Canvas Preview (with native iframe fallback) */}
            {pdfJsFailed && pdfBlobUrl ? (
              <div
                id="pdf-viewer-container"
                className={
                  isExpanded
                    ? "relative flex-1 bg-[#E5E7EB]"
                    : "relative h-[680px] bg-[#E5E7EB]"
                }
              >
                <iframe
                  key={`${pdfBlobUrl}-p${activePage}`}
                  src={`${pdfBlobUrl}#page=${activePage}&navpanes=1&view=FitH`}
                  className="h-full w-full border-0 bg-white"
                  title="Compiled Exhibit Binder PDF"
                />
              </div>
            ) : (
              <div
                id="pdf-canvas-viewport"
                className={`relative flex justify-center overflow-auto bg-[#E5E7EB] p-5 sm:p-8 ${
                  isExpanded ? "flex-1" : "min-h-[540px] max-h-[760px]"
                }`}
              >
                {!hasPaintedOnce && (
                  <div className="flex flex-col items-center justify-center py-24 text-sm text-[#475569]">
                    <Loader2 className="h-6 w-6 animate-spin text-[#1B365D]" />
                    <span className="mt-2 font-medium">
                      Rendering PDF pages locally...
                    </span>
                  </div>
                )}

                <div
                  className={`relative inline-block self-start ${
                    hasPaintedOnce ? "block" : "hidden"
                  }`}
                >
                  <canvas
                    ref={canvasRef}
                    id="pdf-preview-canvas"
                    className="block rounded-[2px] bg-white shadow-[0_12px_32px_rgba(15,23,42,0.18)] ring-1 ring-[#0F172A]/8"
                  />

                  {/* Interactive clickable PDF link overlays (e.g. clickable TOC rows) */}
                  {hotspots.map((spot) => (
                    <button
                      key={spot.id}
                      type="button"
                      onClick={() => navigateToPage(spot.targetPage)}
                      aria-label={`Jump to page ${spot.targetPage}`}
                      title={`Jump to page ${spot.targetPage}`}
                      style={{
                        left: `${spot.left}px`,
                        top: `${spot.top}px`,
                        width: `${spot.width}px`,
                        height: `${spot.height}px`,
                      }}
                      className="absolute rounded-[2px] transition-colors hover:bg-[#1B365D]/8 focus-visible:outline-2 focus-visible:outline-[#1B365D] cursor-pointer"
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E6EC] bg-[#FCFBF9] px-3.5 py-2 text-[11px] text-[#64748B]">
              <span>
                Click any row on the Table of Contents page or use the Jump bar
                to navigate smoothly.
              </span>
              <span className="font-mono text-[#475569]">
                {config.pageSize === "LETTER" ? "US Letter (8.5×11)" : "A4"}
                {compiledBatesDisplay ? ` · ${compiledBatesDisplay}` : ""}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
