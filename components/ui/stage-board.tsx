"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { cn } from "@/components/ui/cn";
import type { ActionState } from "@/lib/action-state";

export type BoardCard = { id: string; href: string; title: string; sub: string | null; foot: string; side: string; alert?: boolean };
export type BoardColumn = { stage: string; label: string; total: number; meta?: string; cards: BoardCard[] };

/**
 * A pipeline as columns. Drag a card to another column to move the record; on a phone, where
 * dragging is awkward, open the card and use the path on its page.
 */
export function StageBoard({ columns, canEdit, onMove }: { columns: BoardColumn[]; canEdit: boolean; onMove: (id: string, stage: string) => Promise<ActionState> }) {
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const drop = (stage: string, id: string, from: string) => {
    setOver(null);
    if (!id || from === stage) return;
    startTransition(async () => {
      const result = await onMove(id, stage);
      setError(result?.ok ? null : (result?.error ?? "Could not move that card."));
    });
  };

  return (
    <div>
      {error && (
        <p className="mb-2 px-4 text-xs font-semibold text-crit sm:px-5" role="alert">
          {error}
        </p>
      )}
      <div className={cn("scroll-x flex gap-3 px-4 pb-4 sm:px-5", pending && "opacity-60")}>
        {columns.map((column) => (
          <section
            key={column.stage}
            aria-label={column.label}
            onDragOver={
              canEdit
                ? (event) => {
                    event.preventDefault();
                    setOver(column.stage);
                  }
                : undefined
            }
            onDragLeave={() => setOver((current) => (current === column.stage ? null : current))}
            onDrop={canEdit ? (event) => drop(column.stage, event.dataTransfer.getData("id"), event.dataTransfer.getData("from")) : undefined}
            className={cn("flex w-[264px] shrink-0 flex-col rounded-xl border bg-shell/60", over === column.stage ? "border-blue" : "border-line")}
          >
            <header className="px-3 py-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[13px] font-semibold text-ink">{column.label}</h3>
                <span className="num rounded-full bg-card px-2 text-xs leading-5 text-ink-2">{column.total}</span>
              </div>
              {column.meta && <p className="num text-xs text-ink-3">{column.meta}</p>}
            </header>
            <ul className="flex-1 space-y-2 px-2 pb-2">
              {column.cards.map((card) => (
                <li
                  key={card.id}
                  draggable={canEdit}
                  onDragStart={(event) => {
                    event.dataTransfer.setData("id", card.id);
                    event.dataTransfer.setData("from", column.stage);
                  }}
                  className={cn("rounded-lg border border-line bg-card p-2.5 shadow-card", canEdit && "cursor-grab active:cursor-grabbing")}
                >
                  <Link href={card.href} className="block text-[13.5px] font-semibold leading-snug text-navy hover:underline">
                    {card.title}
                  </Link>
                  <p className="truncate text-xs text-ink-2">{card.sub ?? "—"}</p>
                  <p className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px] text-ink-3">
                    <span className="truncate">{card.foot}</span>
                    <span className={cn("num shrink-0", card.alert && "font-semibold text-crit")}>{card.side}</span>
                  </p>
                </li>
              ))}
              {column.cards.length === 0 && <li className="px-1 py-4 text-center text-xs text-ink-3">Nothing here</li>}
              {column.total > column.cards.length && (
                <li className="px-1 pb-1 text-center text-[11.5px] text-ink-3">+ {column.total - column.cards.length} more in the list view</li>
              )}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
