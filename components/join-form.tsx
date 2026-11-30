"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Wordmark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loadPlayer, savePlayer } from "@/lib/player-session";
import { getSocket } from "@/lib/socket-client";

export function JoinForm() {
  const params = useSearchParams();
  const router = useRouter();
  const preset = (params.get("pin") || "").replace(/\D/g, "").slice(0, 6);
  const [pin, setPin] = useState(preset);
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [savedName, setSavedName] = useState<string | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setSavedName(loadPlayer()?.nickname ?? null);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      const socket = getSocket();
      socket.removeAllListeners("problem");
      socket.removeAllListeners("joined");
    };
  }, []);

  function join(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const cleanPin = pin.replace(/\s+/g, "");
    const name = nickname.trim();
    if (!/^\d{6}$/.test(cleanPin)) {
      setError("Enter the 6-digit PIN from the projector.");
      return;
    }
    if (!name) {
      setError("Enter a nickname your professor will recognize.");
      return;
    }
    setPending(true);
    const socket = getSocket();
    const fail = (payload: { message?: string }) => {
      setPending(false);
      setError(payload.message || "Could not join");
    };
    const ok = (info: { token: string; playerId: string; nickname: string; pin: string }) => {
      savePlayer(info);
      setPending(false);
      router.push("/play");
    };
    socket.off("problem", fail);
    socket.on("problem", fail);
    socket.once("joined", ok);
    const send = () => socket.emit("player:join", { pin: cleanPin, nickname: name });
    if (socket.connected) send();
    else socket.once("connect", send);
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <p className="text-sm font-bold tracking-[0.18em] text-white/55 uppercase">Southern Utah University</p>
      <h1 className="mt-3 text-4xl">
        <Wordmark className="text-4xl" />
      </h1>
      <p className="mt-3 text-lg text-white/75">Join the live quiz on the projector. No account needed.</p>
      <form onSubmit={join} className="mt-8 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="pin" className="text-white">
            Game PIN
          </Label>
          <Input
            id="pin"
            inputMode="numeric"
            autoComplete="off"
            maxLength={7}
            value={formatAsTyped(pin)}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="123 456"
            className="h-14 border-white/20 bg-white/10 text-center font-mono text-3xl tracking-[0.2em] text-white placeholder:text-white/30"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="nickname" className="text-white">
            Nickname
          </Label>
          <Input
            id="nickname"
            autoComplete="nickname"
            maxLength={16}
            value={nickname}
            onChange={(event) => setNickname(event.target.value)}
            placeholder="Alex M."
            className="h-14 border-white/20 bg-white/10 text-xl text-white placeholder:text-white/30"
          />
        </div>
        {error ? (
          <p className="rounded-xl bg-[#e21b3c] px-3 py-2 text-sm font-bold" role="alert">
            {error}
          </p>
        ) : null}
        <Button
          type="submit"
          disabled={pending}
          className="h-14 w-full bg-[#c41230] text-lg font-black text-white hover:bg-[#a30f28]"
        >
          {pending ? "Joining…" : "Join game"}
        </Button>
      </form>
      {savedName ? (
        <Link href="/play" className="mt-4 text-center text-sm font-bold text-white/80 underline">
          Return as {savedName}
        </Link>
      ) : null}
      <Link href="/host/login" className="mt-10 text-center text-sm font-semibold text-white/45">
        Host sign in
      </Link>
    </main>
  );
}

function formatAsTyped(pin: string) {
  if (pin.length <= 3) return pin;
  return `${pin.slice(0, 3)} ${pin.slice(3)}`;
}
