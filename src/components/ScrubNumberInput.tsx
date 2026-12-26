import React, { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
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
  const [sliderOpen, setSliderOpen] = useState(false);
  const [draft, setDraft] = useState(value !== null ? String(value) : "");
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelledRef = useRef(false);
  const scrubRef = useRef<{
    pointerId: number;
    startX: number;
    startVal: number;
    lastEmitted: number;
  } | null>(null);

  const safeMax = Math.max(min, max);
  const sliderValue = Math.max(min, Math.min(safeMax, value ?? min));
  const sliderDisabled = disabled || safeMax <= min;

  useEffect(() => {
    if (!editing) {
      setDraft(value !== null ? String(value) : "");
    }
  }, [editing, value]);

  useEffect(() => {
    if (!sliderOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setSliderOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        setSliderOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [sliderOpen]);

  useEffect(() => {
    if (disabled && sliderOpen) {
      setSliderOpen(false);
    }
  }, [disabled, sliderOpen]);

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
      max: safeMax,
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
    const parsed = parseCommittedNumber(draft, min, safeMax);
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
      const base = parseCommittedNumber(draft, min, safeMax) ?? value ?? min;
      const dir = e.key === "ArrowUp" ? 1 : -1;
      const next = computeStepValue(base, dir, e.shiftKey, min, safeMax);
      onChange(next);
      setDraft(String(next));
    }
  };

  const wrapperClass =
    layout === "stacked" ? "scrub-field is-stacked" : "scrub-field is-inline";

  return (
    <div ref={rootRef} className={wrapperClass} title={title}>
      <span
        className={`scrub-label${disabled ? " is-disabled" : ""}`}
        onPointerDown={handleLabelPointerDown}
        onPointerMove={handleLabelPointerMove}
        onPointerUp={handleLabelPointerUp}
        onPointerCancel={handleLabelPointerUp}
      >
        {label}
      </span>

      <div className={`scrub-control${sliderOpen ? " is-open" : ""}${disabled ? " is-disabled" : ""}`}>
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
        <button
          type="button"
          className="scrub-slider-trigger"
          disabled={sliderDisabled}
          aria-expanded={sliderOpen}
          aria-label={title ?? label}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => !sliderDisabled && setSliderOpen((v) => !v)}
        >
          <ChevronDown size={11} />
        </button>

        {sliderOpen && (
          <div
            className="scrub-slider-popover"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <input
              type="range"
              className="ui-range"
              min={min}
              max={safeMax}
              step={1}
              value={sliderValue}
              onChange={(e) => onChange(Number(e.target.value))}
            />
            <div className="scrub-slider-bounds">
              <span>{min}</span>
              <span>{safeMax}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
