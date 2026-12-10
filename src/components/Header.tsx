"use client";

import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Loader2,
  Lock,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";

interface HeaderProps {
  exhibitCount: number;
  isLoadingSample: boolean;
  onLoadSample: () => void;
  onClearAll: () => void;
  onOpenFeedback: () => void;
}

export function Header({
  exhibitCount,
  isLoadingSample,
  onLoadSample,
  onClearAll,
  onOpenFeedback,
}: HeaderProps) {
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!privacyOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPrivacyOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setPrivacyOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [privacyOpen]);

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E2E6EC]">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Brand Identity */}
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1B365D] text-white shadow-xs"
            aria-hidden="true"
          >
            {/* Refined Legal Binder & Scales Emblem */}
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-5 w-5"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H18a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 18 21H6.5A1.5 1.5 0 0 1 5 19.5v-15Z" />
              <path d="M8.5 3v18" stroke="#D4B475" strokeWidth="1.5" />
              <path d="M11.5 8.5h5" />
              <path d="M11.5 12h5" />
              <path d="M11.5 15.5h3.25" />
            </svg>
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-baseline gap-2.5">
              <span className="font-serif text-[21px] font-semibold leading-none tracking-tight text-[#0F172A]">
                ExhibitBind
              </span>
              <span className="hidden md:inline-block h-3.5 w-px bg-[#CBD5E1]" aria-hidden="true" />
              <span className="hidden md:inline text-xs font-medium tracking-wide text-[#475569] truncate">
                Legal Exhibit Binder &amp; Bates Stamper
              </span>
            </div>
          </div>
        </div>

        {/* Center / Right Controls */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Privacy Verification Badge + Popover */}
          <div className="relative">
            <button
              ref={triggerRef}
              id="privacy-badge-btn"
              type="button"
              onClick={() => setPrivacyOpen((prev) => !prev)}
              aria-expanded={privacyOpen}
              aria-haspopup="dialog"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#166534] transition-colors hover:bg-[#DCFCE7] cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#166534]" />
              <span className="hidden sm:inline">100% Local — Zero Cloud Uploads</span>
              <span className="sm:hidden">100% Local</span>
            </button>

            {privacyOpen && (
              <div
                ref={popoverRef}
                id="privacy-details-popover"
                role="dialog"
                aria-label="Local Processing Verification"
                className="absolute right-0 mt-2.5 w-80 sm:w-96 rounded-xl border border-[#E2E6EC] bg-white p-4 shadow-[0_12px_32px_rgba(15,23,42,0.12)] z-50"
              >
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#E2E6EC]">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#ECFDF5] text-[#166534]">
                      <Lock className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A]">
                        Verified Client-Side Architecture
                      </p>
                      <p className="text-[11px] font-mono text-[#166534]">
                        ZERO NETWORK TRANSMISSION
                      </p>
                    </div>
                  </div>
                  <button
                    id="privacy-popover-close-btn"
                    type="button"
                    onClick={() => setPrivacyOpen(false)}
                    aria-label="Close privacy details"
                    className="rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-[#475569]">
                  All PDF merging, page scaling, clickable Table of Contents generation,
                  and Bates stamping executes exclusively inside your browser using
                  JavaScript/WebAssembly (<code className="font-mono text-[#0F172A]">pdf-lib</code>{" "}
                  and <code className="font-mono text-[#0F172A]">pdf.js</code>). Zero bytes
                  are transmitted to any server. You can even disconnect from Wi-Fi after
                  loading this page.
                </p>

                <ul className="mt-3 space-y-1.5 border-t border-[#F1F5F9] pt-3 text-xs text-[#334155]">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#166534]" />
                    <span>Confidential exhibits stay strictly in browser memory</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#166534]" />
                    <span>PDF preview worker served locally — no third-party CDNs</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#166534]" />
                    <span>Safe for attorney-client privileged &amp; sealed filings</span>
                  </li>
                </ul>
              </div>
            )}
          </div>

          {/* Subtle Feedback / Pro Access CTA */}
          <button
            id="header-feedback-cta"
            type="button"
            onClick={onOpenFeedback}
            className="hidden xl:inline-flex items-center rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#1B365D] cursor-pointer"
          >
            Feedback / Pro Access
          </button>

          {/* Load Sample Case Button */}
          <button
            id="header-load-sample-btn"
            type="button"
            disabled={isLoadingSample}
            onClick={onLoadSample}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B365D] shadow-2xs transition-colors hover:border-[#1B365D] hover:bg-[#F8FAFC] disabled:opacity-60 cursor-pointer"
          >
            {isLoadingSample ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <BookOpen className="h-3.5 w-3.5" />
            )}
            <span>{isLoadingSample ? "Loading..." : "Load Sample Case"}</span>
          </button>

          {/* Clear All Button (visible when exhibits are loaded) */}
          {exhibitCount > 0 && (
            <button
              id="header-clear-all-btn"
              type="button"
              onClick={onClearAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-medium text-[#64748B] transition-colors hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#B91C1C] cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear All</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
