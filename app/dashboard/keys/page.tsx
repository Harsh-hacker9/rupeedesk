import { currentMerchant } from "@/lib/auth";
import { ActionForm } from "@/components/action-form";
import { createKeyAction } from "@/app/actions";

export const dynamic = "force-dynamic";

export default async function KeysPage() {
  const merchant = await currentMerchant();
  if (!merchant) return null;

  return (
    <div className="stack">
      <div className="card">
        <div className="panel-head">
          <h2>API keys</h2>
          <span className="tag">{merchant.apiKeyPrefix ? `${merchant.apiKeyPrefix}…` : "No key yet"}</span>
        </div>
        <div className="card-pad stack">
          <p className="small muted">
            The secret key authenticates your server when it creates orders or captures payments. Use it only on your
            backend — never in browser code.
          </p>

          {merchant.apiKeyPrefix ? null : (
            <div className="notice">
              <strong>No API key yet.</strong> Generate your first key below. It is shown once, so copy it
              somewhere safe — only a hash is stored on our side.
            </div>
          )}

          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
            <div>
              <h3 style={{ fontSize: 14.5 }}>Create a new key</h3>
              <p className="small muted" style={{ marginTop: 5 }}>
                Creating a key replaces the current one immediately. Anything using the old key stops working.
              </p>
              <ActionForm
                action={createKeyAction}
                submitLabel="Generate key"
                className="stack"
                confirm="This replaces your current API key. Continue?"
              >
                <div style={{ marginTop: 12 }}>
                  <label className="label" htmlFor="mode">
                    Key mode
                  </label>
                  <select id="mode" name="mode" className="select">
                    <option value="test">Test key</option>
                    <option value="live">Live key</option>
                  </select>
                </div>
              </ActionForm>
            </div>

            <div>
              <h3 style={{ fontSize: 14.5 }}>How to call the API</h3>
              <pre className="code" style={{ marginTop: 8 }}>
{`curl -X POST ${"<your-domain>"}/api/v1/orders \\
  -H "Authorization: Bearer ${merchant.apiKeyPrefix}…" \\
  -H "Content-Type: application/json" \\
  -d '{"amount": 570, "reference": "ORDER-1"}'`}
              </pre>
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="panel-head">
          <h3>What each key can do</h3>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Endpoint</th>
              <th>Purpose</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["POST /api/v1/orders", "Create a payment and get a checkout URL"],
              ["GET /api/v1/orders/{id}", "Read the live status of one payment"],
              ["POST /api/v1/orders/{id}/capture", "Confirm money received (PSP webhook / bank observer)"],
              ["POST /api/v1/orders/{id}/cancel", "Close an unpaid payment"],
              ["POST /api/v1/orders/{id}/refund", "Mark a paid payment refunded"],
              ["GET /api/v1/orders", "List recent payments for reconciliation"],
            ].map(([endpoint, purpose]) => (
              <tr key={endpoint}>
                <td className="mono small" data-label="Endpoint">
                  {endpoint}
                </td>
                <td className="small muted" data-label="Purpose">
                  {purpose}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
