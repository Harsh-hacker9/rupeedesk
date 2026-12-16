import Link from "next/link";
import { redirect } from "next/navigation";
import { currentMerchant, isEmailVerified, listObserverDevices } from "@/lib/auth";
import { logoutAction, resendVerificationAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { NavMenu } from "@/components/nav-menu";
import { SideNav } from "@/components/side-nav";
import { storeMode } from "@/lib/store";
import { maybeSyncMailbox } from "@/lib/mailbox";
import { VerificationSetupModal } from "@/components/verification-setup-modal";
import { after } from "next/server";
import type { Merchant } from "@/lib/types";
import "./dashboard.css";

export const dynamic = "force-dynamic";

const LINKS = [
  { href: "/dashboard", label: "Dashboard", icon: "overview" },
  { href: "/dashboard/orders", label: "Payments", icon: "payments" },
  { href: "/dashboard/observer", label: "Observer App", icon: "observer" },
  { href: "/dashboard/keys", label: "API Keys", icon: "keys" },
  { href: "/dashboard/settings", label: "Settings", icon: "settings" },
  { href: "/dashboard/docs", label: "Documentation", icon: "docs" },
];

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const merchant = await currentMerchant();
  if (!merchant) redirect("/login");

  // An unconfirmed address gets nothing but the verification gate: no orders,
  // no keys, no settings. The API is blocked the same way.
  if (!isEmailVerified(merchant)) return <VerificationGate merchant={merchant as Merchant} />;

  const store = storeMode();
  // Any dashboard page is a chance to pull newly arrived credit-alert emails.
  after(() => maybeSyncMailbox(merchant.id as string));
  // No paired phone / email key yet: remind the merchant on every visit.
  const observerDevices = await listObserverDevices(merchant.id as string);
  const initials = merchant.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return (
    <div className="db-shell">
      <SideNav
        links={LINKS}
        merchant={{ name: merchant.name, email: merchant.email, supportEmail: merchant.supportEmail }}
      />

      <div className="db-main">
        <header className="db-top">
          <Link className="db-top-brand" href="/dashboard">
            <span className="db-logo-mark">RD</span>
            <span>RupeeDesk</span>
          </Link>

          <form className="db-search" action="/dashboard/orders">
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <circle cx="8.6" cy="8.6" r="5.6" />
              <path d="M12.8 12.8L17 17" strokeLinecap="round" />
            </svg>
            <input name="q" placeholder="Search transactions..." aria-label="Search payments" />
          </form>

          <Link className="db-icon-btn" href="/dashboard/observer" aria-label="Verification alerts">
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M6 8.4a4 4 0 118 0c0 3 1.2 4.2 1.8 4.9H4.2c.6-.7 1.8-1.9 1.8-4.9z" strokeLinejoin="round" />
              <path d="M8.4 15.6a1.8 1.8 0 003.2 0" strokeLinecap="round" />
            </svg>
            <span className="db-icon-dot" aria-hidden="true" />
          </Link>

          <Link className="db-userchip" href="/dashboard/settings">
            <span className="db-avatar db-avatar-sm">{initials || "RD"}</span>
            <span className="db-userchip-name">{merchant.name}</span>
          </Link>

          <NavMenu links={LINKS} signOut />
        </header>

        <div className="db-body">
          {store.mode === "local" ? (
            <div className="notice" style={{ marginBottom: 14 }}>
              <strong>Storage is local.</strong> {store.error ?? "No hosted database is reachable."} Orders are kept in
              <code className="mono"> data/youpi.json</code> on this server. Publish the Firestore rules (see Settings →
              Database) to persist on Vercel.
            </div>
          ) : null}

          {children}
        </div>
      </div>

      {observerDevices.length === 0 ? <VerificationSetupModal /> : null}
    </div>
  );
}

function VerificationGate({ merchant }: { merchant: Merchant }) {
  return (
    <div className="db-gate">
      <div className="auth-inner">
        <div className="card card-pad stack">
          <span className="tag tag-wait">Email not verified</span>
          <h1 className="serif auth-title">Confirm your email to activate the dashboard</h1>
          <p className="small muted">
            We sent a verification link to <span className="mono">{merchant.email}</span>. Open it to unlock your
            dashboard, API keys and payments. The link is single-use and expires in 24 hours.
          </p>
          <p className="small muted">
            An unverified account cannot create orders through the API — requests are rejected with{" "}
            <span className="mono">email_not_verified</span> until the address is confirmed.
          </p>
          <ActionForm
            action={resendVerificationAction}
            submitLabel="Resend verification email"
            variant="primary"
            submitClassName="btn-block"
          >
            <p className="tiny muted">
              Nothing arrived? Check spam, then resend. Signed up with a typo? Sign out and register again.
            </p>
          </ActionForm>

          <div className="hairline" />
          <div className="spread" style={{ gap: 8 }}>
            <span className="tiny muted">Signed in as {merchant.email}</span>
            <form action={logoutAction}>
              <button className="btn btn-ghost btn-sm" type="submit">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
