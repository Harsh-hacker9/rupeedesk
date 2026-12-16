"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";

export type FormState = { ok: boolean; message: string } | null;
export type FormAction = (state: FormState, formData: FormData) => Promise<FormState>;

function Submit({
  label,
  className,
  variant = "primary",
  confirm,
}: {
  label: string;
  className?: string;
  variant?: "primary" | "ghost" | "ink" | "danger";
  confirm?: string;
}) {
  const { pending } = useFormStatus();
  const classes = {
    primary: "btn btn-primary",
    ghost: "btn btn-ghost",
    ink: "btn btn-ink",
    danger: "btn btn-danger",
  }[variant];

  return (
    <button
      type="submit"
      className={`${classes} ${className ?? ""}`}
      disabled={pending}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {pending ? "Working…" : label}
    </button>
  );
}

export function ActionForm({
  action,
  children,
  submitLabel,
  variant = "primary",
  className,
  submitClassName,
  confirm,
  resetOnSuccess,
}: {
  action: FormAction;
  children?: React.ReactNode;
  submitLabel: string;
  variant?: "primary" | "ghost" | "ink" | "danger";
  className?: string;
  submitClassName?: string;
  confirm?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form ref={ref} action={formAction} className={className}>
      {children}
      {state ? (
        <p
          className={state.ok ? "notice small" : "notice notice-bad small"}
          style={{ marginTop: 10, whiteSpace: "pre-wrap", wordBreak: "break-all" }}
        >
          {state.message}
        </p>
      ) : null}
      <div style={{ marginTop: 12 }}>
        <Submit label={submitLabel} className={submitClassName} variant={variant} confirm={confirm} />
      </div>
    </form>
  );
}

export function QuickForm({
  action,
  label,
  fields,
  variant = "ghost",
  confirm,
  className,
}: {
  action: FormAction;
  label: string;
  fields: Record<string, string | number>;
  variant?: "primary" | "ghost" | "ink" | "danger";
  confirm?: string;
  className?: string;
}) {
  const [state, formAction] = useActionState(action, null);

  return (
    <form action={formAction} className={className}>
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <Submit label={label} variant={variant} confirm={confirm} className="btn-sm" />
      {state ? (
        <p className={state.ok ? "tiny muted" : "tiny"} style={{ marginTop: 6, color: state.ok ? undefined : "var(--danger)" }}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
