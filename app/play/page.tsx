"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PlayerScreen } from "@/components/game/player-screen";
import { clearPlayer, loadPlayer, savePlayer } from "@/lib/player-session";
import { getSocket } from "@/lib/socket-client";
import type { PlayerState } from "@/lib/types";

export default function PlayPage() {
  const router = useRouter();
  const [state, setState] = useState<PlayerState | null>(null);
  const [connected, setConnected] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    const saved = loadPlayer();
    if (!saved) {
      router.replace("/");
      return;
    }
    const socket = getSocket();
    const rejoin = () => socket.emit("player:rejoin", { token: saved.token });
    const onState = (next: PlayerState) => {
      if (next.role !== "player") return;
      setState(next);
      setProblem("");
    };
    const onJoined = (info: { token: string; playerId: string; nickname: string; pin: string }) => {
      savePlayer(info);
    };
    const onProblem = (payload: { message?: string }) => setProblem(payload.message || "Connection problem");
    const onCleared = () => {
      clearPlayer();
      router.replace("/");
    };
    const onEnded = () => setProblem("The host ended this quiz.");
    const onConnect = () => {
      setConnected(true);
      rejoin();
    };
    const onDisconnect = () => setConnected(false);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("state", onState);
    socket.on("joined", onJoined);
    socket.on("problem", onProblem);
    socket.on("cleared", onCleared);
    socket.on("ended", onEnded);
    if (socket.connected) onConnect();
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("state", onState);
      socket.off("joined", onJoined);
      socket.off("problem", onProblem);
      socket.off("cleared", onCleared);
      socket.off("ended", onEnded);
    };
  }, [router]);

  function answer(choiceIndex: number) {
    if (!state || state.phase !== "question" || state.lockedChoice != null) return;
    setState({ ...state, lockedChoice: choiceIndex });
    getSocket().emit("player:answer", { choiceIndex });
  }

  if (!state) {
    return (
      <main className="flex h-dvh flex-col items-center justify-center px-6 text-center">
        <p className="text-xl font-black">{problem || "Rejoining your game…"}</p>
        {problem ? (
          <Link href="/" className="mt-4 font-bold underline">
            Join with a PIN
          </Link>
        ) : null}
      </main>
    );
  }

  return (
    <>
      {problem ? (
        <p className="fixed inset-x-4 top-3 z-20 rounded-xl bg-[#e21b3c] px-3 py-2 text-center text-sm font-bold">
          {problem}
        </p>
      ) : null}
      <PlayerScreen state={state} connected={connected} onAnswer={answer} />
    </>
  );
}
