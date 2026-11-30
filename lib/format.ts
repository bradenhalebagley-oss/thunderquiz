export function formatPin(pin: string) {
  const digits = pin.replace(/\s+/g, "");
  if (digits.length === 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  return pin;
}

export function formatScore(score: number) {
  return score.toLocaleString("en-US");
}

export function joinUrl(origin: string, pin: string) {
  const url = new URL("/join", origin);
  url.searchParams.set("pin", pin.replace(/\s+/g, ""));
  return url.toString();
}
