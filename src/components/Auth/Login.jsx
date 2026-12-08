"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { toast } from "react-toastify";
import AuthCard from "./AuthCard";
import {
  AuthField,
  Divider,
  EMAIL_RE,
  FormAlert,
  GoogleButton,
  PasswordField,
  SubmitButton,
  safeCallbackUrl,
} from "./AuthFormParts";

// Notices shown after arriving from another auth step.
const NOTICES = {
  verified: "Your email is verified. Sign in to continue.",
  reset: "Your password has been changed. Sign in with your new password.",
};

export default function SignInPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = safeCallbackUrl(searchParams.get("callbackUrl"));
  const notice = NOTICES[searchParams.get("status")];

  const [email, setEmail] = useState(searchParams.get("email") || "");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  // "credentials" (email+password) or "totp" (accounts with 2FA on get a
  // second step here before signIn() is ever called with a real password).
  const [stage, setStage] = useState("credentials");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const doSignIn = async (code) => {
    const result = await signIn("credentials", {
      redirect: false,
      email: email.trim(),
      password,
      // next-auth stringifies every field it's given, so omit this one
      // entirely for non-2FA accounts rather than send the text "undefined".
      ...(code ? { totpCode: code } : {}),
    });
    if (result?.error) {
      setError(result.error === "CredentialsSignin" ? "Incorrect email or password." : result.error);
      setLoading(false);
      return;
    }
    toast.success("Welcome back!");
    router.replace(callbackUrl);
    router.refresh();
  };

  const submitCredentials = async (e) => {
    e.preventDefault();
    setError("");
    if (!EMAIL_RE.test(email.trim())) {
      setError("Please enter a valid email address.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login-step1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error || "Something went wrong. Please try again.");
        setLoading(false);
        return;
      }

      if (data.requires2FA) {
        setStage("totp");
        setLoading(false);
        return;
      }

      await doSignIn(undefined);
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  const submitTotp = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await doSignIn(totpCode.trim());
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  const backToCredentials = () => {
    setStage("credentials");
    setTotpCode("");
    setError("");
  };

  const google = () => {
    setError("");
    setGoogleLoading(true);
    signIn("google", { callbackUrl }).catch(() => {
      setError("Couldn't start Google sign-in. Please try again.");
      setGoogleLoading(false);
    });
  };

  const needsVerification = error.startsWith("Email not verified");
  const signupHref = callbackUrl !== "/" ? `/auth/signup?callbackUrl=${encodeURIComponent(callbackUrl)}` : "/auth/signup";

  if (stage === "totp") {
    return (
      <AuthCard
        title="Verification code"
        subtitle={`Enter the 6-digit code from your authenticator app for ${email.trim()}.`}
      >
        {/* key forces a fresh mount on every visit to this stage, so the
            @starting-style entrance below actually fires — without it React
            would just diff props onto the credentials form’s DOM nodes.
            One curve for both directions (into 2FA, and "Back" out of it):
            this swap is the same jump either way, not an entrance/exit pair. */}
        <form key="totp" onSubmit={submitTotp} className="space-y-4 transition-[opacity,transform] starting:opacity-0 starting:translate-y-1 duration-200 ease-out" noValidate>
          <FormAlert>{error}</FormAlert>

          <AuthField
            id="totpCode"
            label="Verification code"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            maxLength={9}
            className="text-center font-mono text-lg tracking-[0.3em]"
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value)}
            autoFocus
            required
            hint="Lost your phone? You can use one of your backup codes instead."
          />
          <SubmitButton loading={loading} loadingText="Verifying…" disabled={!totpCode}>
            Verify and sign in
          </SubmitButton>
          <button
            type="button"
            onClick={backToCredentials}
            disabled={loading}
            className="w-full text-center text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            Back
          </button>
        </form>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Sign in"
      subtitle="Welcome back. Sign in to track orders, manage your wishlist and EMI plans."
      footer={
        <>
          New to D Chin Mart?{" "}
          <Link href={signupHref} className="font-semibold text-primary hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form key="credentials" onSubmit={submitCredentials} className="space-y-4 transition-[opacity,transform] starting:opacity-0 starting:translate-y-1 duration-200 ease-out" noValidate>
        {notice && !error && <FormAlert type="success">{notice}</FormAlert>}
        <FormAlert>
          {needsVerification ? (
            <>
              Your email isn&apos;t verified yet.{" "}
              <Link href={`/auth/otpverify?email=${encodeURIComponent(email.trim())}`} className="font-semibold underline">
                Verify it now
              </Link>
            </>
          ) : (
            error
          )}
        </FormAlert>

        <AuthField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <PasswordField
          id="password"
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          action={
            <Link href="/auth/forgot-password" className="text-sm font-medium text-primary hover:underline">
              Forgot password?
            </Link>
          }
        />
        <SubmitButton loading={loading} loadingText="Signing in…" disabled={googleLoading || !email || !password}>
          Sign in
        </SubmitButton>
      </form>

      <Divider />
      <GoogleButton loading={googleLoading} disabled={loading} onClick={google} />
    </AuthCard>
  );
}
