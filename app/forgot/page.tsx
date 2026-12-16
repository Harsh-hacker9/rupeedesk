import Link from "next/link";
import { requestPasswordResetAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { emailConfigured } from "@/lib/email";

export const dynamic = "force-dynamic";

export default async function ForgotPage() {
  return (
    <main className="auth-shell">
      <div className="auth-inner auth-inner-sm">
        <Link className="brand auth-brand" href="/">
          <span className="brand-mark">RD</span>
          RupeeDesk
        </Link>
        <div className="card card-pad">
          <h1 className="serif auth-title">Reset your password</h1>
          <p className="small muted" style={{ marginTop: 6 }}>
            Enter your account email and we will send a single-use link that expires in 30 minutes.
          </p>

          <ActionForm
            action={requestPasswordResetAction}
            submitLabel="Send reset link"
            className="stack"
            submitClassName="btn-primary"
          >
            <div style={{ marginTop: 14 }}>
              <label className="label" htmlFor="email">
                Email
              </label>
              <input id="email" name="email" className="input" type="email" required autoComplete="username" />
            </div>
          </ActionForm>

          {emailConfigured() ? null : (
            <p className="tiny muted" style={{ marginTop: 14 }}>
              Email delivery is not configured on this deployment, so the link cannot be sent yet.
            </p>
          )}

          <p className="tiny muted" style={{ marginTop: 14 }}>
            Remembered it?{" "}
            <Link href="/login" style={{ textDecoration: "underline" }}>
              Back to sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
