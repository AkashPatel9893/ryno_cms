"use client";

import Image from "next/image";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoginBrand } from "@/features/auth/components/login-brand";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  changeAdminPassword,
  loginWithPassword,
  logoutAdmin,
} from "@/lib/cms/auth";

const signInSchema = z.object({
  email: z.string().trim().pipe(z.email("Enter your work email.")),
  password: z.string().min(1, "Enter your password."),
});
type SignInValues = z.infer<typeof signInSchema>;

const changeSchema = z
  .object({
    newPassword: z
      .string()
      .min(10, "Use at least 10 characters.")
      .max(128, "Use at most 128 characters."),
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, {
    path: ["confirm"],
    message: "The passwords don't match.",
  });
type ChangeValues = z.infer<typeof changeSchema>;

const SENSITIVE_QUERY_KEYS = [
  "email",
  "password",
  "phone",
  "code",
  "token",
  "access_token",
  "refresh_token",
];

/**
 * Admin sign-in with email and password. New and reset accounts get a temporary password, which
 * must be changed before anything else works (the backend answers PASSWORD_CHANGE_REQUIRED).
 */
export function LoginGate({
  onSignedIn,
  notice = "",
}: {
  onSignedIn: () => void;
  notice?: string;
}) {
  // Kept only in memory, to send as the current password when it must be changed.
  const [temporary, setTemporary] = useState<{
    email: string;
    password: string;
  } | null>(null);

  // Strip any credentials accidentally placed in URL query params while preserving other params & hash.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    let dirty = false;
    for (const key of SENSITIVE_QUERY_KEYS) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        dirty = true;
      }
    }
    if (dirty) {
      const search = url.searchParams.toString();
      const cleaned = `${url.pathname}${search ? `?${search}` : ""}${url.hash}`;
      window.history.replaceState(window.history.state, "", cleaned);
    }
  }, []);

  return (
    <div className="login-gate">
      <div className="login-shell">
        <LoginBrand />
        <section className="login-main" aria-labelledby="login-title">
          <div className="login-mobile-brand">
            <Image
              src="/ryno-logo.png"
              width={112}
              height={52}
              alt="Ryno mobility"
              preload
            />
            <span>Operations workspace</span>
          </div>
          <div className="login-form-wrap">
            {temporary ? (
              <ChangePasswordForm
                email={temporary.email}
                currentPassword={temporary.password}
                onDone={() => {
                  setTemporary(null);
                  onSignedIn();
                }}
                onCancel={() => {
                  void logoutAdmin(false);
                  setTemporary(null);
                }}
              />
            ) : (
              <SignInForm
                notice={notice}
                onSignedIn={onSignedIn}
                onMustChange={(email, password) =>
                  setTemporary({ email, password })
                }
              />
            )}
            <p className="login-access-note">
              <ShieldCheck size={15} aria-hidden="true" /> For authorized Ryno
              team members
            </p>
          </div>
          <div className="login-main-footer">
            <span>Ryno mobility</span>
            <span>Operations workspace</span>
          </div>
        </section>
      </div>
    </div>
  );
}

function Intro({ title, text }: { title: string; text: string }) {
  return (
    <div className="login-intro">
      <span className="login-intro-icon">
        <ShieldCheck size={20} strokeWidth={1.7} aria-hidden="true" />
      </span>
      <span className="login-eyebrow">RYNO OPERATIONS</span>
      <h1 id="login-title">{title}</h1>
      <p>{text}</p>
    </div>
  );
}

function SignInForm({
  notice,
  onSignedIn,
  onMustChange,
}: {
  notice: string;
  onSignedIn: () => void;
  onMustChange: (email: string, password: string) => void;
}) {
  const [serverError, setServerError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  async function submit({ email, password }: SignInValues) {
    setServerError("");
    try {
      const { mustChangePassword } = await loginWithPassword(
        email.trim(),
        password,
      );
      if (mustChangePassword) onMustChange(email.trim(), password);
      else onSignedIn();
    } catch (error) {
      setServerError(
        error instanceof Error ? error.message : "Sign in failed.",
      );
    }
  }

  return (
    <>
      <Intro
        title="Sign in"
        text="Welcome back. Sign in with your work email and password."
      />
      <form
        className="login-card"
        method="post"
        onSubmit={handleSubmit(submit)}
        noValidate
      >
        {notice && (
          <div className="inline-error" role="status">
            {notice}
          </div>
        )}
        <label>
          Work email
          <Input
            type="email"
            autoComplete="username"
            placeholder="name@company.com"
            {...register("email")}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "email-error" : undefined}
          />
        </label>
        {errors.email && (
          <div id="email-error" className="inline-error" role="alert">
            {errors.email.message}
          </div>
        )}
        <label>
          Password
          <Input
            type="password"
            autoComplete="current-password"
            placeholder="Your password"
            {...register("password")}
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? "password-error" : undefined}
          />
        </label>
        {errors.password && (
          <div id="password-error" className="inline-error" role="alert">
            {errors.password.message}
          </div>
        )}
        {serverError && (
          <div className="inline-error" role="alert">
            {serverError}
          </div>
        )}
        <Button type="submit" className="login-submit" disabled={isSubmitting}>
          {isSubmitting && <Spinner />}
          {isSubmitting ? "Please wait…" : "Sign in"}
          {!isSubmitting && <ArrowRight size={17} aria-hidden="true" />}
        </Button>
      </form>
    </>
  );
}

function ChangePasswordForm({
  email,
  currentPassword,
  onDone,
  onCancel,
}: {
  email: string;
  currentPassword: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [serverError, setServerError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ChangeValues>({
    resolver: zodResolver(changeSchema),
    defaultValues: { newPassword: "", confirm: "" },
  });

  async function submit({ newPassword }: ChangeValues) {
    setServerError("");
    try {
      await changeAdminPassword(currentPassword, newPassword);
      onDone();
    } catch (error) {
      setServerError(
        error instanceof Error
          ? error.message
          : "Could not change the password.",
      );
    }
  }

  return (
    <>
      <Intro
        title="Set a new password"
        text={`You signed in with a temporary password. Choose your own to continue (${email}).`}
      />
      <form
        className="login-card"
        method="post"
        onSubmit={handleSubmit(submit)}
        noValidate
      >
        <label>
          New password
          <Input
            type="password"
            autoComplete="new-password"
            placeholder="At least 10 characters"
            {...register("newPassword")}
            autoFocus
            aria-invalid={!!errors.newPassword}
            aria-describedby={errors.newPassword ? "new-error" : undefined}
          />
        </label>
        {errors.newPassword && (
          <div id="new-error" className="inline-error" role="alert">
            {errors.newPassword.message}
          </div>
        )}
        <label>
          Confirm new password
          <Input
            type="password"
            autoComplete="new-password"
            placeholder="Type it again"
            {...register("confirm")}
            aria-invalid={!!errors.confirm}
            aria-describedby={errors.confirm ? "confirm-error" : undefined}
          />
        </label>
        {errors.confirm && (
          <div id="confirm-error" className="inline-error" role="alert">
            {errors.confirm.message}
          </div>
        )}
        {serverError && (
          <div className="inline-error" role="alert">
            {serverError}
          </div>
        )}
        <Button type="submit" className="login-submit" disabled={isSubmitting}>
          {isSubmitting && <Spinner />}
          {isSubmitting ? "Please wait…" : "Save and continue"}
          {!isSubmitting && <ArrowRight size={17} aria-hidden="true" />}
        </Button>
        <button type="button" className="text-button" onClick={onCancel}>
          Back to sign in
        </button>
      </form>
    </>
  );
}
