#!/usr/bin/env bash
#
# Test the CloudMailin inbound webhook without waiting for a real email.
#
# It POSTs a realistic CloudMailin "JSON (Normalized)" payload (a sample
# contractor job email) to the /api/inbound route, exactly as CloudMailin would.
#
# Usage:
#   1. Run the app locally:  npm run dev
#   2. In .env.local set CLOUDMAILIN_WEBHOOK_SECRET (and the Supabase +
#      Anthropic keys), then restart `npm run dev`.
#   3. Run this script:
#        CLOUDMAILIN_WEBHOOK_SECRET=your-secret ./scripts/test-inbound.sh
#
#   Optional overrides:
#        URL=https://your-app.vercel.app ./scripts/test-inbound.sh   # target a deploy
#        MESSAGE_ID='<custom-id@example.com>' ./scripts/test-inbound.sh
#
# Tips:
#   - Run it twice with the same MESSAGE_ID: the second call should return
#     {"ok":true,"duplicate":true} and create nothing (de-duplication working).
#   - A 401 means the token doesn't match CLOUDMAILIN_WEBHOOK_SECRET.

set -euo pipefail

URL="${URL:-http://localhost:3000}"
SECRET="${CLOUDMAILIN_WEBHOOK_SECRET:-}"
# Unique-ish default id so repeat runs aren't treated as duplicates.
MESSAGE_ID="${MESSAGE_ID:-<job-$(date +%s)@contractor.example.com>}"

if [ -z "$SECRET" ]; then
  echo "ERROR: set CLOUDMAILIN_WEBHOOK_SECRET (same value as your .env.local)." >&2
  echo "  e.g. CLOUDMAILIN_WEBHOOK_SECRET=your-secret ./scripts/test-inbound.sh" >&2
  exit 1
fi

echo "POSTing sample job email to ${URL}/api/inbound  (message_id: ${MESSAGE_ID})"
echo

curl -sS -X POST \
  "${URL}/api/inbound?token=${SECRET}" \
  -H "Content-Type: application/json" \
  -d @- <<JSON
{
  "envelope": {
    "from": "jobs@energyfirst.example.com",
    "to": "thermowise@cloudmailin.net",
    "recipients": ["thermowise@cloudmailin.net"],
    "helo_domain": "mail.energyfirst.example.com",
    "remote_ip": "203.0.113.10"
  },
  "headers": {
    "return_path": "jobs@energyfirst.example.com",
    "date": "Thu, 16 Jul 2026 10:15:00 +0100",
    "from": "EnergyFirst Contracts <jobs@energyfirst.example.com>",
    "to": "ThermoWise <thermowise@cloudmailin.net>",
    "message_id": "${MESSAGE_ID}",
    "subject": "New insulation job — ref EF-2291, Tullamore"
  },
  "plain": "Hi,\n\nPlease schedule the following attic + walls job.\n\nOur ref: EF-2291\nHomeowner: Mary Kennedy\nPhone: 087 123 4567\nAddress: 14 Clara Road, Tullamore, Co. Offaly\nEircode: R35 XY72\nAttic: 55 sqm\nExternal walls: 90 sqm\n\nHomeowner prefers a morning appointment. Please confirm directly with her.\n\nThanks,\nEnergyFirst Contracts",
  "html": "<p>Hi,</p><p>Please schedule the following attic + walls job.</p><ul><li>Our ref: EF-2291</li><li>Homeowner: Mary Kennedy</li><li>Phone: 087 123 4567</li><li>Address: 14 Clara Road, Tullamore, Co. Offaly</li><li>Eircode: R35 XY72</li><li>Attic: 55 sqm</li><li>External walls: 90 sqm</li></ul><p>Homeowner prefers a morning appointment. Please confirm directly with her.</p><p>Thanks,<br>EnergyFirst Contracts</p>",
  "reply_plain": null,
  "attachments": [
    {
      "file_name": "EF-2291-survey.pdf",
      "content_type": "application/pdf",
      "size": 20482,
      "disposition": "attachment",
      "content": "JVBERi0xLjQKJeLjz9MKdGVzdA=="
    }
  ]
}
JSON

echo
echo
echo "Done. Expect {\"ok\":true,\"accepted\":true} on first run,"
echo "and {\"ok\":true,\"duplicate\":true} if you re-run with the same MESSAGE_ID."
