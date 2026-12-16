import { currentMerchant, createObserverDevice } from "@/lib/auth";
import { json, readJson } from "@/lib/api";
import { baseUrl } from "@/lib/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/observer/keys — mints an alert key for the signed-in merchant.
 *
 * The key works for the two fallbacks that do not need the Android app:
 * email forwarding (`/api/observer/email?key=…`) and phone shortcuts
 * (`/api/observer/sms`). It is stored hashed and can be revoked from the
 * observer page like any other device.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);

  const merchant = await currentMerchant();
  if (!merchant) return json({ error: "unauthorized" }, 401);

  const body = await readJson(request);
  const name = String(body.name ?? "").trim() || "Alert key";
  const platform = String(body.platform ?? "email").trim().slice(0, 24) || "email";

  const { token, device } = await createObserverDevice(merchant.id as string, name, platform);

  return json({
    token,
    device: { id: device.id, name: device.name, platform: device.platform },
    endpoints: {
      email: `${baseUrl()}/api/observer/email?key=${token}`,
      sms: `${baseUrl()}/api/observer/sms`,
      addressTag: token,
    },
  });
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}
