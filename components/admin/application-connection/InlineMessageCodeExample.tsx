"use client";

import { useState } from "react";
import { Copy, Eye, EyeOff } from "lucide-react";
import { getTemplateVariableNames } from "@/lib/messageTemplates";

type CodeLanguage = "curl" | "JavaScript" | "Python" | "PHP";
type SendMode = "single" | "bulk";

const LANGUAGES: CodeLanguage[] = ["curl", "JavaScript", "Python", "PHP"];
const SEND_ENDPOINT = "https://hfconnect.in/api/v1/messages/send";
const BULK_ENDPOINT = "https://hfconnect.in/api/v1/messages/bulk";
const HTML_FORM_EXAMPLE = `<form id="hfconnect-form">
  <label>
    Message text (saved template optional)
    <textarea name="text" required>Rate for {{commodity}}: {{rate}}</textarea>
  </label>
  <label>
    Shared template values as JSON
    <textarea name="variables">{"commodity":"MAIZE","rate":"2350"}</textarea>
  </label>
  <button type="submit">Queue messages</button>
  <output id="hfconnect-result"></output>
</form>
<script>
document.querySelector("#hfconnect-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const resultElement = document.querySelector("#hfconnect-result");

  try {
    const response = await fetch("/api/hfconnect/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: form.elements.text.value,
        variables: JSON.parse(form.elements.variables.value || "{}")
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not send messages");
    resultElement.textContent =
      "Sent " + (result.sent || 0) + " opted-in workspace users; " +
      (result.failed || 0) + " failed; " + (result.skipped || 0) + " skipped.";
  } catch (error) {
    resultElement.textContent = error.message;
  }
});
</script>`;
const EXPRESS_BULK_HANDLER_EXAMPLE = `// Mount this on your app server, behind your app's authentication and CSRF protection.
// Bind the sender to the API key in HFConnect Admin, and keep the key server-side.
app.use(express.json({ limit: "32kb" }));

app.post("/api/hfconnect/bulk", requireAuthenticatedUser, async (req, res, next) => {
  try {
    const { text, variables = {} } = req.body;
    if (typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Message text is required" });
    }
    if (!variables || typeof variables !== "object" || Array.isArray(variables)) {
      return res.status(400).json({ error: "Variables must be a JSON object" });
    }
    const response = await fetch("${BULK_ENDPOINT}", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.HFCONNECT_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        text,
        recipientScope: "workspace",
        variables
      })
    });
    const result = await response.json();
    return res.status(response.status).json(result);
  } catch (error) {
    return next(error);
  }
});`;

const phpString = (value: string) =>
  `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
const shellString = (value: string) =>
  `'${value.replace(/'/g, "'\\''")}'`;

