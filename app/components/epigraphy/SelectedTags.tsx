"use client";

import { useEffect, useRef } from "react";

type Props = {
  selected: string[];
  labelOf: (value: string) => string;
  onRemove: (value: string) => void;
};

// Removable tags for the selected values. The height is capped at about two
// and a half rows (the cut-off row hints at scrolling), so that a long
// selection does not push the option list below it off the screen.
export default function SelectedTags({ selected, labelOf, onRemove }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const prevCount = useRef(selected.length);

  // Keep a newly added tag in view; removing one leaves the scroll as it is.
  useEffect(() => {
    if (selected.length > prevCount.current && ref.current) {
      ref.current.scrollTop = ref.current.scrollHeight;
    }
    prevCount.current = selected.length;
  }, [selected.length]);

  return (
    <div
      ref={ref}
      className="flex max-h-[58px] w-full flex-wrap gap-1 overflow-y-auto overscroll-contain"
    >
      {selected.map((v) => (
        <span
          key={v}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 text-xs bg-primary/10 text-primary rounded"
        >
          <span className="max-w-[160px] truncate">{labelOf(v)}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(v);
            }}
            className="hover:text-destructive"
            aria-label="Remove"
          >
            ×
          </button>
        </span>
      ))}
    </div>
  );
}
