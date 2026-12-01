"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Inbox,
  Mail,
  MailCheck,
  RefreshCw,
  Search,
  Send,
  X,
} from "lucide-react";
import { apiGet, apiPost, apiPut } from "../../lib/api";
import { formatDate, getErrorMessage, titleCase } from "../../lib/utils";
import type { EmailTripSummary, ExtractedTravelDetails } from "../../types";
import styles from "./GmailContext.module.css";

type EmailCategory =
  | "flight"
  | "hotel"
  | "train"
  | "bus"
  | "event"
  | "airport_transfer"
  | "other";
type Folder = "inbox" | "sent";

interface DemoEmail {
  id: number;
  sender?: string;
  recipient?: string | null;
  subject?: string;
  body?: string;
  category?: EmailCategory;
  type?: string;
  destination?: string;
  received_at?: string | null;
  sent_at?: string | null;
  is_read?: boolean;
  extraction_status?: string;
  extraction_error?: string | null;
  extracted_details?: EmailExtractedTravelDetails;
  booking_status?: string;
  status?: string;
  attachments?: unknown[];
  source_email_id?: number | null;
  trip_id?: string | null;
  conflict_id?: string | null;
}

interface InboxResponse {
  status?: string;
  count?: number;
  emails?: DemoEmail[];
}

interface CalendarEvent {
  id?: string | number;
  title?: string;
  start_time?: string;
  end_time?: string;
}

interface EmailExtractedTravelDetails extends ExtractedTravelDetails {
  trip_id?: string;
  uncertain_fields?: Record<string, { value?: unknown; reason?: string }>;
}

interface CalendarResponse {
  events?: CalendarEvent[];
}

interface CalendarStatusResponse {
  status?: string;
}

interface ExtractionResponse {
  status?: string;
  message?: string;
  extraction_status?: string;
  extracted_details?: ExtractedTravelDetails;
}

interface DraftResponse {
  status?: string;
  message?: string;
  draft?: {
    recipient?: string;
    subject?: string;
    body?: string;
    status?: string;
  };
}

interface SendResponse {
  status?: string;
  message?: string;
  email?: DemoEmail;
}

interface Conflict {
  event: CalendarEvent;
  overlapMinutes: number;
  originalOverlapMinutes: number;
  delayAddedOverlapMinutes: number;
  flightStart: Date;
  flightEnd: Date;
  originalStart: Date | null;
  originalEnd: Date | null;
  delayDerived: boolean;
  meeting: boolean;
}

const categories: EmailCategory[] = [
  "flight",
  "hotel",
  "train",
  "bus",
  "event",
  "airport_transfer",
  "other",
];

function printable(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number") return String(value);
  return null;
}

function formatTimestamp(value?: string | null): string {
  if (!value) return "Not provided";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function scheduledDate(dateValue: unknown, timeValue: unknown): Date | null {
  if (typeof timeValue !== "string" || !timeValue.trim()) return null;
  const time = timeValue.trim();
  const direct = new Date(time);
  if (!Number.isNaN(direct.getTime()) && time.includes("T")) return direct;
  if (typeof dateValue !== "string" || !dateValue.trim()) return null;

  const match = time.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] || 0);
  const meridiem = match[3]?.toUpperCase();
  if (minute > 59 || hour > 24 || (meridiem && hour > 12)) return null;
  if (meridiem === "PM" && hour < 12) hour += 12;
  if (meridiem === "AM" && hour === 12) hour = 0;
  const normalizedDate = dateValue.slice(0, 10);
  const result = new Date(`${normalizedDate}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`);
  return Number.isNaN(result.getTime()) ? null : result;
}

