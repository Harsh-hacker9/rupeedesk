const MAP: Record<string, { label: string; cls: string }> = {
  created: { label: "Awaiting payment", cls: "pill pill-wait" },
  awaiting_confirmation: { label: "Awaiting confirmation", cls: "pill pill-wait" },
  paid: { label: "Paid", cls: "pill pill-paid" },
  refunded: { label: "Refunded", cls: "pill pill-bad" },
  cancelled: { label: "Cancelled", cls: "pill pill-bad" },
  expired: { label: "Expired", cls: "pill pill-bad" },
  failed: { label: "Failed", cls: "pill pill-bad" },
};

export function StatusTag({ status }: { status: string }) {
  const item = MAP[status] ?? { label: status, cls: "pill pill-new" };
  return <span className={item.cls}>{item.label}</span>;
}
