"use client";

import {
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Search } from "lucide-react";
import type { SourceLink } from "@/types";
import type { TranscriptLine } from "@/lib/sample-visit";
import styles from "./clinical-note.module.css";

// Only display timing and speaker labels that were present in the source.
// Dictation without a speaker label stays verbatim, including line breaks.
function sourceLines(
  source: string | TranscriptLine[],
  quote?: string | null,
): TranscriptLine[] {
  if (Array.isArray(source)) return source;
  return source.split(/\r?\n/).map((text) => {
    const match = text.match(
      /^(?:\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s+)?(clinician|provider|doctor|patient|speaker \d+):[ \t]*(.+)$/i,
    );
    if (match && quote && text.includes(quote) && !match[3].includes(quote))
      return { text };
    return match
      ? { time: match[1], speaker: match[2], text: match[3] }
      : { text };
  });
}

function segmentTime(ms?: number) {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return "";
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
}

export function SourceReader({
  source,
  label,
  highlights,
  selection,
  sourceAction,
  onReturn,
  sourceTab = false,
}: {
  source: string | TranscriptLine[];
  label: string;
  selection?: { link: SourceLink };
  sourceAction?: ReactNode;
  onReturn?: () => void;
  highlights?: readonly TranscriptLine[];
  sourceTab?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const fieldHint = useId();
  const linked = selection?.link.source_quote;
  const timestamp = segmentTime(selection?.link.transcript_start_ms);
  const lines = useMemo(() => sourceLines(source, linked), [source, linked]);
  const find = query.trim();
  // Literal matches only. Never send a search string to the API or put it in a URL.
  const { rows, count } = useMemo(() => {
    let count = 0;
    const expression = find
      ? new RegExp(
          "(" + find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")",
          "gi",
        )
      : null;
    const rows = lines.map((line) => {
      const parts = expression ? line.text.split(expression) : [line.text];
      const first = count;
      count += (parts.length - 1) / 2;
      return { ...line, parts, first };
    });
    return { rows, count };
  }, [lines, find]);
  const active = count ? index % count : 0;

  const pendingFocus = useRef(false);
  // Selecting a source link takes precedence over an earlier text search.
  useEffect(() => {
    pendingFocus.current = !!selection;
    if (highlights?.length || selection) {
      setQuery("");
      setIndex(0);
    }
  }, [highlights, selection]);

  useEffect(() => {
    const list = viewport.current;
    if (!list) return;
    const mark = list.querySelector<HTMLElement>(
      find ? 'mark[data-current="true"]' : "mark[data-linked]",
    );
    if (!mark || !list.clientHeight) return;
    const bounds = list.getBoundingClientRect();
    const hit = mark.getBoundingClientRect();
    const y = hit.top - bounds.top;
    if (find) {
      list.scrollTop += y - list.clientHeight / 3;
    } else if (y < 23 || hit.bottom > bounds.bottom - 4) {
      // Leave room for the speaker and time, without moving an already visible quote.
      list.scrollTop += y - 28;
    }
  }, [active, find, rows, highlights, sourceTab, selection]);

  useEffect(() => {
    if (!selection || find || !pendingFocus.current) return;
    const frame = requestAnimationFrame(() => {
      const hit =
        viewport.current?.querySelector<HTMLElement>("mark[data-linked]");
      pendingFocus.current = false;
      hit?.focus({ preventScroll: true });
      hit?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [selection, find]);

  return (
    <>
      <div className={styles.find}>
        <Search size={15} aria-hidden="true" />
        <input
          type="search"
          autoComplete="off"
          maxLength={120}
          aria-label={`Find in ${label.toLowerCase()}`}
          aria-describedby={fieldHint}
          placeholder={`Find in ${label.toLowerCase()}`}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              setQuery("");
              setIndex(0);
            }
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (count)
              setIndex((active + (event.shiftKey ? -1 : 1) + count) % count);
          }}
        />
        <span id={fieldHint} className="sr-only">
          Enter moves to the next match. Shift + Enter moves back.
        </span>
        <span role="status" aria-live="polite">
          {find ? (count ? `${active + 1} of ${count}` : "No match") : ""}
        </span>
      </div>
      {selection && !find && (
        <div className={styles.sourceBar}>
          <span>Linked passage{timestamp && <time> · {timestamp}</time>}</span>
          {sourceAction}
          <button type="button" onClick={onReturn}>
            Back to sentence
          </button>
        </div>
      )}
      <div
        className={styles.reader}
        tabIndex={0}
        aria-label={label + " text"}
        role="region"
        ref={viewport}
      >
        {rows.map(({ time, speaker, parts, first, text }, i) => {
          const quote =
            !find && linked
              ? linked
              : !find && time
                ? highlights?.find(
                    (line) => line.time === time && line.speaker === speaker,
                  )?.text
                : undefined;
          const start = quote ? text.indexOf(quote) : -1;
          return (
            <p
              key={i}
              className={styles.turn}
              data-structured={!!speaker || !!time}
            >
              {(speaker || time) && (
                <span className={styles.turnHeading}>
                  {speaker && <b>{speaker}</b>}
                  {time && <span>{time}</span>}
                </span>
              )}
              <span>
                {quote && start >= 0 ? (
                  <>
                    {text.slice(0, start)}
                    <mark
                      data-linked="true"
                      tabIndex={linked ? -1 : undefined}
                      onKeyDown={(event) => {
                        if (linked && event.key === "Escape") onReturn?.();
                      }}
                    >
                      {quote}
                    </mark>
                    {text.slice(start + quote.length)}
                  </>
                ) : (
                  parts.map((part, k) =>
                    k % 2 ? (
                      <mark
                        key={k}
                        data-current={first + (k - 1) / 2 === active}
                      >
                        {part}
                      </mark>
                    ) : (
                      part
                    ),
                  )
                )}
              </span>
            </p>
          );
        })}
      </div>
    </>
  );
}
