import Link from "next/link";
import { redirect } from "next/navigation";
import { currentMerchant } from "@/lib/auth";
import { loginAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  const merchant = await currentMerchant();
  if (merchant) redirect("/dashboard");
  const { reset } = await searchParams;

  return (
    <main className="auth-shell">
      <div className="auth-inner auth-inner-sm">
        <Link className="brand auth-brand" href="/">
          <span className="brand-mark">RD</span>
          RupeeDesk
        </Link>
        <div className="card card-pad">
          <h1 className="serif auth-title">Merchant sign in</h1>
          <p className="small muted" style={{ marginTop: 6 }}>
            Manage payments, keys and webhooks.
          </p>

          <ActionForm action={loginAction} submitLabel="Sign in" className="stack" submitClassName="btn-primary">
            <div style={{ marginTop: 14 }}>
              <label className="label" htmlFor="email">
                Email
              </label>
              <input id="email" name="email" className="input" type="email" required autoComplete="username" />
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
                autoComplete="current-password"
              />
            </div>
          </ActionForm>

          {reset ? (
            <p className="notice small" style={{ marginTop: 12 }}>
              Password updated. Sign in with your new password.
            </p>
          ) : null}

          <p className="tiny muted" style={{ marginTop: 14 }}>
            New to RupeeDesk?{" "}
            <Link href="/register" style={{ textDecoration: "underline" }}>
              Create a merchant account
            </Link>
          </p>
          <p className="tiny muted" style={{ marginTop: 6 }}>
            <Link href="/forgot" style={{ textDecoration: "underline" }}>
              Forgot your password?
            </Link>
          </p>

        </div>
      </div>
    </main>
  );
}
