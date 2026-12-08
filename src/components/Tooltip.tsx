"use client";

import React from "react";

export interface TooltipProps {
  title: string;
  description: string;
  align?: "left" | "center" | "right";
  position?: "bottom" | "top";
  className?: string;
  children: React.ReactNode;
}

export function Tooltip({
  title,
  description,
  align = "center",
  position = "bottom",
  className = "",
  children,
}: TooltipProps) {
  const alignClasses =
    align === "right"
      ? "right-0"
      : align === "left"
        ? "left-0"
        : "left-1/2 -translate-x-1/2";

  const posClasses = position === "top" ? "bottom-full mb-2" : "top-full mt-2";

  return (
    <span className={`relative inline-flex group/tip ${className}`.trim()}>
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute ${posClasses} ${alignClasses} z-50 w-52 rounded-lg bg-neutral-950/95 border border-neutral-700/90 px-2.5 py-2 text-left shadow-xl opacity-0 scale-95 transition-all duration-150 group-hover/tip:opacity-100 group-hover/tip:scale-100 group-focus-within/tip:opacity-100 group-focus-within/tip:scale-100 hidden [@media(hover:hover)]:block`}
      >
        <span className="block text-xs font-extrabold text-neutral-100 leading-snug">
          {title}
        </span>
        <span className="block text-[11px] font-medium text-neutral-300 leading-snug mt-0.5">
          {description}
        </span>
      </span>
    </span>
  );
}
