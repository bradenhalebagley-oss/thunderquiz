import { Shape } from "@/components/game/shapes";
import type { ChoiceStyle } from "@/lib/types";

export function choiceGridClass(count: number) {
  if (count <= 2) return "grid-cols-1 sm:grid-cols-2 grid-rows-2";
  if (count === 3) return "grid-cols-2";
  return "grid-cols-2 grid-rows-2";
}

export function ChoiceButton({
  choice,
  span,
  selected,
  dimmed,
  disabled,
  onPick,
}: {
  choice: ChoiceStyle;
  span?: boolean;
  selected?: boolean;
  dimmed?: boolean;
  disabled?: boolean;
  onPick?: (index: number) => void;
}) {
  const className = `flex h-full min-h-24 items-center gap-3 rounded-2xl px-4 py-4 text-left shadow-lg transition active:scale-[0.98] disabled:cursor-default sm:gap-4 sm:px-6 ${
    span ? "col-span-2" : ""
  } ${dimmed ? "opacity-45" : ""} ${selected ? "ring-4 ring-white" : ""}`;
  const style = { background: choice.color, color: choice.ink };
  const label = `${choice.label}: ${choice.text}`;
  const body = (
    <>
      <Shape shape={choice.shape} className="size-10 shrink-0 sm:size-14" />
      <span className="text-lg leading-tight font-extrabold text-balance sm:text-2xl lg:text-3xl">
        {choice.text}
      </span>
    </>
  );
  if (onPick) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => onPick(choice.index)}
        className={className}
        style={style}
        aria-label={label}
      >
        {body}
      </button>
    );
  }
  return (
    <div className={className} style={style} aria-label={label}>
      {body}
    </div>
  );
}
