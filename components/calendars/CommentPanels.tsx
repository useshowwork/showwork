import { useState } from "react";
import s from "./Comments.module.css";

export function Caption({ text }: { text: string }) {
  const [expanded, set] = useState(false);
  return (
    <>
      <p className={expanded ? undefined : s.short}>{text}</p>
      {(text.length > 90 || text.includes("\n")) && (
        <button
          className={s.link}
          aria-expanded={expanded}
          onClick={() => set(!expanded)}
        >
          {expanded ? "Show less" : "Full caption"}
        </button>
      )}
    </>
  );
}

export function Divider({
  side,
  value,
  resize,
}: {
  side: "left" | "right";
  value: number;
  resize: (size: number) => void;
}) {
  const left = side === "left",
    min = left ? 21 : 22,
    max = left ? 35 : 32;
  function update(n: number) {
    resize(Math.max(min, Math.min(max, Math.round(n))));
  }
  return (
    <div
      className={s.divider}
      role="separator"
      aria-label={left ? "Resize list" : "Resize post context"}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      tabIndex={0}
      style={{ [side]: value + "%" }}
      onKeyDown={(e) => {
        const delta = left ? 1 : -1;
        const target: Record<string, number> = {
          ArrowLeft: value - delta,
          ArrowRight: value + delta,
          Home: min,
          End: max,
        };
        if (Object.hasOwn(target, e.key)) {
          e.preventDefault();
          update(target[e.key]);
        }
      }}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const rect = e.currentTarget.parentElement!.getBoundingClientRect();
        update(
          (100 * (left ? e.clientX - rect.left : rect.right - e.clientX)) /
            rect.width,
        );
      }}
    />
  );
}
