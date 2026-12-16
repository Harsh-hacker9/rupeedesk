import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { getOrder } from "@/lib/orders";
import { COLLECTIONS, kvGet } from "@/lib/store";
import type { Merchant } from "@/lib/types";
import { Checkout } from "./checkout";
import "./checkout.css";

export const dynamic = "force-dynamic";

export default async function PayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await getOrder(id);
  if (!order) notFound();

  const merchant = await kvGet<Merchant & { id: string }>(COLLECTIONS.merchants, order.merchantId);
  if (!merchant) notFound();

  // Generated here, on our own server: a third-party QR image host would be
  // blocked by the Content-Security-Policy and would leak the payment link.
  const qrSvg = await QRCode.toString(order.upiLink, {
    type: "svg",
    margin: 1,
    width: 420,
    errorCorrectionLevel: "M",
    color: { dark: "#14132b", light: "#ffffff" },
  }).catch(() => "");

  return (
    <main>
      <Checkout
        order={{
          id: order.id,
          amount: order.amount,
          reference: order.reference,
          description: order.description,
          status: order.status,
          // Older orders can predate the merchant's UPI setup — fall back to the
          // merchant's current details so the payee is never blank.
          upiId: order.upiId || merchant.upiId || "",
          upiName: order.upiName || merchant.upiName || "",
          upiLink: order.upiLink,
          expiresAt: order.expiresAt,
          customerName: order.customerName,
          redirectUrl: order.redirectUrl,
          paidAt: order.paidAt ?? "",
          utr: order.utr ?? "",
          qrSvg,
          payerVpa: order.payerVpa ?? "",
          payerApp: order.payerApp ?? "",
          capturedBy: order.capturedBy ?? "",
        }}
        merchant={{
          brandName: merchant.brandName,
          supportPhone: merchant.supportPhone,
          supportEmail: merchant.supportEmail,
        }}
      />
    </main>
  );
}
