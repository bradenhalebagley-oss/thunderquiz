import { Suspense } from "react";
import { JoinForm } from "@/components/join-form";

export default function HomePage() {
  return (
    <Suspense fallback={<p className="p-8 text-lg font-bold">Loading…</p>}>
      <JoinForm />
    </Suspense>
  );
}
