"use client";

import { useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  Download,
  FileCheck,
  Layers,
  Loader2,
  RefreshCw,
  Scale,
  Stamp,
} from "lucide-react";
import {
  PAGE_DIMENSIONS,
  type BatesConfig,
  type BatesPosition,
  type BinderConfig,
  type BinderEstimate,
  type CompileResult,
} from "@/lib/types";
import { formatBatesNumber, formatFileSize } from "@/lib/pdf";

interface ConfigSidebarProps {
  config: BinderConfig;
  estimate: BinderEstimate;
  exhibitCount: number;
  compileResult: CompileResult | null;
  isDirty: boolean;
  isCompiling: boolean;
  onChangeConfig: (updater: (prev: BinderConfig) => BinderConfig) => void;
  onCompile: () => void;
  onDownload: () => void;
}

interface SwitchRowProps {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function SwitchRow({
  id,
  label,
  description,
  checked,
  onChange,
}: SwitchRowProps) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <label htmlFor={id} className="cursor-pointer select-none">
        <span className="block text-xs font-medium text-[#0F172A]">
          {label}
        </span>
        {description && (
          <span className="mt-0.5 block text-[11px] leading-snug text-[#64748B]">
            {description}
          </span>
        )}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
          checked
            ? "border-[#1B365D] bg-[#1B365D]"
            : "border-[#CBD5E1] bg-[#E2E8F0]"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-2xs transition-transform ${
            checked ? "translate-x-[18px]" : "translate-x-0.5"
          }`}
        />
      </button>
    </div>
  );
}

const BATES_POSITIONS: {
  value: BatesPosition;
  label: string;
  shortLabel: string;
  cornerClass: string;
}[] = [
  {
    value: "top-left",
    label: "Top Left",
    shortLabel: "TL",
    cornerClass: "top-2 left-2",
  },
  {
    value: "top-right",
    label: "Top Right",
    shortLabel: "TR",
    cornerClass: "top-2 right-2",
  },
  {
    value: "bottom-left",
    label: "Bottom Left",
    shortLabel: "BL",
    cornerClass: "bottom-2 left-2",
  },
  {
    value: "bottom-right",
    label: "Bottom Right",
    shortLabel: "BR",
    cornerClass: "bottom-2 right-2",
  },
];

export function ConfigSidebar({
  config,
  estimate,
  exhibitCount,
  compileResult,
  isDirty,
  isCompiling,
  onChangeConfig,
  onCompile,
  onDownload,
}: ConfigSidebarProps) {
  const [captionOpen, setCaptionOpen] = useState(true);
  const [structureOpen, setStructureOpen] = useState(true);
  const [batesOpen, setBatesOpen] = useState(true);

  const updateBates = (patch: Partial<BatesConfig>) => {
    onChangeConfig((prev) => ({
      ...prev,
      bates: { ...prev.bates, ...patch },
    }));
  };

  const sampleStartBates =
    estimate.batesStart ??
    formatBatesNumber(
      config.bates.prefix,
      config.bates.startNumber,
      config.bates.padding,
    );

  const sampleEndBates =
    estimate.batesEnd ??
    formatBatesNumber(
      config.bates.prefix,
      config.bates.startNumber + Math.max(0, estimate.totalPages - 1),
      config.bates.padding,
    );

  return (
    <aside
      aria-label="Binder Configuration"
      className="w-full lg:sticky lg:top-[80px] space-y-4"
    >
      <div className="paper-card overflow-hidden rounded-xl">
        {/* Sidebar Header */}
        <div className="border-b border-[#E2E6EC] bg-[#FCFBF9] px-4 py-3">
          <h2 className="font-serif text-base font-semibold tracking-tight text-[#0F172A]">
            Binder Configuration
          </h2>
          <p className="text-[11px] text-[#64748B]">
            Court formatting, cover caption &amp; Bates stamping
          </p>
        </div>

        <div className="divide-y divide-[#E2E6EC]">
          {/* Section 1: Case Caption */}
          <div>
            <button
              id="section-toggle-caption"
              type="button"
              onClick={() => setCaptionOpen((v) => !v)}
              aria-expanded={captionOpen}
              className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-[#FCFBF9] cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#334155]">
                <Scale className="h-3.5 w-3.5 text-[#1B365D]" />
                Case Caption
                <span className="font-normal normal-case tracking-normal text-[#94A3B8]">
                  (Optional)
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 text-[#64748B] transition-transform ${
                  captionOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {captionOpen && (
              <div className="space-y-2.5 px-4 pb-4 pt-0.5">
                <div>
                  <label
                    htmlFor="input-case-name"
                    className="block text-[11px] font-medium text-[#475569]"
                  >
                    Case Name
                  </label>
                  <input
                    id="input-case-name"
                    type="text"
                    value={config.caseName}
                    onChange={(e) =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        caseName: e.target.value,
                      }))
                    }
                    placeholder="e.g. Smith v. Acme Logistics, Inc."
                    className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] placeholder:text-[#94A3B8] transition-colors hover:border-[#94A3B8]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="input-case-number"
                    className="block text-[11px] font-medium text-[#475569]"
                  >
                    Case / Docket Number
                  </label>
                  <input
                    id="input-case-number"
                    type="text"
                    value={config.caseNumber}
                    onChange={(e) =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        caseNumber: e.target.value,
                      }))
                    }
                    placeholder="e.g. Case No. 2026-CV-04182"
                    className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A] placeholder:font-sans placeholder:text-[#94A3B8] transition-colors hover:border-[#94A3B8]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="input-court-name"
                    className="block text-[11px] font-medium text-[#475569]"
                  >
                    Court Name
                  </label>
                  <input
                    id="input-court-name"
                    type="text"
                    value={config.courtName}
                    onChange={(e) =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        courtName: e.target.value,
                      }))
                    }
                    placeholder="e.g. Superior Court of California"
                    className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] placeholder:text-[#94A3B8] transition-colors hover:border-[#94A3B8]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="input-prepared-by"
                    className="block text-[11px] font-medium text-[#475569]"
                  >
                    Prepared By
                  </label>
                  <input
                    id="input-prepared-by"
                    type="text"
                    value={config.preparedBy}
                    onChange={(e) =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        preparedBy: e.target.value,
                      }))
                    }
                    placeholder="e.g. Vance & Mercer LLP"
                    className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] placeholder:text-[#94A3B8] transition-colors hover:border-[#94A3B8]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Page & Binder Structure */}
          <div>
            <button
              id="section-toggle-structure"
              type="button"
              onClick={() => setStructureOpen((v) => !v)}
              aria-expanded={structureOpen}
              className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-[#FCFBF9] cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#334155]">
                <Layers className="h-3.5 w-3.5 text-[#1B365D]" />
                Page &amp; Binder Structure
              </span>
              <ChevronDown
                className={`h-4 w-4 text-[#64748B] transition-transform ${
                  structureOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {structureOpen && (
              <div className="space-y-3.5 px-4 pb-4 pt-0.5">
                {/* Page Size Segmented Control */}
                <div>
                  <span className="block text-[11px] font-medium text-[#475569]">
                    Standardized Page Size
                  </span>
                  <div
                    role="group"
                    aria-label="Standardized page size"
                    className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-lg border border-[#E2E6EC] bg-[#F8F7F4] p-1"
                  >
                    <button
                      id="page-size-letter"
                      type="button"
                      onClick={() =>
                        onChangeConfig((prev) => ({
                          ...prev,
                          pageSize: "LETTER",
                        }))
                      }
                      className={`rounded-md px-2.5 py-1.5 text-left transition-all cursor-pointer ${
                        config.pageSize === "LETTER"
                          ? "bg-[#1B365D] text-white shadow-2xs"
                          : "text-[#334155] hover:bg-white"
                      }`}
                    >
                      <span className="block text-xs font-semibold">
                        {PAGE_DIMENSIONS.LETTER.label}
                      </span>
                      <span
                        className={`block font-mono text-[10px] ${
                          config.pageSize === "LETTER"
                            ? "text-white/80"
                            : "text-[#64748B]"
                        }`}
                      >
                        {PAGE_DIMENSIONS.LETTER.dimensionsText}
                      </span>
                    </button>

                    <button
                      id="page-size-a4"
                      type="button"
                      onClick={() =>
                        onChangeConfig((prev) => ({
                          ...prev,
                          pageSize: "A4",
                        }))
                      }
                      className={`rounded-md px-2.5 py-1.5 text-left transition-all cursor-pointer ${
                        config.pageSize === "A4"
                          ? "bg-[#1B365D] text-white shadow-2xs"
                          : "text-[#334155] hover:bg-white"
                      }`}
                    >
                      <span className="block text-xs font-semibold">
                        {PAGE_DIMENSIONS.A4.label}
                      </span>
                      <span
                        className={`block font-mono text-[10px] ${
                          config.pageSize === "A4"
                            ? "text-white/80"
                            : "text-[#64748B]"
                        }`}
                      >
                        {PAGE_DIMENSIONS.A4.dimensionsText}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Exhibit Labeling Segmented Control */}
                <div>
                  <span className="block text-[11px] font-medium text-[#475569]">
                    Exhibit Labeling Scheme
                  </span>
                  <div
                    role="group"
                    aria-label="Exhibit labeling scheme"
                    className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-lg border border-[#E2E6EC] bg-[#F8F7F4] p-1"
                  >
                    <button
                      id="label-style-alpha"
                      type="button"
                      onClick={() =>
                        onChangeConfig((prev) => ({
                          ...prev,
                          labelStyle: "ALPHA",
                        }))
                      }
                      className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                        config.labelStyle === "ALPHA"
                          ? "bg-[#1B365D] text-white shadow-2xs"
                          : "text-[#334155] hover:bg-white"
                      }`}
                    >
                      Exhibit A, B, C
                    </button>
                    <button
                      id="label-style-numeric"
                      type="button"
                      onClick={() =>
                        onChangeConfig((prev) => ({
                          ...prev,
                          labelStyle: "NUMERIC",
                        }))
                      }
                      className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                        config.labelStyle === "NUMERIC"
                          ? "bg-[#1B365D] text-white shadow-2xs"
                          : "text-[#334155] hover:bg-white"
                      }`}
                    >
                      Exhibit 1, 2, 3
                    </button>
                  </div>
                </div>

                {/* Structure Switch Toggles */}
                <div className="space-y-1 border-t border-[#F1F5F9] pt-2">
                  <SwitchRow
                    id="toggle-cover-page"
                    label="Cover Page"
                    description="Formal court caption & exhibit summary"
                    checked={config.includeCoverPage}
                    onChange={(checked) =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        includeCoverPage: checked,
                      }))
                    }
                  />
                  <SwitchRow
                    id="toggle-toc"
                    label="Clickable Table of Contents"
                    description="Interactive PDF jump links to every exhibit"
                    checked={config.includeTableOfContents}
                    onChange={(checked) =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        includeTableOfContents: checked,
                      }))
                    }
                  />
                  <SwitchRow
                    id="toggle-dividers"
                    label="Exhibit Divider Sheets"
                    description="Slip sheet inserted before each exhibit"
                    checked={config.includeDividerSheets}
                    onChange={(checked) =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        includeDividerSheets: checked,
                      }))
                    }
                  />
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Bates Stamping */}
          <div>
            <button
              id="section-toggle-bates"
              type="button"
              onClick={() => setBatesOpen((v) => !v)}
              aria-expanded={batesOpen}
              className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-[#FCFBF9] cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#334155]">
                <Stamp className="h-3.5 w-3.5 text-[#8A6A2C]" />
                Bates Stamping
              </span>
              <ChevronDown
                className={`h-4 w-4 text-[#64748B] transition-transform ${
                  batesOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {batesOpen && (
              <div className="space-y-3 px-4 pb-4 pt-0.5">
                <SwitchRow
                  id="toggle-bates-enabled"
                  label="Enable Bates Stamping"
                  description="Sequential pagination stamped on every page"
                  checked={config.bates.enabled}
                  onChange={(checked) => updateBates({ enabled: checked })}
                />

                {config.bates.enabled && (
                  <div className="space-y-3 border-t border-[#F1F5F9] pt-3">
                    <div>
                      <label
                        htmlFor="input-bates-prefix"
                        className="block text-[11px] font-medium text-[#475569]"
                      >
                        Bates Prefix
                      </label>
                      <input
                        id="input-bates-prefix"
                        type="text"
                        value={config.bates.prefix}
                        onChange={(e) => updateBates({ prefix: e.target.value })}
                        placeholder="e.g. SMITH-"
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono text-xs font-medium text-[#0F172A] placeholder:text-[#94A3B8] transition-colors hover:border-[#94A3B8]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="input-bates-start"
                          className="block text-[11px] font-medium text-[#475569]"
                        >
                          Start Number
                        </label>
                        <input
                          id="input-bates-start"
                          type="number"
                          min={0}
                          step={1}
                          value={config.bates.startNumber}
                          onChange={(e) => {
                            const parsed = Number.parseInt(e.target.value, 10);
                            updateBates({
                              startNumber:
                                Number.isFinite(parsed) && parsed >= 0
                                  ? parsed
                                  : 0,
                            });
                          }}
                          className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A] transition-colors hover:border-[#94A3B8]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="input-bates-padding"
                          className="block text-[11px] font-medium text-[#475569]"
                        >
                          Zero-Padding
                        </label>
                        <select
                          id="input-bates-padding"
                          value={config.bates.padding}
                          onChange={(e) =>
                            updateBates({
                              padding: Number.parseInt(e.target.value, 10),
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-2 py-1.5 font-mono text-xs text-[#0F172A] transition-colors hover:border-[#94A3B8]"
                        >
                          {[3, 4, 5, 6, 7].map((digits) => (
                            <option key={digits} value={digits}>
                              {digits} digits
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Visual 2x2 Page-Corner Position Picker */}
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-[#475569]">
                          Stamp Position
                        </span>
                        <span className="text-[11px] font-medium text-[#1B365D]">
                          {
                            BATES_POSITIONS.find(
                              (p) => p.value === config.bates.position,
                            )?.label
                          }
                        </span>
                      </div>

                      <div
                        role="radiogroup"
                        aria-label="Bates stamp position on page"
                        className="relative mt-1.5 mx-auto h-28 w-full rounded-lg border border-[#CBD5E1] bg-[#FCFBF9] shadow-inner"
                      >
                        {/* Faint miniature document lines in center */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-10 top-1/2 -translate-y-1/2 space-y-1.5 opacity-45"
                        >
                          <div className="h-1 w-3/4 rounded-full bg-[#CBD5E1]" />
                          <div className="h-1 w-full rounded-full bg-[#CBD5E1]" />
                          <div className="h-1 w-5/6 rounded-full bg-[#CBD5E1]" />
                        </div>

                        {BATES_POSITIONS.map((pos) => {
                          const selected = config.bates.position === pos.value;
                          return (
                            <button
                              key={pos.value}
                              id={`bates-pos-${pos.value}`}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              aria-label={pos.label}
                              title={pos.label}
                              onClick={() => updateBates({ position: pos.value })}
                              className={`absolute ${pos.cornerClass} rounded px-2 py-1 font-mono text-[10px] font-semibold transition-all cursor-pointer ${
                                selected
                                  ? "border border-[#1B365D] bg-[#1B365D] text-white shadow-2xs"
                                  : "border border-[#CBD5E1] bg-white text-[#64748B] hover:border-[#1B365D]/50 hover:text-[#1B365D]"
                              }`}
                            >
                              {pos.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <SwitchRow
                      id="toggle-bates-frontmatter"
                      label="Stamp Cover & TOC pages"
                      description="Include front matter in sequential Bates numbering"
                      checked={config.bates.stampFrontMatter}
                      onChange={(checked) =>
                        updateBates({ stampFrontMatter: checked })
                      }
                    />

                    {/* Live Formatted Bates Preview */}
                    <div
                      id="bates-live-preview"
                      className="rounded-lg border border-[#E8DCC4] bg-[#FAF6EE] px-3 py-2"
                    >
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#8A6A2C]">
                        Live Stamp Preview
                      </span>
                      <div className="mt-1 flex items-center justify-between gap-2 font-mono text-xs font-semibold text-[#0F172A]">
                        <span>{sampleStartBates}</span>
                        {sampleEndBates !== sampleStartBates && (
                          <>
                            <span className="text-[#8A6A2C]" aria-hidden="true">
                              →
                            </span>
                            <span>{sampleEndBates}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Sidebar Summary & Action Footer */}
        {exhibitCount > 0 && (
          <div className="border-t border-[#E2E6EC] bg-[#FCFBF9] p-4 space-y-3">
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E2E6EC] bg-white p-2.5 text-xs">
              <div>
                <span className="block text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
                  Est. Pages
                </span>
                <span className="mt-0.5 block font-mono text-sm font-semibold text-[#0F172A]">
                  {estimate.totalPages} pp.
                </span>
              </div>
              <div>
                <span className="block text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
                  Bates Range
                </span>
                <span className="mt-0.5 block truncate font-mono text-[11px] font-semibold text-[#1B365D]">
                  {estimate.batesStart && estimate.batesEnd
                    ? estimate.batesStart === estimate.batesEnd
                      ? estimate.batesStart
                      : `${estimate.batesStart}–${estimate.batesEnd}`
                    : "Disabled"}
                </span>
              </div>
            </div>

            {isDirty && compileResult && !isCompiling && (
              <p className="flex items-center gap-1.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] font-medium text-[#92400E]">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
                <span>Settings changed — recompile to update PDF</span>
              </p>
            )}

            <div className="flex flex-col gap-2">
              <button
                id="sidebar-compile-btn"
                type="button"
                disabled={isCompiling}
                onClick={onCompile}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1B365D] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#142947] disabled:opacity-60 cursor-pointer"
              >
                {isCompiling ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Compiling Binder...</span>
                  </>
                ) : compileResult && !isDirty ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Recompile Binder</span>
                  </>
                ) : compileResult && isDirty ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Recompile Updated Binder</span>
                  </>
                ) : (
                  <>
                    <FileCheck className="h-4 w-4" />
                    <span>Compile Exhibit Binder</span>
                  </>
                )}
              </button>

              {compileResult && (
                <button
                  id="sidebar-download-btn"
                  type="button"
                  onClick={onDownload}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#1B365D] bg-white px-4 py-2 text-xs font-semibold text-[#1B365D] transition-colors hover:bg-[#EEF2F7] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>
                    Download PDF ({formatFileSize(compileResult.pdfBytes.byteLength)})
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
