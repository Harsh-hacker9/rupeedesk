import { listObserverDevices } from "./auth";
import { sendObserverQuietEmail } from "./email";
import { listObservations } from "./observer";
import { COLLECTIONS, kvList, kvSet } from "./store";
import type { Merchant } from "./types";

/**
 * Observer health.
 *
 * The whole product promise is "payments verify themselves", and that promise
 * lives on one phone. A revoked SMS permission, an app killed by battery
 * optimisation or a phone swap stops verification silently: orders keep getting
 * created, nothing gets confirmed, and the merchant only finds out when a
 * customer complains. This module turns "no alerts" into a visible state and a
 * single daily email.
 */

type MerchantRow = Merchant & { id: string };

/** Hours without any alert after which verification counts as quiet. */
export const QUIET_AFTER_HOURS = Number(process.env.OBSERVER_QUIET_HOURS ?? 24);
const NOTIFY_COOLDOWN_HOURS = 24;

export type HealthState = "healthy" | "quiet" | "idle" | "no_device";

export interface ObserverHealth {
  state: HealthState;
  headline: string;
  detail: string;
  lastAlertAt: string | null;
  lastSeenAt: string | null;
  hoursSinceAlert: number | null;
  deviceCount: number;
  /** True when the merchant has been told about this quiet spell already. */
  notifiedAt: string | null;
}

function hoursSince(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.round((Date.now() - t) / 36_000) / 100);
}

export async function observerHealth(
  merchant: MerchantRow,
  opts: { quietHours?: number } = {}
): Promise<ObserverHealth> {
  const quietAfter = opts.quietHours ?? QUIET_AFTER_HOURS;
  const [devices, alerts] = await Promise.all([
    listObserverDevices(merchant.id),
    listObservations(merchant.id, 50),
  ]);

  const lastAlertAt = alerts
    .map((a) => String(a.createdAt ?? ""))
    .filter(Boolean)
    .sort()
    .at(-1) ?? null;

  const lastSeenAt = devices
    .map((d) => String(d.lastSeenAt ?? ""))
    .filter(Boolean)
    .sort()
    .at(-1) ?? null;

  const hours = hoursSince(lastAlertAt);
  const notifiedAt = (merchant as MerchantRow & { observerHealthNotifiedAt?: string })
    .observerHealthNotifiedAt ?? null;

  if (devices.length === 0) {
    return {
      state: "no_device",
      headline: "No device connected",
      detail: "Verification cannot run until a phone, iPhone shortcut or email forwarder key is added.",
      lastAlertAt,
      lastSeenAt,
      hoursSinceAlert: hours,
      deviceCount: 0,
      notifiedAt,
    };
  }

  if (!lastAlertAt) {
    return {
      state: "idle",
      headline: "Waiting for the first alert",
      detail:
        "The device is paired but no bank alert has arrived yet. Send a test alert from the app, then take one real payment.",
      lastAlertAt,
      lastSeenAt,
      hoursSinceAlert: null,
      deviceCount: devices.length,
      notifiedAt,
    };
  }

  if (hours !== null && hours >= quietAfter) {
    return {
      state: "quiet",
      headline: `Quiet for ${Math.round(hours)} hours`,
      detail:
        "No payment alert has reached the server for a day. Verification may be switched off on the phone — check SMS permission, notification access and that the app is still signed in.",
      lastAlertAt,
      lastSeenAt,
      hoursSinceAlert: hours,
      deviceCount: devices.length,
      notifiedAt,
    };
  }

  return {
    state: "healthy",
    headline: "Verification is running",
    detail:
      hours === null
        ? "Alerts are arriving."
        : `Last alert ${Math.round(hours)}h ago. Nothing to do.`,
    lastAlertAt,
    lastSeenAt,
    hoursSinceAlert: hours,
    deviceCount: devices.length,
    notifiedAt,
  };
}

/**
 * Emails the merchant once per quiet spell (max one mail per 24h). Safe to call
 * from a page load and from the cron route; it re-checks state every time.
 */
export async function checkObserverHealth(
  merchant: MerchantRow,
  opts: { dryRun?: boolean; quietHours?: number; force?: boolean } = {}
): Promise<{ health: ObserverHealth; emailed: boolean; skipped?: string }> {
  const health = await observerHealth(merchant, { quietHours: opts.quietHours });

  if (health.state !== "quiet") {
    // Recovery clears the marker so the next quiet spell notifies again.
    if (health.notifiedAt) {
      await kvSet(COLLECTIONS.merchants, merchant.id, { ...merchant, observerHealthNotifiedAt: "" });
    }
    return { health, emailed: false, skipped: health.state };
  }

  if (health.notifiedAt && !opts.force) {
    const since = hoursSince(health.notifiedAt) ?? 0;
    if (since < NOTIFY_COOLDOWN_HOURS) {
      return { health, emailed: false, skipped: "cooldown" };
    }
  }

  if (opts.dryRun) return { health, emailed: false, skipped: "dry_run" };

  const devices = await listObserverDevices(merchant.id);
  const result = await sendObserverQuietEmail(merchant, {
    hoursQuiet: health.hoursSinceAlert ?? QUIET_AFTER_HOURS,
    lastAlertAt: health.lastAlertAt,
    devices: devices.map((d) => ({ name: d.name, platform: d.platform, lastSeenAt: d.lastSeenAt })),
  });

  if (result.ok) {
    await kvSet(COLLECTIONS.merchants, merchant.id, {
      ...merchant,
      observerHealthNotifiedAt: new Date().toISOString(),
    });
  }

  return { health, emailed: result.ok, skipped: result.ok ? undefined : result.error };
}

/** All merchants, used by the daily cron route. */
export async function allMerchants(): Promise<MerchantRow[]> {
  return kvList<MerchantRow>(COLLECTIONS.merchants);
}
