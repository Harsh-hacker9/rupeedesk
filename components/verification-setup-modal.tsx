"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Shown every time a merchant opens the dashboard while automatic verification
 * is not set up.
 *
 * "Skip" only closes it for this visit: nothing is persisted, so the next visit
 * asks again. That is deliberate — a merchant who never pairs a phone or an
 * email source keeps taking payments that can never confirm themselves, and a
 * dismissal that sticks would hide exactly that.
 *
 * The setup pages are exempt, otherwise the reminder would cover the very
 * instructions it points at.
 */
export function VerificationSetupModal() {
  const [mounted, setMounted] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const pathname = usePathname();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const onSetupPage = pathname?.startsWith("/dashboard/observer") ?? false;
  const open = mounted && !skipped && !onSetupPage;

  useEffect(() => setMounted(true), []);

  // A navigation inside the dashboard closes it for this visit.
  useEffect(() => {
    if (!open) return;

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSkipped(true);
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusables = panelRef.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])");
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    closeRef.current?.focus();

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open) return null;

  const overlay = (
    <div className="vsetup-layer">
      <button
        type="button"
        className="vsetup-backdrop"
        aria-label="Close reminder"
        tabIndex={-1}
        onClick={() => setSkipped(true)}
      />
      <div
        className="vsetup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vsetup-title"
        aria-describedby="vsetup-intro"
        tabIndex={-1}
        ref={panelRef}
      >
        <div className="vsetup-head">
          <span className="tag tag-wait">Setup incomplete</span>
          <button
            type="button"
            className="vsetup-close"
            aria-label="Skip for now"
            ref={closeRef}
            onClick={() => setSkipped(true)}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <h2 id="vsetup-title">Turn on automatic verification</h2>
        <p className="small muted" id="vsetup-intro">
          Right now no phone or email alert is connected, so every payment stays{" "}
          <strong>awaiting confirmation</strong> until you approve it by hand. Setup takes about two minutes.
        </p>

        <div className="vsetup-paths">
          <Link className="vsetup-path" href="/dashboard/observer/guide">
            <strong>Android phone</strong>
            <span>Bank SMS is on your own phone — install the observer app.</span>
          </Link>
          <Link className="vsetup-path" href="/dashboard/observer/guide#email">
            <strong>Email alerts</strong>
            <span>iPhone, no SMS, or the UPI belongs to a family member.</span>
          </Link>
        </div>

        <p className="notice small">
          <strong>Using a family member&apos;s UPI?</strong> Their bank sends the alerts to <em>their</em> phone, so set
          up the email path — the guide shows how to forward those alerts here.
        </p>

        <div className="vsetup-actions">
          <Link className="btn btn-primary" href="/dashboard/observer/guide">
            Open setup guide
          </Link>
          <Link className="btn btn-ghost" href="/dashboard/observer">
            Set up now
          </Link>
          <button type="button" className="vsetup-skip" onClick={() => setSkipped(true)}>
            Skip for now
          </button>
        </div>

        <p className="tiny muted">
          This reminder comes back every time you open the dashboard until verification is running.
        </p>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
