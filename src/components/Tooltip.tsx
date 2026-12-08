"use client";

import React, { useEffect, useRef, useState } from "react";

export interface TooltipProps {
  title: string;
  description: string;
  align?: "left" | "center" | "right";
  position?: "bottom" | "top";
  delayMs?: number;
  className?: string;
  children: React.ReactNode;
}

export function Tooltip({
  title,
  description,
  align = "center",
  position = "bottom",
  delayMs = 150,
  className = "",
  children,
}: TooltipProps) {
  const [open, setOpen] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTouchRef = useRef(0);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => clearTimer, []);

  const handleTouchStart = () => {
    lastTouchRef.current = Date.now();
    clearTimer();
    setOpen(false);
  };

  const handlePointerEnter = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (e.pointerType === "touch" || Date.now() - lastTouchRef.current < 600) return;
    clearTimer();
    if (delayMs <= 0) {
      setOpen(true);
    } else {
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setOpen(true);
      }, delayMs);
    }
  };

  const handleHide = () => {
    clearTimer();
    setOpen(false);
  };

  const handleFocus = (e: React.FocusEvent<HTMLSpanElement>) => {
    try {
      if (e.target.matches(":focus-visible")) {
        clearTimer();
        setOpen(true);
      }
    } catch {
      // ignore selector errors in non-browser environments
    }
  };

  const alignClasses =
    align === "right"
      ? "right-0"
      : align === "left"
        ? "left-0"
        : "left-1/2 -translate-x-1/2";

  const posClasses = position === "top" ? "bottom-full mb-2" : "top-full mt-2";

  return (
    <span
      className={`relative inline-flex ${className}`.trim()}
      onTouchStart={handleTouchStart}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handleHide}
      onPointerDown={handleHide}
      onFocus={handleFocus}
      onBlur={handleHide}
    >
      {children}
      {open && (
        <span
          role="tooltip"
          className={`pointer-events-none absolute ${posClasses} ${alignClasses} z-[100] w-56 rounded-lg bg-neutral-950 border border-neutral-700 px-3 py-2 text-left shadow-2xl transition-opacity duration-100 opacity-100`}
        >
          <span className="block text-xs font-extrabold text-neutral-100 leading-snug">
            {title}
          </span>
          <span className="block text-[11px] font-medium text-neutral-300 leading-snug mt-0.5">
            {description}
          </span>
        </span>
      )}
    </span>
  );
}
