"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { toast } from "react-toastify";
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import AdminPageHeader from "../AdminPageHeader";

const CODE_LENGTH = 6;

// Everything after the status check lives in one of these steps.
const STEP = {
  IDLE: "idle",
  SETUP: "setup",
  BACKUP_CODES: "backup-codes",
  DISABLE: "disable",
};

async function parseJson(res) {
  return res.json().catch(() => ({}));
}

export default function TwoFactorSettings() {
  const [status, setStatus] = useState(null); // { enabled, backupCodesRemaining }
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [step, setStep] = useState(STEP.IDLE);

  const [setupData, setSetupData] = useState(null); // { secret, qrCodeDataUrl }
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [backupCodes, setBackupCodes] = useState(null);
  const [copied, setCopied] = useState(false);

  const loadStatus = async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch("/api/account/2fa/status");
      const data = await parseJson(res);
      if (res.ok) setStatus(data);
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const resetFlow = () => {
    setStep(STEP.IDLE);
    setSetupData(null);
    setCode("");
    setError("");
  };

  const startSetup = async () => {
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/account/2fa/setup", { method: "POST" });
      const data = await parseJson(res);
      if (!res.ok) throw new Error(data.error || "Could not start setup");
      setSetupData(data);
      setStep(STEP.SETUP);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const confirmSetup = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/account/2fa/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await parseJson(res);
      if (!res.ok) throw new Error(data.error || "Could not verify that code");
      setBackupCodes(data.backupCodes);
      setStep(STEP.BACKUP_CODES);
      setCode("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const finishSetup = () => {
    setBackupCodes(null);
    resetFlow();
    loadStatus();
    toast.success("Two-factor authentication is on");
  };

  const confirmDisable = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/account/2fa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await parseJson(res);
      if (!res.ok) throw new Error(data.error || "Could not turn it off");
      resetFlow();
      loadStatus();
      toast.success("Two-factor authentication is off");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const copyBackupCodes = () => {
    navigator.clipboard?.writeText(backupCodes.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <AdminPageHeader
        title="Security"
        description="Protect your admin account with a second step at sign-in."
      />

      <section className="max-w-xl rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
        <div className="border-b border-gray-100 dark:border-gray-800 px-5 py-4">
          <h2 className="text-sm font-medium text-gray-900 dark:text-gray-100">
            Two-factor authentication
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            After your password, you'll also enter a 6-digit code from an
            authenticator app (like Google Authenticator) to sign in.
          </p>
        </div>

        <div className="p-5">
          {loadingStatus ? (
            <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
              <Loader2 className="size-4 animate-spin" />
              Checking status…
            </div>
          ) : step === STEP.IDLE ? (
            status?.enabled ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2.5 text-sm text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="size-4 shrink-0" />
                  Two-factor authentication is on
                </div>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {status.backupCodesRemaining} unused backup code
                  {status.backupCodesRemaining === 1 ? "" : "s"} remaining.
                </p>
                <Button
                  variant="outline"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setStep(STEP.DISABLE)}
                >
                  <ShieldOff className="size-4" />
                  Turn off
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-2 rounded-lg bg-gray-50 dark:bg-gray-800/60 px-3 py-2.5 text-sm text-gray-600 dark:text-gray-400">
                  <ShieldOff className="size-4 shrink-0" />
                  Two-factor authentication is off
                </div>
                <Button onClick={startSetup} disabled={submitting}>
                  {submitting ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="size-4" />
                  )}
                  Set up two-factor authentication
                </Button>
              </div>
            )
          ) : step === STEP.SETUP ? (
            <form onSubmit={confirmSetup} className="space-y-5">
              <div>
                <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                  1. Scan this with your authenticator app
                </p>
                <div className="mt-3 inline-block rounded-lg border border-gray-200 dark:border-gray-700 bg-white p-3">
                  {setupData?.qrCodeDataUrl && (
                    <Image
                      src={setupData.qrCodeDataUrl}
                      alt="Scan this QR code with your authenticator app"
                      width={176}
                      height={176}
                      unoptimized
                    />
                  )}
                </div>
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                  Can't scan it? Enter this key manually:{" "}
                  <code className="rounded bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 font-mono text-[11px] tracking-wide">
                    {setupData?.secret}
                  </code>
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="setup-code" className="text-sm font-medium text-gray-900 dark:text-gray-100">
                  2. Enter the 6-digit code it shows
                </Label>
                <Input
                  id="setup-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={CODE_LENGTH}
                  placeholder="000000"
                  className="w-40 text-center font-mono text-lg tracking-[0.3em]"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH))}
                  autoFocus
                />
                {error && <p className="text-sm text-destructive">{error}</p>}
              </div>

              <div className="flex gap-2">
                <Button type="submit" disabled={submitting || code.length !== CODE_LENGTH}>
                  {submitting && <Loader2 className="size-4 animate-spin" />}
                  Turn it on
                </Button>
                <Button type="button" variant="ghost" onClick={resetFlow} disabled={submitting}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : step === STEP.DISABLE ? (
            <form onSubmit={confirmDisable} className="space-y-4">
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Enter a current code from your authenticator app (or one of
                your backup codes) to turn two-factor authentication off.
              </p>
              <div className="space-y-2">
                <Label htmlFor="disable-code" className="text-sm font-medium text-gray-900 dark:text-gray-100">
                  Verification code
                </Label>
                <Input
                  id="disable-code"
                  autoComplete="one-time-code"
                  placeholder="000000 or xxxx-xxxx"
                  className="w-48 text-center font-mono tracking-wider"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  autoFocus
                />
                {error && <p className="text-sm text-destructive">{error}</p>}
              </div>
              <div className="flex gap-2">
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={submitting || !code}
                >
                  {submitting && <Loader2 className="size-4 animate-spin" />}
                  Turn off
                </Button>
                <Button type="button" variant="ghost" onClick={resetFlow} disabled={submitting}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      </section>

      <Dialog open={step === STEP.BACKUP_CODES && !!backupCodes}>
        <DialogContent
          showCloseButton={false}
          onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => e.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="size-5" />
              Save your backup codes
            </DialogTitle>
            <DialogDescription>
              Two-factor authentication is now on. If you ever lose your
              phone, each of these codes can get you back in once. They
              won't be shown again — save them somewhere safe.
            </DialogDescription>
          </DialogHeader>

          {backupCodes && (
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-gray-50 dark:bg-gray-800/60 p-4 font-mono text-sm text-gray-900 dark:text-gray-100">
              {backupCodes.map((c) => (
                <span key={c} className="tabular-nums">{c}</span>
              ))}
            </div>
          )}

          <Button type="button" variant="outline" onClick={copyBackupCodes} className="gap-2">
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copied ? "Copied" : "Copy codes"}
          </Button>

          <Button onClick={finishSetup} className="w-full">
            <KeyRound className="size-4" />
            I've saved these codes
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
