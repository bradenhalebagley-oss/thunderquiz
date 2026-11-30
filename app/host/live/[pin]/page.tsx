"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { HostScreen } from "@/components/game/host-screen";
import { api } from "@/lib/api-client";
import { clearHostPin } from "@/lib/player-session";
import { getSocket, reconnectSocket } from "@/lib/socket-client";
import type { HostState } from "@/lib/types";

export default function LivePage() {
  return (
    <Suspense fallback={<main className="flex h-dvh items-center justify-center font-bold">Opening the lobby…</main>}>
      <LiveSession />
    </Suspense>
  );
}

function LiveSession() {
  const params = useParams<{ pin: string }>();
  const pin = params.pin;
  const router = useRouter();
  const [allowed, setAllowed] = useState(false);
  const [state, setState] = useState<HostState | null>(null);
  const [connected, setConnected] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let cancelled = false;
    api<{ authenticated: boolean }>("/api/auth/me")
      .then((data) => {
        if (cancelled) return;
        if (!data.authenticated) {
          router.replace(`/host/login?next=${encodeURIComponent(`/host/live/${pin}`)}`);
          return;
        }
        setAllowed(true);
      })
      .catch(() => {
        if (!cancelled) router.replace("/host/login");
      });
    return () => {
      cancelled = true;
    };
  }, [pin, router]);

  useEffect(() => {
    if (!allowed) return;
    const socket = reconnectSocket();
    const resume = () => socket.emit("host:resume", { pin });
    const onState = (next: HostState) => {
      if (next.role !== "host" || next.pin !== pin) return;
      setState(next);
      setProblem("");
    };
    const onProblem = (payload: { message?: string }) => setProblem(payload.message || "Connection problem");
    const onEnded = () => {
      clearHostPin();
      setProblem("This quiz has ended.");
      setState(null);
    };
    const onConnect = () => {
      setConnected(true);
      resume();
    };
    const onDisconnect = () => setConnected(false);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("state", onState);
    socket.on("problem", onProblem);
    socket.on("ended", onEnded);
    if (socket.connected) onConnect();
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("state", onState);
      socket.off("problem", onProblem);
      socket.off("ended", onEnded);
    };
  }, [allowed, pin]);

  const send = useCallback(
    (event: "host:start" | "host:next" | "host:skip" | "host:end") => {
      getSocket().emit(event, { pin });
      if (event === "host:end") clearHostPin();
    },
    [pin],
  );

  if (!allowed) {
    return <main className="flex h-dvh items-center justify-center font-bold">Checking host sign-in…</main>;
  }

  if (!state) {
    return (
      <main className="flex h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-2xl font-black">{problem || "Opening the lobby…"}</p>
        <Link href="/host" className="font-bold underline">
          Back to the library
        </Link>
      </main>
    );
  }

  return (
    <>
      {problem ? (
        <p className="fixed top-3 left-1/2 z-20 -translate-x-1/2 rounded-xl bg-[#e21b3c] px-4 py-2 text-sm font-bold">
          {problem}
        </p>
      ) : null}
      <HostScreen
        state={state}
        connected={connected}
        onStart={() => send("host:start")}
        onNext={() => send("host:next")}
        onSkip={() => send("host:skip")}
        onEnd={() => send("host:end")}
      />
    </>
  );
}
