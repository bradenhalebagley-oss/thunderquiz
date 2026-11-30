import { Suspense } from "react";
import { JoinForm } from "@/components/join-form";

export default function JoinPage() {
  return (
    <Suspense fallback={<p className="p-8 text-lg font-bold">Loading the join page…</p>}>
      <JoinForm />
    </Suspense>
  );
}
