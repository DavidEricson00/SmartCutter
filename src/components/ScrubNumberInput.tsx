import React, { useEffect, useRef, useState } from "react";
import {
  computeScrubValue,
  computeStepValue,
  parseCommittedNumber,
} from "./scrubNumber";

interface ScrubNumberInputProps {
  label: string;
  value: number | null;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
  placeholder?: string;
  title?: string;
  layout?: "inline" | "stacked";
}

export const ScrubNumberInput: React.FC<ScrubNumberInputProps> = ({
  label,
  value,
  onChange,
  min = 0,
  max = 99999,
  disabled = false,
  placeholder = "0",
  title,
  layout = "inline",
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value !== null ? String(value) : "");
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelledRef = useRef(false);
  const scrubRef = useRef<{
    pointerId: number;
    startX: number;
    startVal: number;
    lastEmitted: number;
  } | null>(null);

  useEffect(() => {
    if (!editing) {
      setDraft(value !== null ? String(value) : "");
    }
  }, [editing, value]);

  const handleLabelPointerDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const startVal = value ?? min;
    scrubRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startVal,
      lastEmitted: startVal,
    };
    document.body.style.cursor = "ew-resize";
  };

  const handleLabelPointerMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    const scrub = scrubRef.current;
    if (!scrub || scrub.pointerId !== e.pointerId) return;
    const next = computeScrubValue({
      startValue: scrub.startVal,
      deltaPx: e.clientX - scrub.startX,
      shiftKey: e.shiftKey,
      min,
      max,
    });
    if (next !== scrub.lastEmitted) {
      scrub.lastEmitted = next;
      onChange(next);
    }
  };

  const handleLabelPointerUp = (e: React.PointerEvent<HTMLSpanElement>) => {
    const scrub = scrubRef.current;
    if (!scrub || scrub.pointerId !== e.pointerId) return;
    scrubRef.current = null;
    document.body.style.cursor = "";
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const commitDraft = () => {
    const parsed = parseCommittedNumber(draft, min, max);
    if (parsed !== null) {
      onChange(parsed);
      setDraft(String(parsed));
    } else {
      setDraft(value !== null ? String(value) : "");
    }
    setEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      commitDraft();
      inputRef.current?.blur();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      cancelledRef.current = true;
      setDraft(value !== null ? String(value) : "");
      setEditing(false);
      inputRef.current?.blur();
      return;
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const base = parseCommittedNumber(draft, min, max) ?? value ?? min;
      const dir = e.key === "ArrowUp" ? 1 : -1;
      const next = computeStepValue(base, dir, e.shiftKey, min, max);
      onChange(next);
      setDraft(String(next));
    }
  };

  const wrapperClass =
    layout === "stacked" ? "scrub-field is-stacked" : "scrub-field is-inline";

  return (
    <div className={wrapperClass} title={title}>
      <span
        className={`scrub-label${disabled ? " is-disabled" : ""}`}
        onPointerDown={handleLabelPointerDown}
        onPointerMove={handleLabelPointerMove}
        onPointerUp={handleLabelPointerUp}
        onPointerCancel={handleLabelPointerUp}
      >
        {label}
      </span>
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        className="scrub-input"
        disabled={disabled}
        value={editing ? draft : value !== null ? String(value) : ""}
        placeholder={placeholder}
        onFocus={(e) => {
          cancelledRef.current = false;
          setEditing(true);
          setDraft(value !== null ? String(value) : "");
          e.currentTarget.select();
        }}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          if (cancelledRef.current) {
            cancelledRef.current = false;
            return;
          }
          commitDraft();
        }}
      />
    </div>
  );
};
