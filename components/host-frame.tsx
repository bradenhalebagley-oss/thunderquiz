"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Wordmark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";

export function HostFrame({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<{ authenticated: boolean }>("/api/auth/me")
      .then((data) => {
        if (cancelled) return;
        if (!data.authenticated) {
          router.replace(`/host/login?next=${encodeURIComponent(pathname || "/host")}`);
          return;
        }
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) router.replace("/host/login");
      });
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/host/login");
  }

  if (!ready) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#f4f1ec] text-neutral-950">
        <p className="text-lg font-bold">Checking host sign-in…</p>
      </main>
    );
  }

  return (
    <div className="min-h-dvh bg-[#f4f1ec] text-neutral-950">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4">
          <Link href="/host" className="text-xl">
            <Wordmark />
          </Link>
          <div className="flex items-center gap-2">
            {action}
            <Button variant="outline" className="h-10 bg-white" onClick={() => void logout()}>
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
    </div>
  );
}
