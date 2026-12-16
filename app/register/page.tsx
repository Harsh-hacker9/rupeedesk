import Link from "next/link";
import { redirect } from "next/navigation";
import { currentMerchant } from "@/lib/auth";
import { registerAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const merchant = await currentMerchant();
  if (merchant) redirect("/dashboard");

  return (
    <main className="auth-shell">
      <div className="auth-inner">
        <Link className="brand auth-brand" href="/">
          <span className="brand-mark">RD</span>
          RupeeDesk
        </Link>

        <div className="card card-pad">
          <h1 className="serif auth-title">Create your merchant account</h1>
          <p className="small muted" style={{ marginTop: 6 }}>
            Get your own dashboard, API keys and hosted checkout. Payments go straight to your UPI ID.
          </p>

          <ActionForm action={registerAction} submitLabel="Create account" className="stack" submitClassName="btn-primary">
            <div style={{ marginTop: 14 }}>
              <label className="label" htmlFor="name">
                Business or your name
              </label>
              <input id="name" name="name" className="input" required maxLength={120} autoComplete="organization" />
            </div>

            <div>
              <label className="label" htmlFor="email">
                Email
              </label>
              <input id="email" name="email" className="input" type="email" required autoComplete="username" />
              <p className="tiny muted" style={{ marginTop: 6 }}>
                We send a verification link here. Until it is opened, the dashboard and API stay locked.
              </p>
            </div>

            <div>
              <label className="label" htmlFor="upiId">
                Your UPI ID (payments are collected here)
              </label>
              <input
                id="upiId"
                name="upiId"
                className="input mono"
                required
                placeholder="yourname@okhdfcbank"
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            <div>
              <label className="label" htmlFor="upiName">
                Name on the UPI account <span className="muted">(optional)</span>
              </label>
              <input id="upiName" name="upiName" className="input" maxLength={120} autoComplete="name" />
            </div>

            <div>
              <label className="label" htmlFor="password">
                Password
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
              <p className="tiny muted" style={{ marginTop: 6 }}>
                At least 8 characters. Stored only as a salted scrypt hash.
              </p>
            </div>

            <div>
              <label className="label" htmlFor="confirm">
                Confirm password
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

          <p className="tiny muted" style={{ marginTop: 14 }}>
            Already registered?{" "}
            <Link href="/login" style={{ textDecoration: "underline" }}>
              Sign in
            </Link>
          </p>
        </div>

        <p className="tiny muted auth-note">
          RupeeDesk never holds your money. Customers pay your UPI ID directly; we record and verify the payment.
        </p>
      </div>
    </main>
  );
}
