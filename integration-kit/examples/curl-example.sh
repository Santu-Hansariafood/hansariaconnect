#!/usr/bin/env sh
# cURL examples - run after: export HANSARIA_BASE_URL=... HANSARIA_API_KEY=...
# (or:  set -a; . ./.env; set +a )

set -eu

# 1) Check the connection (only the key is required).
curl -sS -H "Authorization: Bearer $HANSARIA_API_KEY" \
  "$HANSARIA_BASE_URL/api/v1/connection/test"
echo

# 2) Send one message to a registered user.
curl -sS -X POST "$HANSARIA_BASE_URL/api/v1/messages/send" \
  -H "Authorization: Bearer $HANSARIA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "toUserId": "9876543210",
    "text": "Your order #1234 has been shipped."
  }'
echo

# 3) Use a saved template by name with placeholder values.
curl -sS -X POST "$HANSARIA_BASE_URL/api/v1/messages/send" \
  -H "Authorization: Bearer $HANSARIA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "toUserId": "9876543210",
    "templateName": "Order shipped",
    "language": "en",
    "variables": { "name": "Asha", "orderId": "1234" }
  }'
echo
