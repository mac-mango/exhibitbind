"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Mail, Sparkles, X } from "lucide-react";

/**
 * Replace with your preferred contact email before sharing publicly.
 */
export const CONTACT_EMAIL = "parshant90347@gmail.com";

interface FeedbackModalProps {
  open: boolean;
  onClose: () => void;
}

export function FeedbackModal({ open, onClose }: FeedbackModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard permission unavailable
    }
  };

  return (
    <div
      id="feedback-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/45 p-4 backdrop-blur-[2px]"
    >
      <div
        id="feedback-modal-panel"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-xl border border-[#CBD5E1] bg-white shadow-[0_20px_50px_rgba(15,23,42,0.18)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E6EC] bg-[#FCFBF9] px-5 py-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#166534]">
              <Sparkles className="h-3 w-3" />
              v1 is free during beta
            </span>
            <h2
              id="feedback-modal-title"
              className="mt-2 font-serif text-xl font-semibold tracking-tight text-[#0F172A]"
            >
              Feedback &amp; Pro Firm Access
            </h2>
          </div>

          <button
            id="feedback-modal-close"
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-1.5 text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 px-5 py-4 text-xs leading-relaxed text-[#475569]">
          <p>
            <strong className="font-semibold text-[#0F172A]">
              ExhibitBind v1 is completely free during beta
            </strong>{" "}
            — with unlimited local exhibit bundling, Letter/A4 standardization,
            clickable TOCs, and Bates stamping right in your browser.
          </p>

          <div className="rounded-lg border border-[#E2E6EC] bg-[#FAF9F6] p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#334155]">
              Building for solo attorneys &amp; litigation teams
            </p>
            <p className="mt-1 text-xs text-[#475569]">
              Need custom jurisdiction cover templates, saved firm Bates presets,
              pleading-paper line numbering, or multi-volume binder splits?
              Reach out directly and tell us what your practice needs:
            </p>
          </div>

          {/* Contact Email Box */}
          <div className="flex items-center justify-between gap-2 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Mail className="h-4 w-4 shrink-0 text-[#1B365D]" />
              <span
                id="feedback-contact-email"
                className="truncate font-mono text-xs font-semibold text-[#0F172A]"
              >
                {CONTACT_EMAIL}
              </span>
            </div>

            <button
              id="feedback-copy-email-btn"
              type="button"
              onClick={handleCopyEmail}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E2E6EC] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#1B365D] transition-colors hover:border-[#1B365D]/40 hover:bg-[#EEF2F7] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-[#166534]" />
                  <span className="text-[#166534]">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#E2E6EC] bg-white px-3.5 py-2 text-xs font-medium text-[#475569] transition-colors hover:bg-[#F8FAFC] cursor-pointer"
            >
              Close
            </button>
            <a
              id="feedback-mailto-link"
              href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
                "ExhibitBind Feedback / Pro Firm Access",
              )}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B365D] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#142947]"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>Send Email</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
