"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { loginAction, verifyMfaAction } from "@/actions/auth.actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const [step, setStep] = useState<"password" | "code">("password");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? "");
    startTransition(async () => {
      setError(null);
      const result =
        step === "password"
          ? await loginAction({ email: field("email"), password: field("password") })
          : await verifyMfaAction({ code: field("code") });
      if (!result.ok) {
        setError(result.error.message);
        if (result.error.code === "MFA_CHALLENGE_EXPIRED") setStep("password");
      } else if (result.data.mfaRequired) {
        setStep("code");
      } else {
        router.replace(nextPath);
      }
    });
  };

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-lg">
          <h1>{step === "password" ? "Sign in" : "Two-factor code"}</h1>
        </CardTitle>
        <CardDescription>
          {step === "password"
            ? "EFDA Import Permits Explorer"
            : "Enter the 6-digit code from your authenticator app."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* The key resets the inputs when the step changes. */}
        <form key={step} onSubmit={submit} className="space-y-4">
          {step === "password" ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" name="email" type="email" autoComplete="username" required autoFocus />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input id="password" name="password" type="password" autoComplete="current-password" required />
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="code">Code</Label>
              <Input
                id="code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                title="6 digits"
                required
                autoFocus
              />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending ? "Checking…" : step === "password" ? "Continue" : "Verify"}
          </Button>
          {step === "code" && (
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              onClick={() => {
                setError(null);
                setStep("password");
              }}
            >
              Back
            </Button>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
