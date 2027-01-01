# HansariaConnect Integration Kit

Copy-paste code that connects any other app to HansariaConnect over HTTPS.
Everything is driven by **three environment variables**, so an integration is
little more than: set `.env`, call one function.

This kit sends **in-app HansariaConnect messages** to users who are already
registered in the platform. It can also send a real **SMS** to a registered
user's mobile number. In-app messages are stored directly in the database.

Any message built from a **saved template must be pre-approved** by the owning
admin before the API will send it (see [Templates must be pre-approved](#templates-must-be-pre-approved)).

---

## What's in the kit

| File | Purpose |
| --- | --- |
| `.env.example` | The only values you must configure. |
| `hansaria-client.js` | Zero-dependency Node client (Node 18+). |
| `test-connection.js` | Verifies your key before you send anything. |
| `examples/node-example.js` | Node usage: check, send one, send many. |
| `examples/python-example.py` | Python usage. |
| `examples/php-example.php` | PHP usage. |
| `examples/curl-example.sh` | Raw cURL usage. |

---

## Quick start (5 minutes)

### 1. Create an API key

In the HansariaConnect admin: **Admin → API Keys → Create API key**.

- Bind it to a **sender** chat account (the account the messages come *from*).
- Give it a name and, optionally, an expiry.
- Copy the **secret** immediately — it is shown **only once**. This is the value
  that goes into `HANSARIA_API_KEY`. The key **ID** is *not* the secret.

Every **recipient** must already have a registered HansariaConnect account;
you send to their registered mobile number or their chat account ID.

### 2. Configure `.env`

Copy `.env.example` to `.env` in your other app and fill it in:

```env
HANSARIA_BASE_URL=https://hfconnect.in   # or http://localhost:4000 for local
HANSARIA_API_KEY=paste_your_api_key_secret_here
HANSARIA_SENDER_USER_ID=                 # empty if the key is already bound to a sender
```

| Variable | Required | Meaning |
| --- | --- | --- |
| `HANSARIA_BASE_URL` | yes | Your server root, no trailing slash. |
| `HANSARIA_API_KEY` | yes | The API key **secret**. |
| `HANSARIA_SENDER_USER_ID` | no | Sender chat account ID. Omit if the key is bound. |

### 3. Test the connection

```bash
node --env-file=.env test-connection.js
```

Success prints `Connection OK` with a per-step report. Failure prints the exact
reason (see the error table below) and exits non-zero.

### 4. Send a message

```js
import { createHansariaClient } from "./hansaria-client.js";

const client = createHansariaClient();      // reads the env vars

await client.sendMessage({
  to: "9876543210",                          // registered mobile or chat account id
  text: "Your order #1234 has been shipped.",
});
```

Other languages: run `examples/node-example.js`, `examples/python-example.py`,
`examples/php-example.php`, or `examples/curl-example.sh`.

---

## Sending to many recipients

`sendToMany` loops the **single** send endpoint so every message is written
straight to the database — there is no bulk job queue to poll:

```js
const result = await client.sendToMany(
  [
    { to: "9876543210", text: "Hi Asha, your order is on the way." },
    { to: "9876500000", text: "Hi Ravi, your order is on the way." },
  ],
  // shared fields merged into every recipient (e.g. a template):
  // { template: "Hi {{name}}, your order is on the way.", variables: {} }
);

console.log(result.sent.length, "sent", result.failed.length, "failed");
console.log(result.failed); // [{ to, error }] - nothing fails silently
```

Use this for per-recipient results and immediate persistence. For very large
batches, split into smaller chunks and retry only `result.failed`.

For carrier SMS, use `sendSmsToMany` with the mobile number from each
recipient's app record:

```js
const contacts = await loadRecipientsFromYourApp();
const result = await client.sendSmsToMany(
  contacts.map((contact) => ({
    to: contact.mobile,
    language: contact.language || "en",
    variables: { name: contact.name },
  })),
  { templateId: "YOUR_APPROVED_TEMPLATE_ID", adminId: "YOUR_WORKSPACE_ID" },
);

console.log(result.queued, "SMS queued");
console.log(result.statusUrl); // poll this for per-recipient results
```

Carrier SMS bulk requests accept up to 1000 registered recipients. The server
**queues** the job (HTTP `202`) and a background worker sends each message at
the SMS provider's pace, retrying failures — this keeps a large send from
timing out. Poll `result.statusUrl` (or `GET /api/v1/messages/bulk/{jobId}`)
until `status` is `completed`/`partial`/`failed` to read each recipient's
`sent`/`failed`/`skipped` result. An initial `queued` provider status is not a
delivery receipt. Provider charges may apply per SMS.

> **Bulk job retention:** both in-app and SMS bulk sends (`POST
> /api/v1/messages/bulk`) create a job you poll through `GET
> /api/v1/messages/bulk/{jobId}`. Those job records (status + per-recipient
> results) are auto-deleted 14 days after creation.

---

## Templates must be pre-approved

When you send using a **saved template** (`templateName` or `templateId`), the
template must be **approved** first. Unapproved templates are rejected with
`403`:

```json
{
  "success": false,
  "error": "Template \"order-shipped\" is not approved. Approve it in Admin > Templates before sending."
}
```

To approve a template, an admin opens **Admin → Templates**, finds the template,
and clicks **Approve** (the card shows an `Approved` badge once it is active).
New templates start **unapproved**, so approve them before wiring up an
integration. Inline templates (`template: "Hi {{name}}"`) do not require
approval — only saved templates do.

---

## Sending SMS

Send a real SMS to a registered user's mobile number with `sendSms`. The
recipient must already be a registered HansariaConnect user with a valid mobile
number on file:

```js
const recipient = await findRecipientForEvent(event); // Query your app's data.
if (!recipient?.mobile) throw new Error("Recipient has no mobile number");

const result = await client.sendSms({
  to: recipient.mobile,
  templateName: "otp-message",
  variables: { code: "4821" },
  language: "en",
});

console.log(result.message.to, result.message.id, result.message.status);
```

Pass the mobile number for the specific user who triggered the event; do not
hardcode a sample number in production.
SMS delivery is handled by the server's Twilio channel. If Twilio is not
configured on the server, the endpoint returns `503`.

---

## API reference

Base URL: `HANSARIA_BASE_URL`. Every request sends the header
`Authorization: Bearer <HANSARIA_API_KEY>`.

### `GET /api/v1/connection/test`

Verify the key. Optional query params deepen the check:
`templateName`, `templateId`, `senderPhoneNumber`, `adminId`.
Returns `{ success, message, checks, diagnostics }`.

### `POST /api/v1/messages/send`

Body fields:

| Field | Required | Notes |
| --- | --- | --- |
| `toUserId` | yes | Registered mobile number **or** chat account ID. |
| `text` | for text | Message text. |
| `fromUserId` | no | Sender account. Defaults to `HANSARIA_SENDER_USER_ID`; if the key is bound, it must match. |
| `template` | no | Inline template text with `{{placeholders}}`. |
| `templateName` / `templateId` | no | Use a pre-approved saved template instead of `text`. |
| `variables` | no | Values for the template placeholders. |
| `language` | no | e.g. `en`. Defaults to the recipient's language. |
| `type` | no | `text` (default), `image`, `video`, `voice`, `pdf`, `excel`, `link`, `file`. |
| `mediaUrl`, `fileName`, `fileSize` | no | For attachment types (`mediaUrl` must be HTTPS). |

Returns `201` with `{ success, message: { id, from, to, type, text, status, timestamp } }`.

### `POST /api/v1/messages/sms`

Send a real SMS through the server's Twilio channel. Body fields:

| Field | Required | Notes |
| --- | --- | --- |
| `toUserId` | yes | Registered mobile number **or** chat account ID. Must have a valid Indian mobile on file. |
| `text` | for text | SMS text, up to 1600 characters. |
| `templateName` / `templateId` | no | Use a pre-approved saved template instead of `text`. |
| `variables` | no | Values for the template placeholders. |
| `language` | no | e.g. `en`. Defaults to the recipient's language. |

Returns `201` with
`{ success, message: { id, type: "sms", from, to, text, template, status, timestamp } }`
where `id` is the Twilio SID and `status` is the Twilio delivery status.
Returns `503` if the server's SMS channel is not configured.

### `POST /api/v1/messages/bulk` with `deliveryChannel: "sms"`

Queue an explicit list of up to 1000 registered recipients for carrier SMS.
Each recipient uses `toUserId` (a registered mobile number or account ID),
optional `language`, and its own `variables` object. The request returns `202`
with a `statusUrl`; a background worker sends each SMS at the SMS provider's
pace and retries failures. Poll `statusUrl` for per-recipient `sent` / `failed`
/ `skipped` results. Do not pass `recipientScope`, `fromUserId`, or
`fromPhoneNumber` for SMS. Without `deliveryChannel: "sms"`, this endpoint
queues an in-app bulk job instead.

---

## Troubleshooting

| Status | Error | Fix |
| --- | --- | --- |
| 401 | `Missing or invalid authorization header` | Send `Authorization: Bearer <key>`. |
| 401 | `Invalid API key` | Wrong/old secret. Re-copy the key secret. |
| 401 | `API key has expired` | Create a new key or extend the expiry. |
| 403 | `API key does not have permission` | This key cannot send. Create a send-enabled key. |
| 400 | `A sender chat account ID is required...` | Bind a sender to the key, or pass `fromUserId`. |
| 403 | `fromUserId must match the sender bound to this API key` | Send from the bound sender or leave `fromUserId` out. |
| 404 | `Recipient account not found. Register this recipient once...` | The number/ID must belong to a registered user. |
| 404 | `No template named "..."...` | Check the template name, or pass `templateId`. |
| 403 | `Template "..." is not approved...` | Approve it in **Admin → Templates** before sending. |
| 400 | `This recipient has no valid registered Indian mobile number...` | The user has no usable mobile on file; SMS cannot be delivered. |
| 429 | `API rate limit exceeded` | Back off and retry after `retryAfter` seconds. |
| 503 | `SMS is not configured on the server...` | The server has no Twilio config. Use the in-app send endpoint or ask the server admin. |
| 503 | `API rate limiting is temporarily unavailable` | Retry shortly. |

Tip: run `test-connection.js` first — it reports the failing step
(`apiKey`, `request`, `sender`, `adminWorkspace`, `template`) so you do not have
to guess.

---

## Security checklist

- Keep `HANSARIA_API_KEY` on your **server only** — never in browser code,
  mobile bundles, logs, or source control.
- Store it in your host's secret manager / environment, not a committed file.
- Rotate or disable a key immediately if it is exposed (Admin → API Keys).
- The key can only send messages; it cannot read chats or manage accounts.

---

## Running the examples

This folder is a self-contained ES module (`package.json` with `"type": "module"`),
so you can run it in place or copy it anywhere:

```bash
# Node - uses the bundled scripts
npm test                 # same as: node --env-file=.env test-connection.js
npm run example          # same as: node --env-file=.env examples/node-example.js

# Node - direct
node --env-file=.env examples/node-example.js

# Python (pip install requests)
python -m dotenv run -- python examples/python-example.py

# PHP
php examples/php-example.php

# cURL
export HANSARIA_BASE_URL=https://hfconnect.in
export HANSARIA_API_KEY=your_key_secret
sh examples/curl-example.sh
```
