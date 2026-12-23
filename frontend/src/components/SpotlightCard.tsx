"use client";

import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { CASCADE_ITEM, NP_SPRING } from "@/lib/motion";

interface SpotlightCardProps {
  children: React.ReactNode;
  className?: string;
  tone?: "indigo" | "amber" | "default";
  interactive?: boolean;
  active?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
}

export function SpotlightCard({
  children,
  className = "",
  tone = "default",
  interactive = false,
  active = false,
  onClick,
  ariaLabel,
}: SpotlightCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setSpot({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      visible: true,
    });
  };

  const handlePointerLeave = () => {
    setSpot((prev) => ({ ...prev, visible: false }));
  };

  const glowColor =
    tone === "amber"
      ? "rgba(245, 158, 11, 0.45)"
      : tone === "indigo"
        ? "rgba(99, 102, 241, 0.5)"
        : "rgba(106, 162, 255, 0.42)";

  const innerGlow =
    tone === "amber"
      ? "rgba(245, 158, 11, 0.06)"
      : tone === "indigo"
        ? "rgba(99, 102, 241, 0.07)"
        : "rgba(106, 162, 255, 0.05)";

  const activeBorder =
    tone === "amber"
      ? "border-amber-500/60 ring-1 ring-amber-500/25"
      : "border-indigo-500/60 ring-1 ring-indigo-500/25";

  return (
    <motion.div
      ref={cardRef}
      layout="position"
      variants={CASCADE_ITEM}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={onClick}
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={ariaLabel}
      onKeyDown={
        interactive && onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      whileHover={interactive ? { y: -1 } : undefined}
      whileTap={interactive ? { scale: 0.992 } : undefined}
      transition={NP_SPRING}
      className={`group relative overflow-hidden rounded-xl border bg-surface transition-colors ${
        active
          ? activeBorder
          : tone === "amber"
            ? "border-warning/25 hover:border-warning/45"
            : "border-border hover:border-indigo-400/35"
      } ${interactive ? "cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/60" : ""} ${className}`}
    >
      {/* Cursor-tracking radial border glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px rounded-xl transition-opacity duration-200"
        style={{
          opacity: spot.visible ? 1 : 0,
          background: `radial-gradient(240px circle at ${spot.x}px ${spot.y}px, ${glowColor}, transparent 65%)`,
          WebkitMask:
            "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
          padding: "1px",
        }}
      />

      {/* Subtle inner radial sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-xl transition-opacity duration-200"
        style={{
          opacity: spot.visible ? 1 : 0,
          background: `radial-gradient(320px circle at ${spot.x}px ${spot.y}px, ${innerGlow}, transparent 70%)`,
        }}
      />

      <div className="relative z-10">{children}</div>
    </motion.div>
  );
}
