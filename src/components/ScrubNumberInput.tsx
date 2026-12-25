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

  useEffect(() => {
    if (!editing) {
      setDraft(value !== null ? String(value) : "");
    }
  }, [editing, value]);

  const handleLabelMouseDown = (e: React.MouseEvent<HTMLSpanElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();

    const startX = e.clientX;
    const startVal = value ?? min;
    let lastEmitted = startVal;

    document.body.style.cursor = "ew-resize";

    const onMove = (moveEvt: MouseEvent) => {
      const next = computeScrubValue({
        startValue: startVal,
        deltaPx: moveEvt.clientX - startX,
        shiftKey: moveEvt.shiftKey,
        min,
        max,
      });
      if (next !== lastEmitted) {
        lastEmitted = next;
        onChange(next);
      }
    };

    const onUp = () => {
      document.body.style.cursor = "";
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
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
        onMouseDown={handleLabelMouseDown}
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
