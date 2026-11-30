import type { ChoiceStyle, ShapeName } from "./types";

export const CHOICE_META: {
  shape: ShapeName;
  color: string;
  ink: string;
  label: string;
}[] = [
  { shape: "triangle", color: "#e21b3c", ink: "#ffffff", label: "Red triangle" },
  { shape: "diamond", color: "#1368ce", ink: "#ffffff", label: "Blue diamond" },
  { shape: "circle", color: "#f5c518", ink: "#1a1400", label: "Yellow circle" },
  { shape: "square", color: "#26890c", ink: "#ffffff", label: "Green square" },
];

export function styleChoices(choices: string[]): ChoiceStyle[] {
  return choices.map((text, index) => {
    const meta = CHOICE_META[index] ?? CHOICE_META[0];
    return { index, text, ...meta };
  });
}
