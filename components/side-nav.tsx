"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/app/actions";

export type SideLink = { href: string; label: string; icon: string };

function Icon({ name }: { name: string }) {
  const common = { width: 17, height: 17, viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (name) {
    case "overview":
      return (
        <svg {...common}>
          <rect x="2.5" y="2.5" width="6" height="6" rx="1.6" />
          <rect x="11.5" y="2.5" width="6" height="6" rx="1.6" />
          <rect x="2.5" y="11.5" width="6" height="6" rx="1.6" />
          <rect x="11.5" y="11.5" width="6" height="6" rx="1.6" />
        </svg>
      );
    case "payments":
      return (
        <svg {...common}>
          <rect x="2" y="4.5" width="16" height="11" rx="2.4" />
          <path d="M2 8.5h16" />
          <path d="M5.5 12.5h3" />
        </svg>
      );
    case "observer":
      return (
        <svg {...common}>
          <rect x="5.5" y="2" width="9" height="16" rx="2.4" />
          <path d="M8.5 15.2h3" />
          <path d="M8 6.6a2.8 2.8 0 014 0" />
        </svg>
      );
    case "keys":
      return (
        <svg {...common}>
          <circle cx="7" cy="12.6" r="3.2" />
          <path d="M9.3 10.3L16 3.6" />
          <path d="M13.6 6l1.8 1.8" />
        </svg>
      );
    case "settings":
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="2.6" />
          <path d="M10 2.4v1.8M10 15.8v1.8M17.6 10h-1.8M4.2 10H2.4M15.4 4.6l-1.3 1.3M5.9 14.1l-1.3 1.3M15.4 15.4l-1.3-1.3M5.9 5.9L4.6 4.6" />
        </svg>
      );
    case "docs":
      return (
        <svg {...common}>
          <path d="M4 3.5h7l4 4v9a1 1 0 01-1 1H4a1 1 0 01-1-1v-12a1 1 0 011-1z" />
          <path d="M11 3.5v4h4" />
          <path d="M6.4 11h6M6.4 13.6h4" />
        </svg>
      );
    case "support":
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="7.4" />
          <path d="M8 8a2 2 0 113.2 1.7c-.7.5-1.2.9-1.2 1.8" />
          <circle cx="10" cy="14.1" r=".8" fill="currentColor" stroke="none" />
        </svg>
      );
    case "logout":
      return (
        <svg {...common}>
          <path d="M12.5 6V4.4A1.4 1.4 0 0011.1 3H4.4A1.4 1.4 0 003 4.4v11.2A1.4 1.4 0 004.4 17h6.7a1.4 1.4 0 001.4-1.4V14" />
          <path d="M8.5 10h8.5m0 0l-2.6-2.6M17 10l-2.6 2.6" />
        </svg>
      );
    default:
      return null;
  }
}

export function SideNav({
  links,
  merchant,
}: {
  links: SideLink[];
  merchant: { name: string; email: string; supportEmail?: string };
}) {
  const pathname = usePathname();
  const initials = merchant.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  function isActive(href: string) {
    if (href === "/dashboard") return pathname === "/dashboard";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <aside className="db-side">
      <Link className="db-logo" href="/dashboard">
        <span className="db-logo-mark">RD</span>
        <span>
          <span className="db-logo-name">RupeeDesk</span>
          <span className="db-logo-sub">Secure · Fast · Reliable</span>
        </span>
      </Link>

      <nav className="db-nav">
        {links.map((link) => (
          <Link key={link.href} className="db-link" href={link.href} data-active={isActive(link.href)}>
            <Icon name={link.icon} />
            <span>{link.label}</span>
          </Link>
        ))}
      </nav>

      <div className="db-side-foot">
        {merchant.supportEmail ? (
          <a className="db-link" href={`mailto:${merchant.supportEmail}`}>
            <Icon name="support" />
            <span>Support</span>
          </a>
        ) : null}

        <form action={logoutAction}>
          <button className="db-link db-link-btn" type="submit">
            <Icon name="logout" />
            <span>Sign out</span>
          </button>
        </form>

        <div className="db-user">
          <span className="db-avatar">{initials || "RD"}</span>
          <span className="db-user-text">
            <strong>{merchant.name}</strong>
            <small>{merchant.email}</small>
          </span>
        </div>

        <div className="db-promo">
          <span className="db-promo-shield" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M10 2.2l6.2 2.4v5.1c0 3.7-2.5 6.7-6.2 8-3.7-1.3-6.2-4.3-6.2-8V4.6z" />
              <path d="M7.1 9.8l2 2 3.8-3.9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <strong>Your Payments Our Priority</strong>
          <small>100% Secure &amp; Trusted</small>
        </div>
      </div>
    </aside>
  );
}