function localDateTimeInput(value: Date | null): string {
  if (!value) return "";
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function eventDateTime(value?: string): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatSchedule(value: Date | null | undefined, fallback?: string): string {
  return value
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(value)
    : fallback || "Time not returned";
}

function asCategory(email: DemoEmail): EmailCategory {
  const value = email.category || email.type;
  return categories.includes(value as EmailCategory) ? value as EmailCategory : "other";
}

function isMeetingEvent(event: CalendarEvent): boolean {
  return /\b(meeting|1:1|one[- ]on[- ]one|sync|stand[- ]?up|appointment|conference call)\b/i
    .test(event.title || "");
}

function overlapMinutes(
  firstStart: Date | null,
  firstEnd: Date | null,
  secondStart: Date | null,
  secondEnd: Date | null,
): number {
  if (!firstStart || !firstEnd || !secondStart || !secondEnd) return 0;
  const overlapStart = Math.max(firstStart.getTime(), secondStart.getTime());
  const overlapEnd = Math.min(firstEnd.getTime(), secondEnd.getTime());
  return overlapEnd > overlapStart ? Math.round((overlapEnd - overlapStart) / 60000) : 0;
}

function makeIdempotencyKey(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function GmailContext({
  onTripSummary,
}: {
  onTripSummary: (summary: EmailTripSummary | null) => void;
}) {
  const [folder, setFolder] = useState<Folder>("inbox");
  const [emails, setEmails] = useState<DemoEmail[]>([]);
  const [selectedEmail, setSelectedEmail] = useState<DemoEmail | null>(null);
  const [tripSummary, setTripSummary] = useState<EmailTripSummary | null>(null);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [calendarStatus, setCalendarStatus] = useState<string | null>(null);
  const [calendarAvailable, setCalendarAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [workingEmailId, setWorkingEmailId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<EmailCategory | "all">("all");
  const [showReceiveForm, setShowReceiveForm] = useState(false);
  const [sender, setSender] = useState("");
  const [recipient, setRecipient] = useState("");
  const [tripId, setTripId] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<EmailCategory>("flight");
  const [activeConflict, setActiveConflict] = useState<Conflict | null>(null);
  const [draftRecipient, setDraftRecipient] = useState("");
  const [draftSubject, setDraftSubject] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [draftCommitKey, setDraftCommitKey] = useState("");
  const [draftReady, setDraftReady] = useState(false);
  const [confirmCommit, setConfirmCommit] = useState(false);

  const loadFolder = useCallback(async (requestedFolder: Folder = folder) => {
    setLoading(true);
    setError("");
    const [emailResult, summaryResult, calendarResult, calendarStatusResult] =
      await Promise.allSettled([
        apiGet<InboxResponse>(`/email/inbox?folder=${requestedFolder}`),
        apiGet<EmailTripSummary>("/email/trip-summary"),
        apiGet<CalendarResponse>("/calendar/events"),
        apiGet<CalendarStatusResponse>("/calendar/status"),
      ]);

    if (emailResult.status === "fulfilled") {
      const receivedEmails = Array.isArray(emailResult.value.emails) ? emailResult.value.emails : [];
      setEmails(receivedEmails);
      setSelectedEmail((current) =>
        current ? receivedEmails.find((email) => email.id === current.id) ?? null : null,
      );
    } else {
      setEmails([]);
      setSelectedEmail(null);
      setError(getErrorMessage(emailResult.reason, "Demo Inbox data is unavailable."));
    }

    if (summaryResult.status === "fulfilled") {
      setTripSummary(summaryResult.value);
      onTripSummary(summaryResult.value);
    } else {
      setTripSummary(null);
      onTripSummary(null);
      setError((current) =>
        current
          ? `${current} Trip summary is also unavailable.`
          : getErrorMessage(summaryResult.reason, "Extracted trip details are unavailable."),
      );
    }

    if (calendarResult.status === "fulfilled") {
      const events = Array.isArray(calendarResult.value.events) ? calendarResult.value.events : [];
      setCalendarEvents(events);
      const connected = calendarStatusResult.status === "fulfilled"
        && calendarStatusResult.value.status === "connected";
      setCalendarAvailable(connected);
    } else {
      setCalendarEvents([]);
      setCalendarAvailable(false);
    }
    setCalendarStatus(
      calendarStatusResult.status === "fulfilled"
        ? calendarStatusResult.value.status || "unknown"
        : "unavailable",
    );
    setLoading(false);
  }, [folder, onTripSummary]);

  useEffect(() => {
    void loadFolder(folder);
  }, [folder, loadFolder]);

  const flight = tripSummary?.status === "success"
    ? tripSummary.trip_summary?.flight ?? null
    : null;
  const flightSchedule = useMemo(() => {
    if (!flight) return null;
    const departureDate = flight.departure_date;
    const originalStart = scheduledDate(departureDate, flight.departure_time);
    const originalEnd = scheduledDate(flight.arrival_date || departureDate, flight.arrival_time);
    const delay = typeof flight.delay_minutes === "number" && flight.delay_minutes > 0
      ? flight.delay_minutes * 60000
      : 0;
    const providedUpdatedStart = scheduledDate(
      flight.updated_departure_date || departureDate,
      flight.updated_departure_time,
    );
    const providedUpdatedEnd = scheduledDate(
      flight.updated_arrival_date || flight.arrival_date || departureDate,
      flight.updated_arrival_time,
    );
    const updatedStart = providedUpdatedStart
      || (delay && originalStart ? new Date(originalStart.getTime() + delay) : originalStart);
    const updatedEnd = providedUpdatedEnd
      || (delay && originalEnd ? new Date(originalEnd.getTime() + delay) : originalEnd);
    return {
      originalStart,
      originalEnd,
      updatedStart,
      updatedEnd,
      delayDerived: Boolean(delay && (!providedUpdatedStart || !providedUpdatedEnd)),
    };
  }, [flight]);

  const conflicts = useMemo(() => {
    if (!calendarAvailable || !flightSchedule?.updatedStart || !flightSchedule.updatedEnd) return [];
    const seen = new Set<string>();
    return calendarEvents.flatMap((event) => {
      const start = eventDateTime(event.start_time);
      const end = eventDateTime(event.end_time);
      if (!start || !end || end <= start) return [];
      const eventKey = event.id != null
        ? String(event.id)
        : `${event.title || ""}|${event.start_time || ""}|${event.end_time || ""}`;
      if (seen.has(eventKey)) return [];
      seen.add(eventKey);
      const currentOverlap = overlapMinutes(
        start,
        end,
        flightSchedule.updatedStart!,
        flightSchedule.updatedEnd!,
      );
      if (!currentOverlap) return [];
      const originalOverlap = overlapMinutes(
        start,
        end,
        flightSchedule.originalStart,
        flightSchedule.originalEnd,
      );
      return [{
        event,
        overlapMinutes: currentOverlap,
        originalOverlapMinutes: originalOverlap,
        delayAddedOverlapMinutes: Math.max(0, currentOverlap - originalOverlap),
        flightStart: flightSchedule.updatedStart!,
        flightEnd: flightSchedule.updatedEnd!,
        originalStart: flightSchedule.originalStart,
        originalEnd: flightSchedule.originalEnd,
        delayDerived: flightSchedule.delayDerived,
        meeting: isMeetingEvent(event),
      }];
    });
  }, [calendarAvailable, calendarEvents, flightSchedule]);

  const visibleEmails = useMemo(() => {
    const query = search.trim().toLowerCase();
    return emails.filter((email) => {
      const matchesCategory = folder === "sent" || categoryFilter === "all" || asCategory(email) === categoryFilter;
      const haystack = [
        email.sender,
        email.recipient,
        email.subject,
        email.body,
        email.category,
      ].filter(Boolean).join(" ").toLowerCase();
      return matchesCategory && (!query || haystack.includes(query));
    });
  }, [categoryFilter, emails, folder, search]);

  async function receiveEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await apiPost<{ status?: string; message?: string; email?: DemoEmail }>("/email/inbox", {
        sender,
        recipient: recipient || null,
        trip_id: tripId.trim() || null,
        subject,
        body,
        category,
        idempotency_key: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      });
      if (response.status === "duplicate") {
        setNotice(response.message || "This email already exists in the Demo Inbox.");
        return;
      }
      if (response.status !== "success" || !response.email) {
        throw new Error("The API did not confirm receipt of this demo email.");
      }
      setSender("");
      setRecipient("");
      setTripId("");
      setSubject("");
      setBody("");
      setShowReceiveForm(false);
      setFolder("inbox");
      setNotice("Email received and stored in the Demo Inbox.");
      await loadFolder("inbox");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "The email could not be received."));
    } finally {
      setWorking(false);
    }
  }

  async function setReadStatus(email: DemoEmail, isRead: boolean) {
    setWorkingEmailId(email.id);
    setError("");
    try {
      const response = await apiPut<{ status?: string; email?: DemoEmail }>(
        `/email/inbox/${email.id}/read-status`,
        { is_read: isRead },
      );
      if (response.status !== "success" || !response.email) {
        throw new Error("The API did not confirm the read status update.");
      }
      setEmails((current) => current.map((item) => item.id === email.id ? response.email! : item));
      setSelectedEmail((current) => current?.id === email.id ? response.email! : current);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "Email read status could not be updated."));
    } finally {
      setWorkingEmailId(null);
    }
  }

  async function openEmail(email: DemoEmail) {
    setSelectedEmail(email);
    setNotice("");
    if (folder === "inbox" && !email.is_read) await setReadStatus(email, true);
  }

  async function extractEmail(email: DemoEmail) {
    setWorkingEmailId(email.id);
    setError("");
    setNotice("");
    try {
      const response = await apiPost<ExtractionResponse>(`/email/extract/${email.id}`, undefined);
      if (response.status === "failed") {
        setError(response.message || "No travel details could be extracted.");
      } else if (response.status !== "success") {
        throw new Error("The API did not confirm email extraction.");
      } else {
        setNotice(response.message || "Travel details extracted.");
      }
      await loadFolder(folder);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "Email extraction failed."));
    } finally {
      setWorkingEmailId(null);
    }
  }

  async function generateRescheduleDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeConflict || !activeConflict.meeting) return;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await apiPost<DraftResponse>("/email/reschedule-draft", {
        recipient: draftRecipient,
        event_name: activeConflict.event.title || "the scheduled meeting",
        original_start: formatSchedule(eventDateTime(activeConflict.event.start_time), activeConflict.event.start_time),
        original_end: formatSchedule(eventDateTime(activeConflict.event.end_time), activeConflict.event.end_time),
        reason: (() => {
          const route = [flight?.origin, flight?.destination]
            .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
            .join(" to ");
          const flightLabel = typeof flight?.flight_number === "string"
            ? `flight ${flight.flight_number}`
            : "the booked flight";
          const routeText = route ? ` from ${route}` : "";
          const updatedSchedule = `${formatSchedule(flightSchedule?.updatedStart)}–${formatSchedule(flightSchedule?.updatedEnd)}`;
          if (typeof flight?.delay_minutes === "number" && flight.delay_minutes > 0) {
            return `a reported ${flight.delay_minutes}-minute delay to ${flightLabel}${routeText}; the updated schedule is ${updatedSchedule}${flightSchedule?.delayDerived ? " (calculated from the reported delay)" : ""}`;
          }
          return `the booked schedule for ${flightLabel}${routeText} (${updatedSchedule})`;
        })(),
      });
      if (response.status !== "draft" || !response.draft) {
        throw new Error("The email API did not return a rescheduling draft.");
      }
      setDraftRecipient(response.draft.recipient || draftRecipient);
      setDraftSubject(response.draft.subject || "");
      setDraftBody(response.draft.body || "");
      setDraftReady(true);
      setNotice("Editable draft generated. No alternative time is suggested because calendar events do not confirm availability.");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "The rescheduling draft could not be generated."));
    } finally {
      setWorking(false);
    }
  }

  async function commitDraft() {
    if (!draftReady || !activeConflict || !draftCommitKey) return;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await apiPost<SendResponse>("/email/send", {
        idempotency_key: draftCommitKey,
        recipient: draftRecipient,
        subject: draftSubject,
        body: draftBody,
        source_email_id: typeof flight?.source_email_id === "number"
          ? flight.source_email_id
          : typeof flight?.email_id === "number"
            ? flight.email_id
            : typeof flight?.email_id === "string" && /^\d+$/.test(flight.email_id)
              ? Number(flight.email_id)
              : null,
        trip_id: typeof flight?.trip_id === "string" ? flight.trip_id : null,
        conflict_id: activeConflict.event.id != null ? String(activeConflict.event.id) : null,
      });
      if (response.status !== "success" || !response.email) {
        throw new Error("The API did not confirm storage in Demo Sent.");
      }
      setConfirmCommit(false);
      setDraftReady(false);
      setDraftCommitKey("");
      setActiveConflict(null);
      setFolder("sent");
      setNotice(response.message || "Message stored in Demo Sent; no external email was sent.");
      await loadFolder("sent");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "The message was not stored in Demo Sent."));
    } finally {
      setWorking(false);
    }
  }

  function discardDraft() {
    setActiveConflict(null);
    setDraftReady(false);
    setDraftCommitKey("");
    setDraftRecipient("");
    setDraftSubject("");
    setDraftBody("");
    setConfirmCommit(false);
  }

  const flightDate = printable(flight?.departure_date);
  const hotel = tripSummary?.status === "success" ? tripSummary.trip_summary?.hotel : null;
  const timeline = [
    flight && {
      kind: "Flight",
      date: printable(flight.updated_departure_date) || flightDate,
      time: printable(flight.updated_departure_time) || printable(flight.departure_time),
      description: `${printable(flight.origin) || "Origin not returned"} → ${printable(flight.destination) || "Destination not returned"}`,
      source: printable(flight.subject) || printable(flight.source) || "Source email not returned",
    },
    hotel && {
      kind: "Hotel",
      date: printable(hotel.check_in),
      time: null,
      description: `${printable(hotel.hotel_name) || "Hotel not returned"}${hotel.check_out ? ` · Check-out ${printable(hotel.check_out)}` : ""}`,
      source: printable(hotel.subject) || printable(hotel.source) || "Source email not returned",
    },
  ].filter((item): item is NonNullable<typeof item> => Boolean(item))
    .sort((left, right) => (left.date || "").localeCompare(right.date || ""));

  return (
    <section className={`panel mcp-card gmail-card ${styles.emailPanel}`}>
      <div className="panel-title-row">
        <div>
          <p className="eyebrow">EMAIL SERVICE · DEMO INBOX</p>
          <h2 className="panel-title">Inbox &amp; travel messages</h2>
          <p className="panel-subtitle">A local Demo Inbox for sample bookings and user-approved rescheduling messages. No Gmail or external delivery.</p>
        </div>
        <div className="header-actions">
          <button className="secondary-button button-small" onClick={() => setShowReceiveForm((shown) => !shown)}>
            <Mail size={13} /> {showReceiveForm ? "Close form" : "Receive demo email"}
          </button>
          <button className="ghost-button button-small" onClick={() => void loadFolder(folder)} disabled={loading} aria-label="Refresh Demo Inbox">
            <RefreshCw size={13} className={loading ? "spin" : ""} />
          </button>
        </div>
      </div>

      <div className="notice spacer-top">
        <Inbox size={15} />
        <span>Inbox, extraction results, read status and Demo Sent are stored in SQLite. Demo messages are never delivered externally; attachments are not supported.</span>
      </div>
      {error && <div className="notice notice-error spacer-top" role="alert"><AlertCircle size={15} />{error}</div>}
      {notice && <div className="notice notice-success spacer-top" role="status"><CheckCircle2 size={15} />{notice}</div>}

      {showReceiveForm && (
        <section className="panel receive-email-panel spacer-top">
          <div className="panel-title-row">
            <div><p className="eyebrow">INBOUND DEMO MESSAGE</p><h3 className="panel-title">Receive a sample booking email</h3></div>
            <span className="status-pill status-neutral">Stored in Demo Inbox</span>
          </div>
          <form className="form-grid spacer-top" onSubmit={receiveEmail}>
            <div className="field"><label htmlFor="demo-email-sender">Sender / company</label><input id="demo-email-sender" value={sender} onChange={(event) => setSender(event.target.value)} required maxLength={255} /></div>
            <div className="field"><label htmlFor="demo-email-recipient">Recipient (optional)</label><input id="demo-email-recipient" type="email" value={recipient} onChange={(event) => setRecipient(event.target.value)} /></div>
            <div className="field"><label htmlFor="demo-email-category">Category</label><select id="demo-email-category" value={category} onChange={(event) => setCategory(event.target.value as EmailCategory)}>{categories.map((item) => <option value={item} key={item}>{titleCase(item.replaceAll("_", " "))}</option>)}</select></div>
            <div className="field"><label htmlFor="demo-email-trip">Trip ID (optional)</label><input id="demo-email-trip" value={tripId} onChange={(event) => setTripId(event.target.value)} maxLength={255} placeholder="Associate with an existing trip" /></div>
            <div className="field"><label htmlFor="demo-email-subject">Subject</label><input id="demo-email-subject" value={subject} onChange={(event) => setSubject(event.target.value)} required maxLength={500} /></div>
            <div className="field field-wide"><label htmlFor="demo-email-body-input">Email content</label><textarea id="demo-email-body-input" value={body} onChange={(event) => setBody(event.target.value)} required maxLength={20000} /></div>
            <div className="form-actions field-wide">
              <span className="muted">Identical messages are deduplicated. Received time is assigned by the Email service.</span>
              <button type="submit" className="primary-button" disabled={working}>{working ? "Receiving…" : "Receive email"}</button>
            </div>
          </form>
        </section>
      )}

      <div className="demo-inbox-toolbar spacer-top">
        <div className="demo-folder-tabs" role="tablist" aria-label="Demo email folders">
          <button role="tab" aria-selected={folder === "inbox"} className={folder === "inbox" ? "active" : ""} onClick={() => { setSelectedEmail(null); setFolder("inbox"); setNotice(""); }}>
            <Inbox size={14} /> Inbox
          </button>
          <button role="tab" aria-selected={folder === "sent"} className={folder === "sent" ? "active" : ""} onClick={() => { setSelectedEmail(null); setFolder("sent"); setCategoryFilter("all"); setNotice(""); }}>
            <Send size={14} /> Sent
          </button>
        </div>
        <label className="inbox-search">
          <Search size={14} />
          <span className="sr-only">Search emails</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search sender, subject or content" />
        </label>
      </div>

      {folder === "inbox" && (
        <div className="inbox-filters">
          <label className="audit-filter">
            <span className="sr-only">Filter by email category</span>
            <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as EmailCategory | "all")}>
              <option value="all">All categories</option>
              {categories.map((item) => <option value={item} key={item}>{titleCase(item.replaceAll("_", " "))}</option>)}
            </select>
          </label>
          <span className="muted">{emails.filter((email) => !email.is_read).length} unread · {emails.length} messages</span>
        </div>
      )}

      {loading && <p className="muted spacer-top">Loading {folder === "inbox" ? "Inbox" : "Sent"}…</p>}
      {!loading && emails.length === 0 && !error && (
        <div className="empty-state"><div><div className="empty-state-icon"><Inbox size={18} /></div><p>{folder === "inbox" ? "Your Demo Inbox is empty. Receive a sample booking email to begin." : "No messages have been stored in Demo Sent."}</p></div></div>
      )}
      {!loading && emails.length > 0 && visibleEmails.length === 0 && <p className="muted spacer-top">No messages match the current search or category.</p>}

      {!loading && visibleEmails.length > 0 && (
        <div className="demo-inbox-layout spacer-top">
          <div className="demo-inbox-list" aria-label={folder === "inbox" ? "Inbox messages" : "Sent messages"}>
            {visibleEmails.map((email) => (
              <article className={`demo-email-row ${selectedEmail?.id === email.id ? "selected" : ""}`} key={`${folder}-${email.id}`}>
                <button className="demo-email-open" onClick={() => void openEmail(email)}>
                  <span className={`mail-read-dot ${email.is_read ? "read" : ""}`} aria-label={email.is_read ? "Read" : "Unread"} />
                  <span className="demo-email-row-copy">
                    <strong>{folder === "sent" ? `To: ${email.recipient || "Recipient not returned"}` : email.sender || "Sender not returned"}</strong>
                    <span>{email.subject || "Subject not returned"}</span>
                    <small>
                      {folder === "sent" ? formatTimestamp(email.sent_at) : formatTimestamp(email.received_at)}
                      {email.trip_id ? ` · Trip ${email.trip_id}` : ""}
                    </small>
                  </span>
                  <span className="status-pill status-neutral">{titleCase(asCategory(email).replaceAll("_", " "))}</span>
                </button>
                {folder === "inbox" && (
                  <div className="demo-email-row-actions">
                    <span className={`status-pill ${email.extraction_status === "success" ? "status-success" : email.extraction_status === "partial" ? "status-warning" : email.extraction_status === "failed" ? "status-danger" : "status-neutral"}`}>
                      {titleCase(email.extraction_status || "pending")}
                    </span>
                    <button className="ghost-button button-small" onClick={() => void setReadStatus(email, !email.is_read)} disabled={workingEmailId === email.id}>
                      {email.is_read ? "Mark unread" : "Mark read"}
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>

          <section className="demo-email-reader" aria-label="Selected email details">
            {!selectedEmail ? (
              <div className="empty-state"><div><div className="empty-state-icon"><Mail size={18} /></div><p>Select an email to read its content and booking details.</p></div></div>
            ) : (
              <>
                <div className="panel-title-row">
                  <div>
                    <p className="eyebrow">{folder === "sent" ? "DEMO SENT MESSAGE" : "DEMO INBOX MESSAGE"}</p>
                    <h3>{selectedEmail.subject || "Subject not returned"}</h3>
                  </div>
                  <button className="ghost-button button-small" onClick={() => setSelectedEmail(null)} aria-label="Close selected email"><X size={14} /></button>
                </div>
                <div className="demo-email-metadata">
                  <span>From: {folder === "sent" ? "PackPilot Demo Inbox" : selectedEmail.sender || "Not returned"}</span>
                  <span>To: {selectedEmail.recipient || "Not provided"}</span>
                  <span>{folder === "sent" ? "Stored: " : "Received: "}{formatTimestamp(folder === "sent" ? selectedEmail.sent_at : selectedEmail.received_at)}</span>
                  <span>Booking status: {titleCase(selectedEmail.booking_status || "not provided")}</span>
                  {selectedEmail.trip_id && <span>Trip ID: {selectedEmail.trip_id}</span>}
                  {folder === "sent" && selectedEmail.source_email_id != null && <span>Source inbox email: #{selectedEmail.source_email_id}</span>}
                  {folder === "sent" && selectedEmail.conflict_id && <span>Calendar event reference: {selectedEmail.conflict_id}</span>}
                </div>
                <div className="demo-email-body">{selectedEmail.body || "No message content was returned."}</div>
                <p className="source-reference">
                  Attachments: {selectedEmail.attachments?.length ? `${selectedEmail.attachments.length} returned` : "not supported or returned"}.
                  {folder === "sent" ? ` Status: ${selectedEmail.status || "not returned"}. No external message was sent.` : ""}
                </p>

                {folder === "inbox" && (
                  <>
                    <div className="panel-title-row spacer-top">
                      <div><p className="eyebrow">EXTRACTION</p><h4 className="panel-title">Booking details</h4></div>
                      <button className="secondary-button button-small" onClick={() => void extractEmail(selectedEmail)} disabled={workingEmailId === selectedEmail.id}>
                        {workingEmailId === selectedEmail.id ? "Extracting…" : selectedEmail.extraction_status === "success" || selectedEmail.extraction_status === "partial" ? "Re-check extraction" : "Extract travel details"}
                      </button>
                    </div>
                    {selectedEmail.extraction_error && <p className="error-text">{selectedEmail.extraction_error}</p>}
                    {selectedEmail.extracted_details && Object.entries(selectedEmail.extracted_details).length > 0 ? (
                      <dl className="extracted-fields">
                        {Object.entries(selectedEmail.extracted_details).map(([key, value]) => {
                          if (key === "uncertain_fields") return null;
                          const rendered = printable(value);
                          return rendered ? <div className="extracted-field" key={key}><dt>{titleCase(key.replaceAll("_", " "))}</dt><dd>{rendered}</dd></div> : null;
                        })}
                      </dl>
                    ) : (
                      <p className="muted spacer-top">No extracted booking fields are stored for this email yet.</p>
                    )}
                    {selectedEmail.extracted_details?.uncertain_fields
                      && Object.entries(selectedEmail.extracted_details.uncertain_fields).length > 0 && (
                        <div className="notice notice-error spacer-top">
                          <AlertCircle size={15} />
                          <div>
                            <strong>Uncertain fields — verify against the original email</strong>
                            <ul className={styles.uncertainList}>
                              {Object.entries(selectedEmail.extracted_details.uncertain_fields).map(([field, detail]) => (
                                <li key={field}>
                                  <strong>{titleCase(field.replaceAll("_", " "))}:</strong>{" "}
                                  {printable(detail.value) || "Not safely determined"}
                                  {detail.reason ? ` — ${detail.reason}` : ""}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}
                  </>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {folder === "inbox" && (
        <>
          <section className="panel spacer-top-lg">
            <div className="panel-title-row">
              <div><p className="eyebrow">TRIP DETAILS FROM EMAIL</p><h3 className="panel-title">Extracted trip timeline</h3></div>
              <span className="status-pill status-neutral">{timeline.length} booking items</span>
            </div>
            {timeline.length > 0 ? (
              <div className="email-trip-timeline spacer-top">
                {timeline.map((item, index) => (
                  <article className="email-timeline-item" key={`${item.kind}-${index}`}>
                    <span className="timeline-dot" />
                    <div><strong>{item.kind}</strong><p>{item.description}</p><small>{item.date ? formatDate(item.date) : "Date not returned"}{item.time ? ` · ${item.time}` : ""} · Source: {item.source}</small></div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-state"><p>Extract a flight or hotel email to populate the existing trip summary and timeline.</p></div>
            )}
          </section>

          <section className="panel spacer-top-lg">
            <div className="panel-title-row">
              <div><p className="eyebrow">FLIGHT &amp; CALENDAR CROSS-CHECK</p><h3 className="panel-title">Schedule conflicts</h3></div>
              <span className={`status-pill ${conflicts.length ? "status-danger" : "status-neutral"}`}>{conflicts.length ? `${conflicts.length} conflict(s)` : "No conflict confirmed"}</span>
            </div>
            {!calendarAvailable && <div className="notice spacer-top"><AlertCircle size={15} />Calendar verification unavailable. Connection status: {titleCase(calendarStatus || "not returned")}. No conflict conclusion is being inferred.</div>}
            {calendarAvailable && !flightSchedule?.updatedStart && <p className="muted spacer-top">Flight departure/arrival date and time are incomplete, so an overlap cannot be checked.</p>}
            {calendarAvailable && flightSchedule?.updatedStart && conflicts.length === 0 && <p className="muted spacer-top">No overlap was found between the available flight schedule and calendar events.{flightSchedule.delayDerived ? " Updated times are calculated from the reported delay where explicit updated times were not provided." : ""}</p>}
            {conflicts.map((conflict, index) => (
              <article className="email-conflict-card spacer-top" key={`${conflict.event.id ?? conflict.event.title}-${index}`}>
                <div className="panel-title-row">
                  <div><p className="eyebrow">FLIGHT VS CALENDAR COMMITMENT</p><h4>{conflict.event.title || "Calendar event"}</h4></div>
                  <span className="status-pill status-danger">{conflict.overlapMinutes} min overlap</span>
                </div>
                <div className="conflict-schedule-grid">
                  <div><span>Original flight (fixed booking)</span><strong>{formatSchedule(conflict.originalStart)} – {formatSchedule(conflict.originalEnd)}</strong></div>
                  <div><span>{conflict.delayDerived ? "Updated flight (calculated from reported delay)" : "Updated flight (reported)"}</span><strong>{formatSchedule(conflict.flightStart)} – {formatSchedule(conflict.flightEnd)}</strong></div>
                  <div><span>Calendar event</span><strong>{formatSchedule(eventDateTime(conflict.event.start_time), conflict.event.start_time)} – {formatSchedule(eventDateTime(conflict.event.end_time), conflict.event.end_time)}</strong></div>
                </div>
                {conflict.delayAddedOverlapMinutes > 0 && (
                  <p className="list-row-detail">
                    The reported delay adds {conflict.delayAddedOverlapMinutes} minute(s) of overlap
                    {conflict.originalOverlapMinutes > 0 ? ` to the original ${conflict.originalOverlapMinutes}-minute overlap` : " that was not present in the original schedule"}.
                  </p>
                )}
                <p className="list-row-detail">
                  The booked flight is fixed. {conflict.meeting
                    ? "This calendar item appears to be a meeting and may be reschedulable; confirm with its recipient."
                    : "This calendar commitment is not identified as a meeting, so its reschedulability is unknown and no rescheduling action is suggested."}
                </p>
                {conflict.meeting && <button className="secondary-button button-small spacer-top" disabled={draftReady || working} onClick={() => {
                  setActiveConflict(conflict);
                  setDraftReady(false);
                  setDraftRecipient("");
                  setDraftSubject("");
                  setDraftBody("");
                  setDraftCommitKey(makeIdempotencyKey());
                }}>
                  Draft meeting reschedule
                </button>}
              </article>
            ))}
            {activeConflict && (
              <form className="reschedule-draft-form spacer-top" onSubmit={generateRescheduleDraft}>
                <div className="panel-title-row">
                  <div><p className="eyebrow">EDITABLE · NOT SENT</p><h4>{draftReady ? "Review rescheduling request" : "Create a rescheduling request"}</h4></div>
                  <button type="button" className="ghost-button button-small" onClick={discardDraft} aria-label="Discard reschedule draft"><X size={14} /></button>
                </div>
                <p className="muted spacer-top">
                  {activeConflict.event.title} is at {formatSchedule(eventDateTime(activeConflict.event.start_time))}–{formatSchedule(eventDateTime(activeConflict.event.end_time))}.
                  Calendar events do not confirm free time, so the draft asks the recipient to suggest an alternative.
                </p>
                {!draftReady ? (
                  <div className="form-grid spacer-top">
                    <div className="field field-wide"><label htmlFor="reschedule-recipient">Recipient email (enter a verified address)</label><input id="reschedule-recipient" type="email" value={draftRecipient} onChange={(event) => setDraftRecipient(event.target.value)} required /></div>
                    <button type="submit" className="secondary-button field-wide" disabled={working || !draftRecipient}>{working ? "Generating…" : "Generate editable message"}</button>
                  </div>
                ) : (
                  <div className="form-grid spacer-top">
                    <div className="field field-wide"><label htmlFor="draft-recipient-review">Review recipient</label><input id="draft-recipient-review" type="email" value={draftRecipient} onChange={(event) => setDraftRecipient(event.target.value)} required /></div>
                    <div className="field field-wide"><label htmlFor="draft-subject">Subject</label><input id="draft-subject" value={draftSubject} onChange={(event) => setDraftSubject(event.target.value)} required maxLength={500} /></div>
                    <div className="field field-wide"><label htmlFor="draft-body">Message</label><textarea id="draft-body" value={draftBody} onChange={(event) => setDraftBody(event.target.value)} required maxLength={20000} /></div>
                    <div className="form-actions field-wide">
                      <span className="muted">COMMIT CHANGES records this draft in SQLite Demo Sent only. It does not send externally or modify a calendar.</span>
                      <button type="button" className="primary-button" onClick={() => setConfirmCommit(true)} disabled={!draftRecipient || !draftSubject || !draftBody}>COMMIT CHANGES</button>
                    </div>
                  </div>
                )}
              </form>
            )}
          </section>
        </>
      )}

      {confirmCommit && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !working) setConfirmCommit(false);
        }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="demo-send-confirm-title">
            <div className="panel-title-row">
              <div><p className="eyebrow">FINAL APPROVAL</p><h2 id="demo-send-confirm-title">Store message in Demo Sent?</h2></div>
              <button className="ghost-button button-small" onClick={() => setConfirmCommit(false)} disabled={working} aria-label="Close confirmation"><X size={14} /></button>
            </div>
            <p className="muted spacer-top">This records the reviewed message in SQLite Demo Sent. It will not be sent externally and no calendar event will be changed.</p>
            <div className="notice spacer-top"><MailCheck size={15} /><span><strong>To:</strong> {draftRecipient}<br /><strong>Subject:</strong> {draftSubject}</span></div>
            <div className="demo-email-body spacer-top">{draftBody}</div>
            <div className="form-actions spacer-top">
              <button className="ghost-button" onClick={() => setConfirmCommit(false)} disabled={working}>Back to edit</button>
              <button className="primary-button" onClick={() => void commitDraft()} disabled={working}>{working ? "Storing…" : "Confirm & store in Demo Sent"}</button>
            </div>
          </section>
        </div>
      )}

      {folder === "inbox" && (
        <section className="panel spacer-top-lg">
          <div className="panel-title-row">
            <div><p className="eyebrow">CALENDAR DEPENDENCY</p><h3 className="panel-title">Schedule verification status</h3></div>
            <Clock3 size={17} color="var(--accent-light)" />
          </div>
          <p className="muted spacer-top">
            {calendarAvailable
              ? `${calendarEvents.length} calendar event(s) are available for this Email-side cross-check.`
              : "Calendar events are unavailable or the existing connection is not active. Email conflict checks remain unverified."}
          </p>
        </section>
      )}
    </section>
  );
}