export default function InlineMessageCodeExample({
  isPlatformAdmin,
}: {
  isPlatformAdmin: boolean;
}) {
  const [message, setMessage] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [senderUserId, setSenderUserId] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [language, setLanguage] = useState<CodeLanguage>("JavaScript");
  const [mode, setMode] = useState<SendMode>("single");
  const [copyStatus, setCopyStatus] = useState("");

  const apiKeyForEnvironment = apiKey.trim() || "YOUR_API_KEY";
  const senderId = senderUserId.trim();
  const settings = `HANSARIA_API_KEY=${apiKeyForEnvironment}
${senderId ? `HANSARIA_SENDER_USER_ID=${senderId}\n` : ""}# Keep these values in your other app's server environment`;
  const messageJson = JSON.stringify(message || "Your message text");
  const messagePhp = phpString(message || "Your message text");
  const senderField = senderId ? { fromUserId: senderId } : {};
  const variableNames = getTemplateVariableNames(message);
  const javascriptVariables = variableNames
    .map(
      (name) =>
        `        ${JSON.stringify(name)}: contact[${JSON.stringify(name)}],`,
    )
    .join("\n");
  const pythonVariables = variableNames
    .map(
      (name) =>
        `            ${JSON.stringify(name)}: contact[${JSON.stringify(name)}],`,
    )
    .join("\n");
  const phpVariables = variableNames
    .map(
      (name) =>
        `      ${phpString(name)} => $contact[${phpString(name)}],`,
    )
    .join("\n");
  const sampleVariables = Object.fromEntries(
    variableNames.map((name) => [name, `YOUR_${name.toUpperCase()}`]),
  );

  const singleSnippets: Record<CodeLanguage, string> = {
    curl: `curl -X POST "${SEND_ENDPOINT}" \\
  -H "Authorization: Bearer $HANSARIA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d ${shellString(
    JSON.stringify(
      {
        toUserId: "RECIPIENT_MOBILE",
        text: message || "Your message text",
        ...senderField,
      },
      null,
      2,
    ),
  )}`,
    JavaScript: `async function sendHansariaMessage({ recipientMobile, text }) {
  const response = await fetch("${SEND_ENDPOINT}", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.HANSARIA_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      toUserId: recipientMobile,
      text: text${senderId ? `,\n      fromUserId: ${JSON.stringify(senderId)}` : "\n      ...(process.env.HANSARIA_SENDER_USER_ID ? { fromUserId: process.env.HANSARIA_SENDER_USER_ID } : {})"}
    })
  });

  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || \`Request failed: \${response.status}\`);
  }
  return result.message;
}

// Call this from your app's event handler and map these fields to your data.
async function onYourAppEvent(event) {
  return sendHansariaMessage({
    recipientMobile: event.recipientMobile,
    text: event.messageText ?? ${messageJson}
  });
}`,
    Python: `import os
import requests

def send_hansaria_message(recipient_mobile, text):
    response = requests.post(
        "${SEND_ENDPOINT}",
        headers={"Authorization": "Bearer " + os.environ["HANSARIA_API_KEY"]},
        json={
            "toUserId": recipient_mobile,
            "text": text,${senderId ? `\n            "fromUserId": ${JSON.stringify(senderId)},` : ""}
        },
        timeout=30,
    )
    result = response.json()
    if not response.ok:
        raise RuntimeError(result.get("error", f"Request failed: {response.status_code}"))
    return result["message"]

def on_your_app_event(event):
    # Map these fields to your app's event data.
    return send_hansaria_message(
        event["recipientMobile"],
        event.get("messageText") or ${messageJson},
    )`,
    PHP: `<?php
function sendHansariaMessage(string $recipientMobile, string $text): array {
  $payload = [
    "toUserId" => $recipientMobile,
    "text" => $text,${senderId ? `\n    "fromUserId" => ${phpString(senderId)},` : ""}
  ];

  $ch = curl_init("${SEND_ENDPOINT}");
  curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_HTTPHEADER => [
      "Authorization: Bearer " . getenv("HANSARIA_API_KEY"),
      "Content-Type: application/json"
    ],
    CURLOPT_POSTFIELDS => json_encode($payload),
    CURLOPT_RETURNTRANSFER => true
  ]);
  $body = curl_exec($ch);
  if ($body === false) {
    throw new RuntimeException(curl_error($ch));
  }
  $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  $result = json_decode($body, true);
  if ($status < 200 || $status >= 300) {
    throw new RuntimeException($result["error"] ?? "Request failed: " . $status);
  }
  return $result["message"];
}

function onYourAppEvent(array $event): array {
  // Map these fields to your app's event data.
  return sendHansariaMessage(
    $event["recipientMobile"],
    $event["messageText"] ?? ${messagePhp}
  );
}`,
  };

  const bulkSnippets: Record<CodeLanguage, string> = {
    curl: `curl -X POST "${BULK_ENDPOINT}" \\
  -H "Authorization: Bearer $HANSARIA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d ${shellString(
    JSON.stringify(
      {
        text: message || "Your message text",
        recipients: [
          { toUserId: "RECIPIENT_MOBILE_1", variables: sampleVariables },
          { toUserId: "RECIPIENT_MOBILE_2", variables: sampleVariables },
        ],
        ...senderField,
      },
      null,
      2,
    ),
  )}`,
    JavaScript: `// Call this handler with the contacts from your app event.
async function onYourAppBulkEvent(event) {
const contacts = event.contacts;
if (!Array.isArray(contacts) || contacts.length === 0 || contacts.length > 1000) {
  throw new Error("Provide between 1 and 1,000 recipients");
}
if (contacts.some((contact) => !contact.mobile)) {
  throw new Error("Every recipient needs a mobile number");
}
const mobileNumbers = contacts.map((contact) => contact.mobile);
if (new Set(mobileNumbers).size !== mobileNumbers.length) {
  throw new Error("Recipient mobile numbers must be unique");
}
if (contacts.some((contact) => [${variableNames.map((name) => `contact[${JSON.stringify(name)}]`).join(", ")}].some((value) => value === undefined || value === null))) {
  throw new Error("Every recipient needs values for the message placeholders");
}

const response = await fetch("${BULK_ENDPOINT}", {
  method: "POST",
  headers: {
    Authorization: "Bearer " + process.env.HANSARIA_API_KEY,
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    text: event.messageText || ${messageJson},
    recipients: contacts.map((contact) => ({
      toUserId: contact.mobile,
      variables: {
${javascriptVariables}
      }
    }))${senderId ? `,\n    fromUserId: ${JSON.stringify(senderId)}` : "\n    ...(process.env.HANSARIA_SENDER_USER_ID ? { fromUserId: process.env.HANSARIA_SENDER_USER_ID } : {})"}
  })
});

const result = await response.json();
if (!response.ok) {
  throw new Error(result.error || \`Request failed: \${response.status}\`);
}
return {
  sent: result.sent,
  failed: result.failed,
  skipped: result.skipped,
  recipients: result.recipients
};
}

// event.contacts must contain { mobile, ...templateVariableFields } objects.
// Each mobile must belong to a registered HansariaConnect account.`,
    Python: `import os
import requests

contacts = load_recipients_from_your_app()  # Replace with your app's database/API query.
if not contacts or len(contacts) > 1000:
    raise ValueError("Provide between 1 and 1,000 recipients")
if any(not contact.get("mobile") for contact in contacts):
    raise ValueError("Every recipient needs a mobile number")
mobile_numbers = [contact["mobile"] for contact in contacts]
if len(set(mobile_numbers)) != len(mobile_numbers):
    raise ValueError("Recipient mobile numbers must be unique")
if any(${variableNames.map((name) => `contact.get(${JSON.stringify(name)}) is None`).join(" or ") || "False"} for contact in contacts):
    raise ValueError("Every recipient needs values for the message placeholders")

recipients = []
for contact in contacts:
    recipients.append({
        "toUserId": contact["mobile"],
        "variables": {
${pythonVariables}
        },
    })

response = requests.post(
    "${BULK_ENDPOINT}",
    headers={"Authorization": "Bearer " + os.environ["HANSARIA_API_KEY"]},
    json={
        "text": ${messageJson},
        "recipients": recipients,${senderId ? `\n        "fromUserId": ${JSON.stringify(senderId)},` : ""}
    },
    timeout=30,
)
response.raise_for_status()
result = response.json()
print("Status:", result["status"], "Sent:", result["sent"], "Failed:", result["failed"])`,
    PHP: `<?php
$contacts = loadRecipientsFromYourApp(); // Replace with your app's database/API query.
if (!$contacts || count($contacts) > 1000) {
  throw new RuntimeException("Provide between 1 and 1,000 recipients");
}

$recipients = [];
$mobileNumbers = [];
foreach ($contacts as $contact) {
  if (empty($contact["mobile"])) {
    throw new RuntimeException("Every recipient needs a mobile number");
  }
  if (${variableNames.map((name) => `!isset($contact[${phpString(name)}])`).join(" || ") || "false"}) {
    throw new RuntimeException("Every recipient needs values for the message placeholders");
  }
  $mobileNumbers[] = $contact["mobile"];
  $recipients[] = [
    "toUserId" => $contact["mobile"],
    "variables" => [
${phpVariables}
    ],
  ];
}
if (count(array_unique($mobileNumbers)) !== count($mobileNumbers)) {
  throw new RuntimeException("Recipient mobile numbers must be unique");
}

$payload = [
  "text" => ${messagePhp},
  "recipients" => $recipients,${senderId ? `\n  "fromUserId" => ${phpString(senderId)},` : ""}
];
$ch = curl_init("${BULK_ENDPOINT}");
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_HTTPHEADER => [
    "Authorization: Bearer " . getenv("HANSARIA_API_KEY"),
    "Content-Type: application/json"
  ],
  CURLOPT_POSTFIELDS => json_encode($payload),
  CURLOPT_RETURNTRANSFER => true
]);
$body = curl_exec($ch);
if ($body === false) {
  throw new RuntimeException(curl_error($ch));
}
$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);
if ($status < 200 || $status >= 300) {
  throw new RuntimeException("Bulk request failed: " . $body);
}
echo $body;`,
  };

  const snippet =
    mode === "single" ? singleSnippets[language] : bulkSnippets[language];
  const accent = isPlatformAdmin
    ? "bg-indigo-700 hover:bg-indigo-600"
    : "bg-emerald-700 hover:bg-emerald-600";

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(`${label} copied.`);
    } catch {
      setCopyStatus("Copy failed. Select the text and copy it manually.");
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <h3 className="font-semibold text-slate-900 dark:text-slate-100">
        Sample integration code: send inline text (no template)
      </h3>
      <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-400">
        Copy server-side code that sends your message text directly. Set{" "}
        <code>toUserId</code> to the recipient&apos;s mobile field in your app.
        This sends an in-app HansariaConnect message, not carrier SMS; each
        number must belong to a registered HansariaConnect account. Call the
        function from your app&apos;s server-side event handler and map
        <code>recipientMobile</code> and <code>text</code> to that event&apos;s
        data. Paste the generated secret for your primary API key below, not
        its ID; the secret is shown only once when the key is created.
      </p>

      <div className="mt-4 grid gap-3">
        <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
          Message text
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={10000}
            rows={3}
            placeholder="Write the message your other app should send"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          {variableNames.length > 0 && (
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              Bulk examples map these placeholders from each contact&apos;s
              matching fields:{" "}
              {variableNames.map((name) => `{{${name}}}`).join(", ")}.
            </span>
          )}
        </label>
        <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
          Primary API key secret
          <span className="flex gap-2">
            <input
              type={showApiKey ? "text" : "password"}
              autoComplete="off"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value.trim())}
              placeholder="Paste the generated primary key secret"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => setShowApiKey((visible) => !visible)}
              aria-label={showApiKey ? "Hide API key" : "Show API key"}
              aria-pressed={showApiKey}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
            >
              {showApiKey ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
              {showApiKey ? "Hide" : "Show"}
            </button>
          </span>
        </label>
        <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
          Sender chat account ID
          <input
            value={senderUserId}
            onChange={(event) => setSenderUserId(event.target.value.trim())}
            placeholder="Optional if your API key is already bound to a sender"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </label>
      </div>

      <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">
        <code>{settings}</code>
      </pre>
      <button
        type="button"
        onClick={() => copyText(settings, "API settings")}
        className={`mt-2 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-white ${accent}`}
      >
        <Copy className="h-4 w-4" aria-hidden="true" />
        Copy API settings
      </button>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {(["single", "bulk"] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setMode(option)}
            aria-pressed={mode === option}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${
              mode === option
                ? `${accent} text-white`
                : "border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200"
            }`}
          >
            {option === "single" ? "Single recipient" : "Bulk (up to 1,000)"}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-200">
          Language
          <select
            value={language}
            onChange={(event) => {
              const value = event.target.value;
              if (
                value === "curl" ||
                value === "JavaScript" ||
                value === "Python" ||
                value === "PHP"
              ) {
                setLanguage(value);
              }
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {LANGUAGES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => copyText(snippet, `${language} example`)}
          disabled={!message.trim()}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-400 ${accent}`}
        >
          <Copy className="h-4 w-4" aria-hidden="true" />
          Copy code
        </button>
      </div>
      <pre className="mt-3 max-h-[28rem] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-4 text-xs leading-5 text-slate-100">
        <code>{snippet}</code>
      </pre>
      <p aria-live="polite" className="mt-2 text-sm text-slate-600 dark:text-slate-400">
        {copyStatus}
      </p>
      <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">
        Keep the API key in your other app&apos;s server environment; never put
        it in browser code. Bulk sends run directly in the API request and return
        sent, failed, and skipped counts. This inline mode does not require a saved template; the submitted
        message text and variables are sent with the request.
      </p>
      <details className="mt-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
        <summary className="cursor-pointer text-sm font-semibold text-slate-800 dark:text-slate-100">
          HTML form and secure server endpoint example
        </summary>
        <p className="mt-2 text-xs leading-5 text-slate-600 dark:text-slate-400">
          The HTML form sends to your own app server. That server calls HFConnect
          with its secret key. Use authenticated access and your app&apos;s CSRF
          protection on the server endpoint. Numbers must be registered
          users who opted in to workspace updates. This sends in-app chat
          messages, not carrier SMS. The API targets the workspace that owns
          the key, not every workspace on the platform.
        </p>
        <h4 className="mt-3 text-xs font-semibold uppercase text-slate-600 dark:text-slate-300">
          HTML form
        </h4>
        <pre className="mt-1 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">
          <code>{HTML_FORM_EXAMPLE}</code>
        </pre>
        <h4 className="mt-3 text-xs font-semibold uppercase text-slate-600 dark:text-slate-300">
          Your app&apos;s Express server route
        </h4>
        <pre className="mt-1 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">
          <code>{EXPRESS_BULK_HANDLER_EXAMPLE}</code>
        </pre>
        <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">
          Bind a registered sender mobile to the API key once in Admin → API
          Keys. The server sends directly and returns sent, failed, and skipped
          counts. No bulk worker or status polling is required. Recipients can opt in
          or out from their HansariaConnect Settings.
        </p>
      </details>
    </section>
  );
}
