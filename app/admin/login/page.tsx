"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound, Loader2, Mail, ShieldCheck } from "lucide-react";

const subscribeToHost = () => () => {};
const getSuperSubdomainSnapshot = () => /^super\./i.test(window.location.host);
const getServerSuperSubdomainSnapshot = () => false;

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeRequested, setCodeRequested] = useState(false);
  const [loading, setLoading] = useState<"request" | "verify" | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const isSuperSubdomain = useSyncExternalStore(
    subscribeToHost,
    getSuperSubdomainSnapshot,
    getServerSuperSubdomainSnapshot,
  );

  useEffect(() => {
    const isSuperPortal = /^super\./i.test(window.location.host);
    const checkExistingSession = async () => {
      try {
        const response = await fetch("/api/admin/me", { cache: "no-store" });
        if (response.ok) {
          const data = await response.json();
          if (
            data.success &&
            (!isSuperPortal || data.admin?.isSuperAdmin === true)
          ) {
            router.replace("/admin");
          }
        }
      } catch {
        setError("Could not check the current sign-in session.");
      }
    };

    void checkExistingSession();
  }, [router]);

  const requestCode = async () => {
    setError("");
    setStatus("");
    setLoading("request");
    try {
      const response = await fetch("/api/admin/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const result = (await response.json().catch(() => null)) as {
        success?: boolean;
        error?: string;
        message?: string;
      } | null;
      if (!response.ok || !result?.success) {
        throw new Error(result?.error || "Could not request a sign-in code.");
      }
      setCodeRequested(true);
      setStatus(
        result.message ||
          "If this email belongs to an eligible admin account, a sign-in code has been sent.",
      );
    } catch (cause: unknown) {
      setError(
        cause instanceof Error ? cause.message : "Could not request a sign-in code.",
      );
    } finally {
      setLoading(null);
    }
  };

  const verifyCode = async () => {
    setError("");
    setStatus("");
    setLoading("verify");
    try {
      const response = await fetch("/api/admin/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), code }),
      });
      const result = (await response.json().catch(() => null)) as {
        success?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !result?.success) {
        throw new Error(result?.error || "Could not verify the sign-in code.");
      }
      router.replace("/admin");
    } catch (cause: unknown) {
      setError(
        cause instanceof Error ? cause.message : "Could not verify the sign-in code.",
      );
    } finally {
      setLoading(null);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (codeRequested) {
      void verifyCode();
    } else {
      void requestCode();
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-100 px-4 dark:from-neutral-950 dark:via-slate-900 dark:to-slate-900">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-0 top-0 h-96 w-96 -translate-x-1/2 -translate-y-1/2 transform rounded-full bg-gradient-to-br from-emerald-400/20 to-transparent blur-3xl" />
        <div className="absolute bottom-0 right-0 h-[28rem] w-[28rem] translate-x-1/3 translate-y-1/3 transform rounded-full bg-gradient-to-tr from-blue-500/20 to-transparent blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-md">
        <div className="rounded-3xl border border-white/60 bg-white/90 p-8 shadow-2xl backdrop-blur-2xl dark:border-slate-700 dark:bg-slate-900/90 sm:p-10">
          <div className="mb-8 text-center">
            <div className="mb-4 flex justify-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-blue-600 shadow-lg">
                <ShieldCheck className="h-8 w-8 text-white" />
              </div>
            </div>
            <h1 className="bg-gradient-to-r from-blue-700 via-emerald-600 to-amber-500 bg-clip-text text-2xl font-extrabold tracking-tight text-transparent">
              HansariaConnect
            </h1>
            <p className="mt-2 text-lg font-semibold text-slate-700 dark:text-slate-200">
              {isSuperSubdomain ? "Super Admin Portal" : "Admin Portal"}
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Sign in with a one-time code sent to your registered email
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-100 bg-red-50 p-3 text-sm font-medium text-red-700 dark:border-red-800 dark:bg-red-900/25 dark:text-red-300"
            >
              {error}
            </div>
          )}
          {status && (
            <p
              aria-live="polite"
              className="mb-5 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-900/25 dark:text-emerald-200"
            >
              {status}
            </p>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <label
                htmlFor="admin-login-email"
                className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                <Mail className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                Registered admin email
              </label>
              <input
                id="admin-login-email"
                type="email"
                autoComplete="email"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 transition-all focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-800"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="admin@company.com"
                maxLength={254}
                required
                disabled={codeRequested || loading !== null}
              />
            </div>

            {codeRequested && (
              <div className="space-y-2">
                <label
                  htmlFor="admin-login-code"
                  className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200"
                >
                  <KeyRound className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  Six-digit email code
                </label>
                <input
                  id="admin-login-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 tracking-[0.3em] transition-all focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800"
                  value={code}
                  onChange={(event) =>
                    setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  placeholder="000000"
                  required
                />
              </div>
            )}

            <button
              type="submit"
              disabled={
                loading !== null ||
                (codeRequested ? code.length !== 6 : !email.trim())
              }
              className="w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-blue-600 py-3.5 font-semibold text-white shadow-lg transition-all hover:from-emerald-600 hover:to-blue-700 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  {loading === "request" ? "Sending code..." : "Verifying..."}
                </span>
              ) : codeRequested ? (
                "Verify code and sign in"
              ) : (
                "Send sign-in code"
              )}
            </button>
          </form>

          {codeRequested && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <button
                type="button"
                onClick={() => {
                  setCodeRequested(false);
                  setCode("");
                  setError("");
                  setStatus("");
                }}
                disabled={loading !== null}
                className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" />
                Change email
              </button>
              <button
                type="button"
                onClick={() => void requestCode()}
                disabled={loading !== null}
                className="font-semibold text-emerald-700 hover:text-emerald-800 disabled:opacity-50 dark:text-emerald-300"
              >
                Resend code
              </button>
            </div>
          )}

          <div className="mt-8 border-t border-slate-100 pt-6 text-center dark:border-slate-800">
            <p className="text-xs text-slate-400 dark:text-slate-500">
              {isSuperSubdomain
                ? "The super-admin portal requires a super-admin account and its registered email."
                : "Use the registered email address for your admin account."}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
