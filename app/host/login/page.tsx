"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Wordmark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, api } from "@/lib/api-client";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    api<{ authenticated: boolean; devPasswordHint: string | null }>("/api/auth/me")
      .then((data) => {
        setHint(data.devPasswordHint);
        if (data.authenticated) router.replace(next);
      })
      .catch(() => setError("Could not reach the quiz server."));
  }, [next, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
      router.replace(next);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not sign in");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5">
      <Wordmark className="text-3xl" />
      <h1 className="mt-6 text-3xl font-black">Host sign in</h1>
      <p className="mt-2 text-white/75">
        For the projector and the quiz library. Students join with a PIN and do not use this password.
      </p>
      <form onSubmit={(event) => void submit(event)} className="mt-8 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="password" className="text-white">
            Host password
          </Label>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="h-12 border-white/20 bg-white/10 text-lg text-white"
          />
        </div>
        {hint ? (
          <p className="text-sm text-white/60">
            Local default password: <span className="font-bold text-white">{hint}</span>. Set HOST_PASSWORD before a public class.
          </p>
        ) : null}
        {error ? (
          <p className="rounded-xl bg-[#e21b3c] px-3 py-2 text-sm font-bold" role="alert">
            {error}
          </p>
        ) : null}
        <Button
          type="submit"
          disabled={pending}
          className="h-12 w-full bg-[#c41230] font-black text-white hover:bg-[#a30f28]"
        >
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <Link href="/" className="mt-8 text-sm font-semibold text-white/50">
        Back to student join
      </Link>
    </main>
  );
}

function safeNext(value: string | null) {
  if (!value || !value.startsWith("/host") || value.startsWith("//")) return "/host";
  return value;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<p className="p-8 font-bold">Loading sign in…</p>}>
      <LoginForm />
    </Suspense>
  );
}
