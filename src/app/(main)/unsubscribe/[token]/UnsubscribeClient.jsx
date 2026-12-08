"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Loader2, MailX } from "lucide-react";

import { Button } from "@/components/ui/button";

// The opt-out happens on a button press, never on page load: a mail scanner
// opening this link must not unsubscribe anybody.
export default function UnsubscribeClient({ token }) {
  const [state, setState] = useState("idle");
  const [error, setError] = useState("");

  const unsubscribe = async () => {
    setState("working");
    setError("");
    try {
      const res = await fetch(`/api/unsubscribe/${encodeURIComponent(token)}`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not unsubscribe you");
      setState("done");
    } catch (e) {
      setError(e.message);
      setState("idle");
    }
  };

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-lg flex-col justify-center px-4 py-16">
      <div className="rounded-2xl border border-border p-8">
        {state === "done" ? (
          <>
            <Check className="size-6 text-emerald-600" aria-hidden="true" />
            <h1 className="mt-4 text-lg font-medium text-foreground">
              You are unsubscribed
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              We will not send you offers again. Emails about your own orders,
              deliveries and invoices still come through, so you do not lose
              track of anything you have bought.
            </p>
            <Button asChild variant="outline" className="mt-6">
              <Link href="/">Back to the shop</Link>
            </Button>
          </>
        ) : (
          <>
            <MailX className="size-6 text-muted-foreground" aria-hidden="true" />
            <h1 className="mt-4 text-lg font-medium text-foreground">
              Stop receiving offers?
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              You will stop getting promotional email from us. Emails about
              your own orders, deliveries and invoices are not affected.
            </p>

            {error && <p className="mt-4 text-sm text-destructive">{error}</p>}

            <div className="mt-6 flex flex-wrap gap-3">
              <Button onClick={unsubscribe} disabled={state === "working"} className="gap-2">
                {state === "working" && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                Unsubscribe
              </Button>
              <Button asChild variant="outline">
                <Link href="/">Keep them</Link>
              </Button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
