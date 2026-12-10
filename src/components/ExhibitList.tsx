"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import type {
  BinderEstimate,
  ExhibitItem,
  ExhibitLabelStyle,
} from "@/lib/types";
import { ExhibitRow } from "./ExhibitRow";

interface ExhibitListProps {
  exhibits: ExhibitItem[];
  labelStyle: ExhibitLabelStyle;
  estimate: BinderEstimate;
  onReorder: (nextExhibits: ExhibitItem[]) => void;
  onRename: (id: string, title: string) => void;
  onRemove: (id: string) => void;
  onChangeLabelStyle: (style: ExhibitLabelStyle) => void;
}

export function ExhibitList({
  exhibits,
  labelStyle,
  estimate,
  onReorder,
  onRename,
  onRemove,
  onChangeLabelStyle,
}: ExhibitListProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = exhibits.findIndex((item) => item.id === active.id);
    const newIndex = exhibits.findIndex((item) => item.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    onReorder(arrayMove(exhibits, oldIndex, newIndex));
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= exhibits.length) return;
    onReorder(arrayMove(exhibits, index, targetIndex));
  };

  const entryMap = new Map(
    estimate.entries.map((entry) => [entry.exhibitId, entry]),
  );

  const totalSourcePages = exhibits.reduce(
    (sum, item) => sum + item.pageCount,
    0,
  );

  return (
    <section
      aria-labelledby="exhibit-queue-heading"
      className="paper-card overflow-hidden rounded-xl"
    >
      {/* List Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E6EC] bg-[#FCFBF9] px-4 py-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2
            id="exhibit-queue-heading"
            className="font-serif text-lg font-semibold tracking-tight text-[#0F172A]"
          >
            Exhibit Queue
          </h2>
          <div className="flex items-center gap-1.5 font-mono text-xs text-[#475569]">
            <span className="rounded bg-[#EEF2F7] px-2 py-0.5 font-semibold text-[#1B365D]">
              {exhibits.length} {exhibits.length === 1 ? "Exhibit" : "Exhibits"}
            </span>
            <span className="text-[#CBD5E1]" aria-hidden="true">
              ·
            </span>
            <span>
              {totalSourcePages} source {totalSourcePages === 1 ? "page" : "pages"}
            </span>
          </div>
        </div>

        {/* Quick Label Style Switcher */}
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline text-[11px] font-medium text-[#64748B]">
            Labeling:
          </span>
          <div
            role="group"
            aria-label="Quick exhibit label style"
            className="inline-flex rounded-lg border border-[#E2E6EC] bg-white p-0.5 text-xs"
          >
            <button
              id="list-label-style-alpha"
              type="button"
              onClick={() => onChangeLabelStyle("ALPHA")}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                labelStyle === "ALPHA"
                  ? "bg-[#1B365D] text-white"
                  : "text-[#475569] hover:text-[#0F172A]"
              }`}
            >
              A, B, C
            </button>
            <button
              id="list-label-style-numeric"
              type="button"
              onClick={() => onChangeLabelStyle("NUMERIC")}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                labelStyle === "NUMERIC"
                  ? "bg-[#1B365D] text-white"
                  : "text-[#475569] hover:text-[#0F172A]"
              }`}
            >
              1, 2, 3
            </button>
          </div>
        </div>
      </div>

      {/* Subtle Instructional Sub-bar */}
      <div className="flex items-center justify-between border-b border-[#F1F5F9] bg-white px-4 py-1.5 text-[11px] text-[#64748B]">
        <span>Drag handles or use arrows to reorder · Click any title to edit inline</span>
        <span className="hidden sm:inline font-mono">Projected Binder Range</span>
      </div>

      {/* Sortable Rows */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={exhibits.map((item) => item.id)}
          strategy={verticalListSortingStrategy}
        >
          <ul
            id="exhibit-sortable-list"
            className="divide-y divide-[#E2E6EC]"
          >
            {exhibits.map((exhibit, index) => (
              <ExhibitRow
                key={exhibit.id}
                exhibit={exhibit}
                index={index}
                totalCount={exhibits.length}
                labelStyle={labelStyle}
                tocEntry={entryMap.get(exhibit.id)}
                onRename={onRename}
                onRemove={onRemove}
                onMove={handleMove}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </section>
  );
}
