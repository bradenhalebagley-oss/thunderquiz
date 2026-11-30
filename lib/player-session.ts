export type SavedPlayer = {
  token: string;
  playerId: string;
  nickname: string;
  pin: string;
};

const PLAYER_KEY = "thunderquiz-player";
const HOST_PIN_KEY = "thunderquiz-host-pin";

export function loadPlayer(): SavedPlayer | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(PLAYER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedPlayer;
    if (!parsed.token || !parsed.pin || !parsed.nickname) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function savePlayer(player: SavedPlayer) {
  localStorage.setItem(PLAYER_KEY, JSON.stringify(player));
}

export function clearPlayer() {
  localStorage.removeItem(PLAYER_KEY);
}

export function rememberHostPin(pin: string) {
  localStorage.setItem(HOST_PIN_KEY, pin);
}

export function loadHostPin() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(HOST_PIN_KEY);
}

export function clearHostPin() {
  localStorage.removeItem(HOST_PIN_KEY);
}
