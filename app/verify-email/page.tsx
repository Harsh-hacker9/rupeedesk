import Link from "next/link";
import { after } from "next/server";
import { currentMerchant, isEmailVerified, verifyEmailWithToken } from "@/lib/auth";
import { appUrl, sendWelcomeEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ token?: string }> };

/**
 * Landing page for the signup verification link. A valid token activates the
 * account once, and only then is the welcome email sent.
 */
export default async function VerifyEmailPage({ searchParams }: Props) {
  const { token } = await searchParams;
  const session = await currentMerchant();

  let verified: { name: string; email: string } | null = null;
  let alreadyVerified = false;

  if (typeof token === "string" && token) {
    const merchant = await verifyEmailWithToken(token);
    if (merchant) {
      verified = { name: merchant.name, email: merchant.email };
      const base = appUrl();
      // The welcome email is the reward for confirming: it is sent exactly once.
      after(async () => {
        await sendWelcomeEmail(merchant, base);
      });
    } else {
      alreadyVerified = Boolean(session && isEmailVerified(session));
    }
  } else {
    alreadyVerified = Boolean(session && isEmailVerified(session));
  }

  const ok = Boolean(verified) || alreadyVerified;
  const signedIn = Boolean(session);

  return (
    <main className="auth-shell">
      <div className="auth-inner">
        <Link className="brand auth-brand" href="/">
          <span className="brand-mark">RD</span>
          RupeeDesk
        </Link>

        <div className="card card-pad stack">
          {ok ? (
            <>
              <div className="auth-check" aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 26 26">
                  <path
                    d="M5 13.5l5.2 5.2L21 7.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <span className="tag tag-paid">Email verified</span>
              <h1 className="serif auth-title">
                {verified ? (
                  <>
                    You are all set, <span className="auth-strong">{verified.name}</span>
                  </>
                ) : (
                  "Your email is already verified"
                )}
              </h1>
              <p className="small muted">
                {verified
                  ? "Your account is active. The dashboard, API keys and payments are unlocked, and your welcome email is on its way."
                  : "This link has already been used. Sign in to continue to your dashboard."}
              </p>
              <div className="auth-actions">
                <Link className="btn btn-primary" href={signedIn ? "/dashboard" : "/login"}>
                  {signedIn ? "Open dashboard" : "Sign in"}
                </Link>
                <Link className="btn btn-ghost" href="/dashboard/docs">
                  Integration guide
                </Link>
              </div>
            </>
          ) : (
            <>
              <div className="auth-check auth-check-bad" aria-hidden="true">
                <svg width="24" height="24" viewBox="0 0 24 24">
                  <path d="M12 6v8" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
                  <circle cx="12" cy="18" r="1.5" fill="currentColor" />
                </svg>
              </div>
              <span className="tag tag-bad">Link invalid</span>
              <h1 className="serif auth-title">This verification link is invalid or expired</h1>
              <p className="small muted">
                Verification links work once and expire after 24 hours.
                {signedIn
                  ? " Open your dashboard to resend a fresh link from the verification screen."
                  : " Sign in and resend a fresh link from the verification screen."}
              </p>
              <div className="auth-actions">
                <Link className="btn btn-primary" href={signedIn ? "/dashboard" : "/login"}>
                  {signedIn ? "Go to dashboard" : "Sign in"}
                </Link>
                <Link className="btn btn-ghost" href="/register">
                  Create a new account
                </Link>
              </div>
            </>
          )}
        </div>

        <p className="tiny muted auth-note">
          Unverified accounts stay limited: no dashboard, no API access, no welcome email.
        </p>
      </div>
    </main>
  );
}
