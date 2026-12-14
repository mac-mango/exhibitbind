"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  FilePlus2,
  FileText,
  Layers,
  Loader2,
  Stamp,
  Upload,
  X,
} from "lucide-react";

interface DropzoneProps {
  compact: boolean;
  isInspecting: boolean;
  isLoadingSample: boolean;
  errorMessage: string | null;
  onDismissError: () => void;
  onFilesSelected: (files: FileList | File[]) => void;
  onLoadSample: () => void;
}

export function Dropzone({
  compact,
  isInspecting,
  isLoadingSample,
  errorMessage,
  onDismissError,
  onFilesSelected,
  onLoadSample,
}: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const related = event.relatedTarget as Node | null;
    if (!related || !event.currentTarget.contains(related)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragOver(false);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      onFilesSelected(event.dataTransfer.files);
    }
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      onFilesSelected(event.target.files);
      event.target.value = "";
    }
  };

  const openFilePicker = () => {
    inputRef.current?.click();
  };

  const errorBanner = errorMessage ? (
    <div
      id="upload-error-banner"
      role="alert"
      className="flex items-start justify-between gap-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
        <p className="leading-snug">{errorMessage}</p>
      </div>
      <button
        id="dismiss-error-btn"
        type="button"
        onClick={onDismissError}
        aria-label="Dismiss error message"
        className="shrink-0 rounded p-1 text-[#991B1B] hover:bg-[#FEE2E2] cursor-pointer"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  ) : null;

  if (compact) {
    return (
      <div className="space-y-2.5">
        <div
          id="compact-dropzone"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3 transition-colors ${
            isDragOver
              ? "border-[#1B365D] bg-[#EEF2F7]"
              : "border-[#CBD5E1] bg-white hover:border-[#94A3B8]"
          }`}
        >
          <input
            ref={inputRef}
            id="exhibit-file-input"
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            onChange={handleInputChange}
            className="sr-only"
          />

          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F1F5F9] text-[#1B365D]">
              {isInspecting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FilePlus2 className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#0F172A]">
                {isInspecting
                  ? "Inspecting uploaded exhibit files..."
                  : isDragOver
                    ? "Release to append exhibits to binder"
                    : "Drop additional PDFs, PNGs, or JPGs here"}
              </p>
              <p className="text-xs text-[#64748B]">
                Appended to the bottom of your queue · Drag rows below to reorder
              </p>
            </div>
          </div>

          <button
            id="compact-add-files-btn"
            type="button"
            disabled={isInspecting}
            onClick={openFilePicker}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#1B365D] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B365D] transition-colors hover:bg-[#1B365D] hover:text-white disabled:opacity-60 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Add Exhibit Files</span>
          </button>
        </div>

        {errorBanner}
      </div>
    );
  }

  return (
    <section className="mx-auto w-full max-w-3xl py-6 sm:py-10">
      <div className="text-center">
        <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8A6A2C]">
          <span className="h-px w-6 bg-[#D4B475]" aria-hidden="true" />
          Court-Ready Document Assembly
          <span className="h-px w-6 bg-[#D4B475]" aria-hidden="true" />
        </p>

        <h1 className="mt-3 font-serif text-3xl sm:text-[40px] font-medium leading-[1.16] tracking-tight text-[#0F172A]">
          Assemble court-ready exhibit binders in seconds — entirely in your browser.
        </h1>

        <p
          id="hero-trust-line"
          className="mt-3 font-mono text-xs sm:text-[13px] font-medium tracking-wide text-[#1B365D]"
        >
          Zero AI • Zero Cloud Uploads • 100% Deterministic Browser PDF Engine
        </p>

        <p className="mx-auto mt-3 max-w-2xl text-sm sm:text-[15px] leading-relaxed text-[#475569]">
          Combine multi-page PDFs and image scans into a single standardized filing with
          automatic exhibit dividers, a clickable Table of Contents, and sequential Bates
          stamps.
        </p>

        {/* Concise 3-item Capability Strip */}
        <div className="mt-6 inline-flex flex-wrap items-center justify-center gap-x-5 gap-y-2 rounded-full border border-[#E2E6EC] bg-white px-5 py-2 text-xs font-medium text-[#334155] shadow-2xs">
          <span className="inline-flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5 text-[#1B365D]" />
            Standardize US Letter / A4
          </span>
          <span className="hidden sm:inline text-[#CBD5E1]" aria-hidden="true">
            •
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-[#1B365D]" />
            Clickable TOC &amp; Dividers
          </span>
          <span className="hidden sm:inline text-[#CBD5E1]" aria-hidden="true">
            •
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Stamp className="h-3.5 w-3.5 text-[#8A6A2C]" />
            Custom Bates Stamping
          </span>
        </div>
      </div>

      {/* Main Archival Dropzone */}
      <div className="mt-8 space-y-4">
        <div
          id="empty-dropzone"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={openFilePicker}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              openFilePicker();
            }
          }}
          aria-label="Upload PDF, PNG, or JPG exhibit files"
          className={`group relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 sm:py-14 text-center transition-all cursor-pointer ${
            isDragOver
              ? "border-[#1B365D] bg-[#EEF2F7] shadow-inner"
              : "border-[#CBD5E1] bg-white hover:border-[#1B365D] hover:bg-[#FCFBF9] shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
          }`}
        >
          <input
            ref={inputRef}
            id="exhibit-file-input"
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            onChange={handleInputChange}
            className="sr-only"
          />

          <div
            className={`flex h-14 w-14 items-center justify-center rounded-xl border transition-colors ${
              isDragOver
                ? "border-[#1B365D] bg-[#1B365D] text-white"
                : "border-[#E2E6EC] bg-[#F8F7F4] text-[#1B365D] group-hover:border-[#1B365D]/30 group-hover:bg-[#EEF2F7]"
            }`}
          >
            {isInspecting ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <Upload className="h-6 w-6" />
            )}
          </div>

          <p className="mt-4 font-serif text-xl font-medium text-[#0F172A]">
            {isInspecting
              ? "Inspecting exhibit documents..."
              : isDragOver
                ? "Drop files to begin assembling your binder"
                : "Drop exhibit PDFs or image scans here"}
          </p>

          <p className="mt-1.5 text-sm text-[#475569]">
            or{" "}
            <span className="font-semibold text-[#1B365D] underline decoration-[#1B365D]/40 underline-offset-4 group-hover:decoration-[#1B365D]">
              browse files from your computer
            </span>
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono text-[#64748B]">
            <span className="rounded border border-[#E2E6EC] bg-[#F8F7F4] px-2 py-0.5">
              .PDF (multi-page)
            </span>
            <span className="rounded border border-[#E2E6EC] bg-[#F8F7F4] px-2 py-0.5">
              .PNG
            </span>
            <span className="rounded border border-[#E2E6EC] bg-[#F8F7F4] px-2 py-0.5">
              .JPG / .JPEG
            </span>
          </div>
        </div>

        {errorBanner}

        {/* High-Visibility 1-Click Sample Case CTA */}
        <div className="paper-card flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-xl px-5 py-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#0F172A]">
              Want to inspect a compiled binder immediately?
            </p>
            <p className="mt-0.5 text-xs text-[#475569]">
              Load <span className="font-medium text-[#0F172A]">Smith v. Acme Logistics, Inc.</span>{" "}
              (5 realistic PDF &amp; photo exhibits) and auto-compile with Bates stamps in seconds.
            </p>
          </div>
          <button
            id="empty-load-sample-btn"
            type="button"
            disabled={isLoadingSample}
            onClick={onLoadSample}
            className="inline-flex w-full sm:w-auto shrink-0 items-center justify-center gap-2 rounded-lg bg-[#1B365D] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#142947] disabled:opacity-60 cursor-pointer"
          >
            {isLoadingSample ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <BookOpen className="h-4 w-4" />
            )}
            <span>
              {isLoadingSample
                ? "Generating Sample Case..."
                : "Load Sample Case (5 Exhibits)"}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
