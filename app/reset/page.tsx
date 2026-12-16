import Link from "next/link";
import { passwordResetTokenValid } from "@/lib/auth";
import { resetPasswordAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";

export const dynamic = "force-dynamic";

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const valid = token ? await passwordResetTokenValid(token) : false;

  return (
    <main className="auth-shell">
      <div className="auth-inner auth-inner-sm">
        <Link className="brand auth-brand" href="/">
          <span className="brand-mark">RD</span>
          RupeeDesk
        </Link>

        <div className="card card-pad">
          {valid && token ? (
            <>
              <h1 className="serif auth-title">Choose a new password</h1>
              <p className="small muted" style={{ marginTop: 6 }}>
                This link works once. After saving you will sign in with the new password.
              </p>

              <ActionForm action={resetPasswordAction} submitLabel="Save password" className="stack" submitClassName="btn-primary">
                <input type="hidden" name="token" value={token} />
                <div style={{ marginTop: 14 }}>
                  <label className="label" htmlFor="password">
                    New password
                  </label>
                  <input
                    id="password"
                    name="password"
                    className="input"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="confirm">
                    Confirm new password
                  </label>
                  <input
                    id="confirm"
                    name="confirm"
                    className="input"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                  />
                </div>
              </ActionForm>
            </>
          ) : (
            <>
              <h1 className="serif auth-title">This link is invalid or expired</h1>
              <p className="small muted" style={{ marginTop: 8 }}>
                Reset links work once and expire after 30 minutes. Request a fresh one and it will arrive in a moment.
              </p>
              <p style={{ marginTop: 16 }}>
                <Link href="/forgot" className="btn btn-primary">
                  Request a new link
                </Link>
              </p>
            </>
          )}

          <p className="tiny muted" style={{ marginTop: 14 }}>
            <Link href="/login" style={{ textDecoration: "underline" }}>
              Back to sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
