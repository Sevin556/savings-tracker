import Link from "next/link";
import { getCalendarEvents, type CalendarEvent } from "@/lib/repo";
import { requireUser } from "@/lib/session";
import { CalendarEventForm } from "@/components/CalendarEventForm";
import { DeleteButton } from "@/components/DeleteButton";

export const dynamic = "force-dynamic";

const CATEGORY_STYLE: Record<string, string> = {
  earnings: "bg-blue-500/10 text-blue-600",
  fed: "bg-purple-500/10 text-purple-600",
  economic: "bg-amber-500/10 text-amber-600",
  dividend: "bg-green-500/10 text-green-600",
  other: "bg-border/60 text-muted",
};

function CategoryBadge({ category }: { category: string | null }) {
  if (!category) return null;
  const cls = CATEGORY_STYLE[category] ?? CATEGORY_STYLE.other;
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{category}</span>
  );
}

function EventRow({ event }: { event: CalendarEvent }) {
  return (
    <tr className="border-b border-border/60 last:border-0">
      <td className="whitespace-nowrap px-3 py-2 text-sm tabular">{event.eventDate}</td>
      <td className="px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{event.title}</span>
          <CategoryBadge category={event.category} />
          {event.symbol && (
            <Link
              href={`/positions/${encodeURIComponent(event.symbol)}`}
              className="font-mono text-xs text-muted hover:underline"
            >
              {event.symbol}
            </Link>
          )}
        </div>
        {event.notes && <p className="mt-1 text-xs text-muted">{event.notes}</p>}
        {event.source && (
          <a
            href={event.source}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-block text-xs text-blue-600 hover:underline"
          >
            source
          </a>
        )}
      </td>
      <td className="px-3 py-2 text-right">
        <DeleteButton url={`/api/calendar/${event.id}`} confirmText="Delete this event?" />
      </td>
    </tr>
  );
}

function EventTable({ events }: { events: CalendarEvent[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            <th className="px-3 py-2 font-medium">Date</th>
            <th className="px-3 py-2 font-medium">Event</th>
            <th className="px-3 py-2"></th>
          </tr>
        </thead>
        <tbody>
          {events.map((e) => (
            <EventRow key={e.id} event={e} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function CalendarPage() {
  const userId = await requireUser();
  const events = await getCalendarEvents(userId);
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = events.filter((e) => e.eventDate >= today);
  const past = events.filter((e) => e.eventDate < today).reverse();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Calendar</h1>
        <p className="mt-1 text-sm text-muted">
          News and catalysts — earnings dates, macro events, or anything else worth tracking
          against your positions.
        </p>
      </div>

      <CalendarEventForm />

      <section>
        <h2 className="mb-2 text-lg font-semibold">Upcoming</h2>
        {upcoming.length === 0 ? (
          <p className="text-sm text-muted">Nothing scheduled yet.</p>
        ) : (
          <EventTable events={upcoming} />
        )}
      </section>

      {past.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-semibold">Past</h2>
          <EventTable events={past} />
        </section>
      )}
    </div>
  );
}
