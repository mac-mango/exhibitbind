"use client";

import { useEffect, useRef, useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  GripVertical,
  Image as ImageIcon,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import type {
  CompiledTocEntry,
  ExhibitItem,
  ExhibitLabelStyle,
} from "@/lib/types";
import { formatExhibitLabel, formatFileSize } from "@/lib/pdf";

interface ExhibitRowProps {
  exhibit: ExhibitItem;
  index: number;
  totalCount: number;
  labelStyle: ExhibitLabelStyle;
  tocEntry?: CompiledTocEntry;
  onRename: (id: string, title: string) => void;
  onRemove: (id: string) => void;
  onMove: (index: number, direction: -1 | 1) => void;
}

export function ExhibitRow({
  exhibit,
  index,
  totalCount,
  labelStyle,
  tocEntry,
  onRename,
  onRemove,
  onMove,
}: ExhibitRowProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(exhibit.title);
  const inputRef = useRef<HTMLInputElement>(null);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: exhibit.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const startEditing = () => {
    setDraftTitle(exhibit.title);
    setIsEditing(true);
  };

  const commitTitle = () => {
    const cleaned = draftTitle.trim();
    if (cleaned && cleaned !== exhibit.title) {
      onRename(exhibit.id, cleaned);
    }
    setIsEditing(false);
  };

  const cancelEditing = () => {
    setDraftTitle(exhibit.title);
    setIsEditing(false);
  };

  const exhibitLabel = formatExhibitLabel(index, labelStyle);

  const pageRangeText = tocEntry
    ? tocEntry.startPage === tocEntry.endPage
      ? `p. ${tocEntry.startPage}`
      : `pp. ${tocEntry.startPage}–${tocEntry.endPage}`
    : `${exhibit.pageCount} ${exhibit.pageCount === 1 ? "p." : "pp."}`;

  const batesRangeText =
    tocEntry?.batesStart && tocEntry?.batesEnd
      ? tocEntry.batesStart === tocEntry.batesEnd
        ? tocEntry.batesStart
        : `${tocEntry.batesStart} – ${tocEntry.batesEnd}`
      : null;

  return (
    <li
      ref={setNodeRef}
      style={style}
      data-exhibit-id={exhibit.id}
      className={`group relative flex flex-col sm:flex-row sm:items-center gap-3 px-3.5 py-3 transition-colors ${
        isDragging
          ? "z-20 rounded-xl border border-[#1B365D]/40 bg-white shadow-[0_12px_28px_rgba(15,23,42,0.14)]"
          : "bg-white hover:bg-[#FCFBF9]"
      }`}
    >
      {/* Left Cluster: Drag Handle + Up/Down + Exhibit Tab + Thumbnail */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {/* Drag Handle & Precision Reorder Controls */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            id={`drag-handle-${exhibit.id}`}
            type="button"
            aria-label={`Drag ${exhibitLabel} to reorder`}
            className="flex h-8 w-6 items-center justify-center rounded text-[#94A3B8] hover:bg-[#F1F5F9] hover:text-[#475569] cursor-grab active:cursor-grabbing touch-none"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-4 w-4" />
          </button>

          <div className="flex flex-col">
            <button
              id={`move-up-${exhibit.id}`}
              type="button"
              disabled={index === 0}
              onClick={() => onMove(index, -1)}
              aria-label={`Move ${exhibitLabel} up`}
              className="flex h-4 w-5 items-center justify-center rounded text-[#94A3B8] hover:bg-[#F1F5F9] hover:text-[#1B365D] disabled:opacity-25 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
            <button
              id={`move-down-${exhibit.id}`}
              type="button"
              disabled={index === totalCount - 1}
              onClick={() => onMove(index, 1)}
              aria-label={`Move ${exhibitLabel} down`}
              className="flex h-4 w-5 items-center justify-center rounded text-[#94A3B8] hover:bg-[#F1F5F9] hover:text-[#1B365D] disabled:opacity-25 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Thumbnail or Document Sheet Badge */}
        <div className="shrink-0">
          {exhibit.thumbnailUrl ? (
            <div className="relative h-12 w-10 overflow-hidden rounded border border-[#CBD5E1] bg-[#F8F7F4] shadow-2xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={exhibit.thumbnailUrl}
                alt={exhibit.title}
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-0 inset-x-0 bg-[#0F172A]/75 py-px text-center font-mono text-[8px] font-semibold uppercase text-white">
                {exhibit.kind}
              </span>
            </div>
          ) : (
            <div className="relative flex h-12 w-10 flex-col items-center justify-between rounded border border-[#CBD5E1] bg-[#FAFBFD] py-1.5 shadow-2xs">
              <FileText className="h-4 w-4 text-[#1B365D]" />
              <span className="font-mono text-[9px] font-semibold leading-none text-[#475569]">
                {exhibit.pageCount}p
              </span>
            </div>
          )}
        </div>

        {/* Exhibit Badge + Editable Title + File Metadata */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex shrink-0 items-center rounded border border-[#E8DCC4] bg-[#FAF6EE] px-2 py-0.5 font-serif text-xs font-semibold tracking-tight text-[#8A6A2C]">
              {exhibitLabel}
            </span>

            {isEditing ? (
              <div className="flex flex-1 items-center gap-1 min-w-[180px]">
                <input
                  ref={inputRef}
                  id={`edit-title-input-${exhibit.id}`}
                  type="text"
                  value={draftTitle}
                  onChange={(event) => setDraftTitle(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      commitTitle();
                    } else if (event.key === "Escape") {
                      event.preventDefault();
                      cancelEditing();
                    }
                  }}
                  onBlur={commitTitle}
                  aria-label={`Edit title for ${exhibitLabel}`}
                  className="w-full rounded-md border border-[#1B365D] bg-white px-2 py-0.5 text-sm font-medium text-[#0F172A] shadow-2xs"
                />
                <button
                  id={`save-title-btn-${exhibit.id}`}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={commitTitle}
                  aria-label="Save exhibit title"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#1B365D] text-white hover:bg-[#142947] cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  id={`cancel-title-btn-${exhibit.id}`}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={cancelEditing}
                  aria-label="Cancel title edit"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                id={`edit-title-trigger-${exhibit.id}`}
                type="button"
                onClick={startEditing}
                title="Click to rename exhibit"
                className="group/title inline-flex max-w-full items-center gap-1.5 rounded px-1 -mx-1 py-0.5 text-left transition-colors hover:bg-[#F1F5F9] cursor-pointer"
              >
                <span className="truncate text-sm font-semibold text-[#0F172A]">
                  {exhibit.title}
                </span>
                <Pencil className="h-3 w-3 shrink-0 text-[#94A3B8] opacity-60 transition-opacity group-hover/title:opacity-100 group-hover/title:text-[#1B365D]" />
              </button>
            )}
          </div>

          {/* Subtitle: Filename, Kind Badge, Size, Page Count */}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#64748B]">
            <span className="inline-flex items-center gap-1 truncate max-w-[210px] sm:max-w-[260px]">
              {exhibit.kind === "pdf" ? (
                <FileText className="h-3 w-3 shrink-0 text-[#94A3B8]" />
              ) : (
                <ImageIcon className="h-3 w-3 shrink-0 text-[#94A3B8]" />
              )}
              <span className="truncate">{exhibit.fileName}</span>
            </span>
            <span className="text-[#CBD5E1]" aria-hidden="true">
              ·
            </span>
            <span className="rounded bg-[#F1F5F9] px-1.5 py-px font-mono text-[10px] font-semibold uppercase text-[#475569]">
              {exhibit.kind}
            </span>
            <span className="font-mono text-[11px]">
              {formatFileSize(exhibit.fileSize)}
            </span>
            <span className="text-[#CBD5E1]" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-[11px]">
              {exhibit.pageCount} {exhibit.pageCount === 1 ? "page" : "pages"}
            </span>
          </div>
        </div>
      </div>

      {/* Right Cluster: Live Page & Bates Range + Remove */}
      <div className="flex items-center justify-between sm:justify-end gap-3 pl-10 sm:pl-0 shrink-0">
        <div className="flex flex-col sm:items-end gap-1">
          <span className="font-mono text-[11px] font-medium text-[#475569]">
            {pageRangeText}
          </span>
          {batesRangeText ? (
            <span className="inline-flex items-center rounded border border-[#E2E6EC] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] font-medium text-[#1B365D]">
              {batesRangeText}
            </span>
          ) : (
            <span className="font-mono text-[10px] text-[#94A3B8]">
              No Bates stamp
            </span>
          )}
        </div>

        <button
          id={`remove-exhibit-${exhibit.id}`}
          type="button"
          onClick={() => onRemove(exhibit.id)}
          aria-label={`Remove ${exhibitLabel}: ${exhibit.title}`}
          title="Remove exhibit"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#94A3B8] transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </li>
  );
}
