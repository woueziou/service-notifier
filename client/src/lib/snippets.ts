/** Exemples d'intégration, fidèles au middleware d'authentification Go. */
const configured = import.meta.env.VITE_API_URL || "/api"
/** Adresse réelle de l'API : absolue telle quelle, relative au site sinon. */
export const API_BASE_EXAMPLE = /^https?:\/\//.test(configured) ? configured : `${window.location.origin}${configured}`

export const curlBearer = (apiKey = "nk_votre_cle") => `curl -X POST ${API_BASE_EXAMPLE}/v1/send \\
  -H "Authorization: Bearer ${apiKey}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "to": ["passager@example.com"],
    "subject": "Confirmation de réservation",
    "body": "<p>Votre réservation est confirmée.</p>"
  }'`

export const sendResponse = `HTTP/1.1 200 OK

{ "job_id": "6f1c2a9e-…", "status": "queued" }`

export const curlStatus = (apiKey = "nk_votre_cle") => `curl ${API_BASE_EXAMPLE}/v1/jobs/6f1c2a9e-… \\
  -H "Authorization: Bearer ${apiKey}"`

export const hmacNode = (consumerId = "<identifiant du service>") => `import { createHmac } from "node:crypto"

const consumerId = "${consumerId}"
const secret = process.env.NOTIFIER_HMAC_SECRET // nsk_…
const body = { to: ["passager@example.com"], subject: "…", body: "<p>…</p>" }

// Le serveur signe un JSON canonique : clés triées, sans espaces,
// et < > & échappés comme le fait encoding/json en Go.
const canonical = (v) =>
  Array.isArray(v)
    ? "[" + v.map(canonical).join(",") + "]"
    : v && typeof v === "object"
      ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canonical(v[k])).join(",") + "}"
      : typeof v === "string"
        ? JSON.stringify(v).replace(/[<>&\\u2028\\u2029]/g, (c) => "\\\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"))
        : JSON.stringify(v)

// Message signé : consumerId:timestamp:JSON canonique
const timestamp = Math.floor(Date.now() / 1000) // tolérance : 5 minutes
const signature = createHmac("sha256", secret)
  .update(consumerId + ":" + timestamp + ":" + canonical(body))
  .digest("hex")

await fetch("${API_BASE_EXAMPLE}/v1/send", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-Consumer-ID": consumerId,
    "X-Timestamp": String(timestamp),
    "X-Signature": signature,
  },
  body: JSON.stringify(body),
})`
