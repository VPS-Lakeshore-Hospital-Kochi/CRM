import Link from "next/link";
import { CalendarClock, ListTodo, Mail, MapPin, MessageCircle, Phone, StickyNote, Users } from "lucide-react";
import { closeActivity } from "@/actions/activities";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/table";
import { fmtDateTime, fmtRelativeDay } from "@/lib/dates";
import { ACTIVITY_TYPE_LABEL } from "@/lib/labels";

const ICON = { VISIT: MapPin, CALL: Phone, MEETING: Users, EMAIL: Mail, WHATSAPP: MessageCircle, TASK: ListTodo, NOTE: StickyNote };

export type TimelineItem = {
  id: string;
  type: keyof typeof ICON;
  status: "PLANNED" | "DONE" | "CANCELLED";
  subject: string;
  notes: string | null;
  dueAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  owner: { name: string };
  /** Where the activity belongs, when the timeline is not already on that record's page. */
  context?: { label: string; href: string } | null;
};

/** What is planned (soonest first, overdue flagged), then what happened (latest first). */
export function ActivityTimeline({ items, now, empty = "Nothing logged yet.", readOnly = false }: { items: TimelineItem[]; now: Date; empty?: string; readOnly?: boolean }) {
  if (items.length === 0) return <EmptyState title={empty} hint="Calls, visits, notes and tasks appear here as they are logged." />;
  const planned = items.filter((i) => i.status === "PLANNED").sort((a, b) => (a.dueAt?.getTime() ?? 0) - (b.dueAt?.getTime() ?? 0));
  const past = items.filter((i) => i.status !== "PLANNED").sort((a, b) => (b.completedAt ?? b.createdAt).getTime() - (a.completedAt ?? a.createdAt).getTime());

  return (
    <ul className="divide-y divide-line">
      {[...planned, ...past].map((item) => {
        const Icon = item.status === "PLANNED" ? CalendarClock : ICON[item.type];
        const overdue = item.status === "PLANNED" && item.dueAt != null && item.dueAt < now;
        return (
          <li key={item.id} className="flex gap-3 px-4 py-3 sm:px-5">
            <span className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ${item.status === "PLANNED" ? "bg-warn-bg text-warn" : "bg-blue-tint text-blue-ink"}`}>
              <Icon size={15} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="text-sm font-semibold text-ink">{item.subject}</p>
                {item.status === "PLANNED" && <Badge tone={overdue ? "crit" : "warn"}>{overdue ? "Overdue" : "Planned"}</Badge>}
                {item.status === "CANCELLED" && <Badge tone="outline">Cancelled</Badge>}
              </div>
              <p className="text-xs text-ink-3">
                {ACTIVITY_TYPE_LABEL[item.type]} · {item.owner.name} ·{" "}
                {item.status === "PLANNED" ? `due ${fmtRelativeDay(item.dueAt, now)} (${fmtDateTime(item.dueAt)})` : fmtDateTime(item.completedAt ?? item.createdAt)}
                {item.context && (
                  <>
                    {" · "}
                    <Link href={item.context.href} className="text-blue-ink hover:underline">
                      {item.context.label}
                    </Link>
                  </>
                )}
              </p>
              {item.notes && <p className="mt-1 whitespace-pre-line text-[13px] text-ink-2">{item.notes}</p>}
              {item.status === "PLANNED" && !readOnly && (
                <div className="no-print mt-2 flex flex-wrap gap-2">
                  <ActionButton action={closeActivity.bind(null, item.id, "DONE")} variant="soft">
                    Mark done
                  </ActionButton>
                  <ActionButton action={closeActivity.bind(null, item.id, "CANCELLED")} variant="ghost" confirm="Cancel this?">
                    Cancel
                  </ActionButton>
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
