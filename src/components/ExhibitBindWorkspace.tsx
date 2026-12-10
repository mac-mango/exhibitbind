"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import {
  DEFAULT_BINDER_CONFIG,
  SAMPLE_CASE_CONFIG,
  type BinderConfig,
  type CompileProgress,
  type CompileResult,
  type ExhibitItem,
  type ExhibitLabelStyle,
} from "@/lib/types";
import {
  compileExhibitBinder,
  estimateBinder,
  generateSampleExhibits,
  inspectUploadedFile,
} from "@/lib/pdf";
import { Header } from "./Header";
import { Dropzone } from "./Dropzone";
import { ExhibitList } from "./ExhibitList";
import { ConfigSidebar } from "./ConfigSidebar";
import {
  PdfPreviewPane,
  type CompiledSnapshotMeta,
} from "./PdfPreviewPane";
import { FeedbackModal } from "./FeedbackModal";

function revokeThumbnails(items: ExhibitItem[]) {
  for (const item of items) {
    if (item.thumbnailUrl) {
      URL.revokeObjectURL(item.thumbnailUrl);
    }
  }
}

export function ExhibitBindWorkspace() {
  const [exhibits, setExhibits] = useState<ExhibitItem[]>([]);
  const [config, setConfig] = useState<BinderConfig>(DEFAULT_BINDER_CONFIG);
  const [compileResult, setCompileResult] = useState<CompileResult | null>(
    null,
  );
  const [compiledMeta, setCompiledMeta] = useState<CompiledSnapshotMeta | null>(
    null,
  );
  const [compileVersion, setCompileVersion] = useState(0);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isCompiling, setIsCompiling] = useState(false);
  const [progress, setProgress] = useState<CompileProgress | null>(null);
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);

  const compileSeqRef = useRef(0);
  const exhibitsRef = useRef<ExhibitItem[]>([]);
  const pdfBlobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    exhibitsRef.current = exhibits;
  }, [exhibits]);

  const replacePdfBlobUrl = useCallback((nextBytes: Uint8Array | null) => {
    if (pdfBlobUrlRef.current) {
      URL.revokeObjectURL(pdfBlobUrlRef.current);
      pdfBlobUrlRef.current = null;
    }
    if (!nextBytes) {
      setPdfBlobUrl(null);
      return;
    }
    const blob = new Blob([new Uint8Array(nextBytes)], {
      type: "application/pdf",
    });
    const url = URL.createObjectURL(blob);
    pdfBlobUrlRef.current = url;
    setPdfBlobUrl(url);
  }, []);

  // Revoke any remaining object URLs on unmount
  useEffect(() => {
    return () => {
      revokeThumbnails(exhibitsRef.current);
      if (pdfBlobUrlRef.current) {
        URL.revokeObjectURL(pdfBlobUrlRef.current);
        pdfBlobUrlRef.current = null;
      }
    };
  }, []);

  // Live binder page & Bates estimation
  const estimate = useMemo(
    () => estimateBinder(exhibits, config),
    [exhibits, config],
  );

  const runCompile = useCallback(
    async (targetExhibits: ExhibitItem[], targetConfig: BinderConfig) => {
      if (targetExhibits.length === 0) return;

      const seq = ++compileSeqRef.current;
      setCompileVersion(seq);
      setIsCompiling(true);
      setErrorMessage(null);
      setProgress({
        phase: "preparing",
        percent: 5,
        message: "Preparing exhibit binder...",
      });

      try {
        const result = await compileExhibitBinder(
          targetExhibits,
          targetConfig,
          (p) => {
            if (compileSeqRef.current === seq) {
              setProgress(p);
            }
          },
        );

        if (compileSeqRef.current !== seq) return;

        replacePdfBlobUrl(result.pdfBytes);
        setCompileResult(result);
        setCompiledMeta({
          includeCoverPage: targetConfig.includeCoverPage,
          includeTableOfContents: targetConfig.includeTableOfContents,
          tocStartPage: targetConfig.includeTableOfContents
            ? targetConfig.includeCoverPage
              ? 2
              : 1
            : null,
          labelStyle: targetConfig.labelStyle,
        });
        setIsDirty(false);
      } catch (err) {
        if (compileSeqRef.current !== seq) return;
        const message =
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while compiling the PDF binder.";
        setErrorMessage(`Compilation failed: ${message}`);
      } finally {
        if (compileSeqRef.current === seq) {
          setIsCompiling(false);
          setProgress(null);
        }
      }
    },
    [replacePdfBlobUrl],
  );

  const handleFilesSelected = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setIsInspecting(true);
    setErrorMessage(null);

    const added: ExhibitItem[] = [];
    const errors: string[] = [];

    for (const file of files) {
      try {
        const item = await inspectUploadedFile(file);
        added.push(item);
      } catch (err) {
        const reason =
          err instanceof Error ? err.message : "Unsupported or unreadable file";
        errors.push(`${file.name}: ${reason}`);
      }
    }

    if (added.length > 0) {
      setExhibits((prev) => [...prev, ...added]);
      setIsDirty(true);
    }

    if (errors.length > 0) {
      setErrorMessage(
        errors.length === 1
          ? errors[0]
          : `${errors.length} files could not be added — ${errors.join("; ")}`,
      );
    }

    setIsInspecting(false);
  }, []);

  const handleLoadSampleCase = useCallback(async () => {
    if (isLoadingSample) return;
    setIsLoadingSample(true);
    setErrorMessage(null);

    try {
      const sampleExhibits = await generateSampleExhibits();
      const nextConfig: BinderConfig = {
        ...config,
        ...SAMPLE_CASE_CONFIG,
        includeCoverPage: true,
        includeTableOfContents: true,
        includeDividerSheets: true,
        bates: {
          ...config.bates,
          ...(SAMPLE_CASE_CONFIG.bates ?? {}),
        },
      };

      revokeThumbnails(exhibitsRef.current);
      setExhibits(sampleExhibits);
      setConfig(nextConfig);
      setIsDirty(true);

      await runCompile(sampleExhibits, nextConfig);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to generate sample litigation exhibits.";
      setErrorMessage(`Sample case error: ${message}`);
    } finally {
      setIsLoadingSample(false);
    }
  }, [config, isLoadingSample, runCompile]);

  const handleClearAll = useCallback(() => {
    compileSeqRef.current += 1;
    revokeThumbnails(exhibitsRef.current);
    replacePdfBlobUrl(null);
    setExhibits([]);
    setCompileResult(null);
    setCompiledMeta(null);
    setIsDirty(false);
    setIsCompiling(false);
    setProgress(null);
    setErrorMessage(null);
  }, [replacePdfBlobUrl]);

  const handleReorder = useCallback((nextExhibits: ExhibitItem[]) => {
    setExhibits(nextExhibits);
    setIsDirty(true);
  }, []);

  const handleRename = useCallback((id: string, title: string) => {
    setExhibits((prev) =>
      prev.map((item) => (item.id === id ? { ...item, title } : item)),
    );
    setIsDirty(true);
  }, []);

  const handleRemove = useCallback(
    (id: string) => {
      setExhibits((prev) => {
        const target = prev.find((item) => item.id === id);
        if (target?.thumbnailUrl) {
          URL.revokeObjectURL(target.thumbnailUrl);
        }
        const next = prev.filter((item) => item.id !== id);
        if (next.length === 0) {
          compileSeqRef.current += 1;
          replacePdfBlobUrl(null);
          setCompileResult(null);
          setCompiledMeta(null);
          setIsDirty(false);
          setIsCompiling(false);
          setProgress(null);
        } else {
          setIsDirty(true);
        }
        return next;
      });
    },
    [replacePdfBlobUrl],
  );

  const handleChangeConfig = useCallback(
    (updater: (prev: BinderConfig) => BinderConfig) => {
      setConfig((prev) => updater(prev));
      setIsDirty(true);
    },
    [],
  );

  const handleChangeLabelStyle = useCallback((labelStyle: ExhibitLabelStyle) => {
    setConfig((prev) =>
      prev.labelStyle === labelStyle ? prev : { ...prev, labelStyle },
    );
    setIsDirty(true);
  }, []);

  const handleCompileClick = useCallback(() => {
    void runCompile(exhibits, config);
  }, [exhibits, config, runCompile]);

  const handleDownloadPdf = useCallback(() => {
    if (!compileResult || !pdfBlobUrl) return;
    const anchor = document.createElement("a");
    anchor.href = pdfBlobUrl;
    anchor.download = compileResult.fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  }, [compileResult, pdfBlobUrl]);

  const hasExhibits = exhibits.length > 0;

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F7F4]">
      <Header
        exhibitCount={exhibits.length}
        isLoadingSample={isLoadingSample}
        onLoadSample={handleLoadSampleCase}
        onClearAll={handleClearAll}
        onOpenFeedback={() => setFeedbackOpen(true)}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {!hasExhibits ? (
          <Dropzone
            compact={false}
            isInspecting={isInspecting}
            isLoadingSample={isLoadingSample}
            errorMessage={errorMessage}
            onDismissError={() => setErrorMessage(null)}
            onFilesSelected={handleFilesSelected}
            onLoadSample={handleLoadSampleCase}
          />
        ) : (
          <div className="space-y-5">
            {/* Active Workspace Title Bar */}
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E2E6EC] pb-3">
              <div className="min-w-0">
                <h1 className="font-serif text-2xl font-medium tracking-tight text-[#0F172A] truncate">
                  {config.caseName.trim() || "Exhibit Binder Workspace"}
                </h1>
                {(config.caseNumber.trim() || config.courtName.trim()) && (
                  <p className="mt-0.5 text-xs text-[#475569] truncate">
                    {[config.caseNumber.trim(), config.courtName.trim()]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
              <span className="font-mono text-xs text-[#64748B]">
                {config.pageSize === "LETTER" ? "US Letter" : "A4"} ·{" "}
                {config.labelStyle === "ALPHA"
                  ? "Exhibit A, B, C"
                  : "Exhibit 1, 2, 3"}
              </span>
            </div>

            {/* Clean 2-Column Legal Assembly Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px] items-start gap-6">
              {/* Main Left Column: Compact Dropzone -> Sortable Exhibit List -> Compiled PDF Preview */}
              <div className="min-w-0 space-y-5">
                <Dropzone
                  compact={true}
                  isInspecting={isInspecting}
                  isLoadingSample={isLoadingSample}
                  errorMessage={errorMessage}
                  onDismissError={() => setErrorMessage(null)}
                  onFilesSelected={handleFilesSelected}
                  onLoadSample={handleLoadSampleCase}
                />

                <ExhibitList
                  exhibits={exhibits}
                  labelStyle={config.labelStyle}
                  estimate={estimate}
                  onReorder={handleReorder}
                  onRename={handleRename}
                  onRemove={handleRemove}
                  onChangeLabelStyle={handleChangeLabelStyle}
                />

                <PdfPreviewPane
                  config={config}
                  estimate={estimate}
                  compileResult={compileResult}
                  compiledMeta={compiledMeta}
                  compileVersion={compileVersion}
                  pdfBlobUrl={pdfBlobUrl}
                  isDirty={isDirty}
                  isCompiling={isCompiling}
                  progress={progress}
                  onCompile={handleCompileClick}
                  onDownload={handleDownloadPdf}
                />
              </div>

              {/* Right Column: Sticky Binder Configuration Sidebar */}
              <ConfigSidebar
                config={config}
                estimate={estimate}
                exhibitCount={exhibits.length}
                compileResult={compileResult}
                isDirty={isDirty}
                isCompiling={isCompiling}
                onChangeConfig={handleChangeConfig}
                onCompile={handleCompileClick}
                onDownload={handleDownloadPdf}
              />
            </div>
          </div>
        )}
      </main>

      <footer className="mt-auto border-t border-[#E2E6EC] bg-white/80">
        <div className="mx-auto flex max-w-[1440px] flex-col md:flex-row items-center justify-between gap-2.5 px-4 py-3.5 text-xs text-[#64748B] sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#166534]" />
            <span>
              <strong className="font-medium text-[#334155]">ExhibitBind</strong>{" "}
              processes all files strictly inside your browser memory. Zero files are
              ever uploaded.
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs">
            <span className="text-[#64748B]">
              Need custom court templates or firm features?{" "}
              <button
                id="footer-feedback-cta"
                type="button"
                onClick={() => setFeedbackOpen(true)}
                className="font-semibold text-[#1B365D] underline decoration-[#CBD5E1] underline-offset-2 transition-colors hover:decoration-[#1B365D] cursor-pointer"
              >
                Feedback / Pro Access
              </button>
            </span>
            <span className="hidden sm:inline text-[#CBD5E1]" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-[11px] text-[#94A3B8]">
              US Letter &amp; A4
            </span>
          </div>
        </div>
      </footer>

      <FeedbackModal
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
      />
    </div>
  );
}
