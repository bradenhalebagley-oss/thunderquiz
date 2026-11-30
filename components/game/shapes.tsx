import type { ShapeName } from "@/lib/types";

export function Shape({ shape, className }: { shape: ShapeName; className?: string }) {
  const props = {
    viewBox: "0 0 64 64",
    className,
    "aria-hidden": true as const,
    fill: "currentColor",
  };
  if (shape === "triangle") {
    return (
      <svg {...props}>
        <polygon points="32,6 58,56 6,56" />
      </svg>
    );
  }
  if (shape === "diamond") {
    return (
      <svg {...props}>
        <polygon points="32,4 60,32 32,60 4,32" />
      </svg>
    );
  }
  if (shape === "circle") {
    return (
      <svg {...props}>
        <circle cx="32" cy="32" r="24" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <rect x="8" y="8" width="48" height="48" rx="8" />
    </svg>
  );
}
