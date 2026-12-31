"use client";

import { useState, type FormEvent } from "react";
import { Check, Copy, Download, Eye, EyeOff } from "lucide-react";
import { getTemplateVariableNames } from "@/lib/messageTemplates";
import { getLocalizedTemplateText } from "@/lib/templateTranslations";

type CodeLanguage = "curl" | "JavaScript" | "Python" | "PHP";
type SendMode = "single" | "bulk" | "sms" | "bulkSms";

const LANGUAGES: CodeLanguage[] = ["curl", "JavaScript", "Python", "PHP"];
const ENDPOINT = "https://hfconnect.in/api/v1/messages/send";
const BULK_ENDPOINT = "https://hfconnect.in/api/v1/messages/bulk";
const SMS_ENDPOINT = "https://hfconnect.in/api/v1/messages/sms";
const TEST_ENDPOINT = "https://hfconnect.in/api/v1/connection/test";

const phpString = (value: string) =>
  `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
const envValue = (value: string) => JSON.stringify(value);

const createPostmanCollection = ({
  name,
  templateId,
  adminId,
  senderUserId,
  defaultLanguage,
  variables,
}: {
  name: string;
  templateId: string;
  adminId: string;
  senderUserId?: string;
  defaultLanguage?: string;
  variables: string[];
}) => ({
  info: {
    name: `${name} - HansariaConnect API Integration`,
    schema:
      "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  description:
    "Incoming API integration: your app calls the HansariaConnect API with POST requests. Set the apiKey collection variable before use. Requests use the exact template ID and workspace ID to avoid name ambiguity. Recipients must have registered HansariaConnect accounts. In-app sends require a sender account bound to the API key or fromUserId; SMS uses the server's Twilio account. Configure outgoing signed message webhooks in Admin > API keys.",
  auth: {
    type: "bearer",
    bearer: [{ key: "token", value: "{{apiKey}}", type: "string" }],
  },
  item: [
    {
      name: "Test connection",
      request: {
        method: "GET",
        url: `{{baseUrl}}/api/v1/connection/test?templateId=${encodeURIComponent(templateId)}&adminId=${encodeURIComponent(adminId)}${senderUserId ? `&senderUserId=${encodeURIComponent(senderUserId)}` : ""}`,
      },
    },
    {
      name: "Send to one number",
      request: {
        description:
          "Send one in-app message. Replace RECIPIENT_MOBILE with the registered Indian mobile number or chat account ID. The existing account is reused; no re-registration is needed. Uses the sender account bound to the API key; otherwise add fromUserId.",
        method: "POST",
        header: [{ key: "Content-Type", value: "application/json" }],
        body: {
          mode: "raw",
          raw: JSON.stringify(
            {
              adminId,
              ...(senderUserId ? { fromUserId: senderUserId } : {}),
              templateId,
              language: defaultLanguage || "en",
              toUserId: "RECIPIENT_MOBILE",
              variables: Object.fromEntries(
                variables.map((variable) => [
                  variable,
                  `YOUR_${variable.toUpperCase()}`,
                ]),
              ),
            },
            null,
            2,
          ),
          options: { raw: { language: "json" } },
        },
        url: "{{baseUrl}}/api/v1/messages/send",
      },
    },
    {
      name: "Send SMS to one number",
      request: {
        description:
          "Send one carrier SMS through the server's Twilio account. The recipient must be a registered account with a valid Indian mobile number, and Twilio must be configured on the server.",
        method: "POST",
        header: [{ key: "Content-Type", value: "application/json" }],
        body: {
          mode: "raw",
          raw: JSON.stringify(
            {
              adminId,
              templateId,
              language: defaultLanguage || "en",
              toUserId: "RECIPIENT_MOBILE",
              variables: Object.fromEntries(
                variables.map((variable) => [
                  variable,
                  `YOUR_${variable.toUpperCase()}`,
                ]),
              ),
            },
            null,
            2,
          ),
          options: { raw: { language: "json" } },
        },
        url: "{{baseUrl}}/api/v1/messages/sms",
      },
    },
    {
      name: "Send to multiple numbers (bulk)",
      request: {
        description:
          "Send to up to 1,000 unique registered recipients. Replace both mobile placeholders and provide each recipient's template variables. The request queues asynchronously; copy jobId from the response and use Check bulk job status.",
        method: "POST",
        header: [{ key: "Content-Type", value: "application/json" }],
        body: {
          mode: "raw",
          raw: JSON.stringify(
            {
              adminId,
              ...(senderUserId ? { fromUserId: senderUserId } : {}),
              templateId,
              recipients: [
                {
                  toUserId: "REPLACE_WITH_REGISTERED_MOBILE_1",
                  language: defaultLanguage || "en",
                  variables: Object.fromEntries(
                    variables.map((variable) => [
                      variable,
                      `YOUR_${variable.toUpperCase()}`,
                    ]),
                  ),
                },
                {
                  toUserId: "REPLACE_WITH_REGISTERED_MOBILE_2",
                  language: defaultLanguage || "en",
                  variables: Object.fromEntries(
                    variables.map((variable) => [
                      variable,
                      `YOUR_${variable.toUpperCase()}`,
                    ]),
                  ),
                },
              ],
            },
            null,
            2,
          ),
          options: { raw: { language: "json" } },
        },
        url: "{{baseUrl}}/api/v1/messages/bulk",
      },
      event: [
        {
          listen: "test",
          script: {
            type: "text/javascript",
            exec: [
              "if (pm.response.code === 202) {",
              "  const result = pm.response.json();",
              "  if (result.jobId) pm.collectionVariables.set('jobId', result.jobId);",
              "}",
            ],
          },
        },
      ],
    },
    {
      name: "Send SMS to multiple numbers",
      request: {
        description:
          "Submit up to 50 registered recipients for direct carrier SMS through Twilio. This returns per-recipient initial statuses and does not create an in-app bulk job.",
        method: "POST",
        header: [{ key: "Content-Type", value: "application/json" }],
        body: {
          mode: "raw",
          raw: JSON.stringify(
            {
              adminId,
              templateId,
              deliveryChannel: "sms",
              recipients: [
                {
                  toUserId: "REPLACE_WITH_REGISTERED_MOBILE_1",
                  language: defaultLanguage || "en",
                  variables: Object.fromEntries(
                    variables.map((variable) => [
                      variable,
                      `YOUR_${variable.toUpperCase()}`,
                    ]),
                  ),
                },
                {
                  toUserId: "REPLACE_WITH_REGISTERED_MOBILE_2",
                  language: defaultLanguage || "en",
                  variables: Object.fromEntries(
                    variables.map((variable) => [
                      variable,
                      `YOUR_${variable.toUpperCase()}`,
                    ]),
                  ),
                },
              ],
            },
            null,
            2,
          ),
          options: { raw: { language: "json" } },
        },
        url: "{{baseUrl}}/api/v1/messages/bulk",
      },
    },
    {
      name: "Check bulk job status",
      request: {
        description:
          "Run after the bulk request. The collection saves jobId from the accepted (202) response automatically.",
        method: "GET",
        url: "{{baseUrl}}/api/v1/messages/bulk/{{jobId}}",
      },
    },
  ],
  variable: [
    { key: "baseUrl", value: "https://hfconnect.in", type: "string" },
    { key: "apiKey", value: "", type: "string" },
    { key: "jobId", value: "", type: "string" },
  ],
});

export default function TemplateApiIntegrationExample({
  template,
  isPlatformAdmin,
}: {
  template: {
    _id: string;
    adminId: string;
    name: string;
    body: string;
    subject?: string;
    header?: string;
    footer?: string;
    translations?: Record<string, string>;
    defaultLanguage?: string;
    ownerUserId?: string;
  };
  isPlatformAdmin: boolean;
}) {
  const [language, setLanguage] = useState<CodeLanguage>("JavaScript");
  const [mode, setMode] = useState<SendMode>("single");
  const [apiKey, setApiKey] = useState("");
  const [senderUserId, setSenderUserId] = useState("");
  const [smsLanguage, setSmsLanguage] = useState(
    template.defaultLanguage || "en",
  );
  const [smsRecipient, setSmsRecipient] = useState("");
  const [smsVariables, setSmsVariables] = useState<Record<string, string>>({});
  const [smsSending, setSmsSending] = useState(false);
  const [smsResult, setSmsResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");

  const subject = template.subject || template.header || "";
  const smsLanguages = Array.from(
    new Set([
      template.defaultLanguage || "en",
      ...Object.keys(template.translations || {}),
    ]),
  );
  const activeSmsLanguage = smsLanguages.includes(smsLanguage)
    ? smsLanguage
    : template.defaultLanguage || "en";
  const smsBody = getLocalizedTemplateText(
    template.body,
    template.translations,
    activeSmsLanguage,
  );
  const variableNames = Array.from(
    new Set(
      [
        subject,
        template.body,
        template.footer || "",
        ...Object.values(template.translations || {}),
      ].flatMap(getTemplateVariableNames),
    ),
  );
  const smsVariableNames = Array.from(
    new Set(
      [subject, smsBody, template.footer || ""].flatMap(
        getTemplateVariableNames,
      ),
    ),
  );
  const values = Object.fromEntries(
    variableNames.map((name) => [name, `YOUR_${name.toUpperCase()}`]),
  );
  const valuesJson = JSON.stringify(values);
  const phpValues = Object.entries(values)
    .map(([name, value]) => `${phpString(name)} => ${phpString(value)}`)
    .join(", ");

  const jsonTemplateId = JSON.stringify(template._id);
  const jsonAdminId = JSON.stringify(template.adminId);
  const encodedTemplateId = encodeURIComponent(template._id);
  const encodedAdminId = encodeURIComponent(template.adminId);
  const connectionValues = `HANSARIA_API_BASE_URL=https://hfconnect.in/api/v1
HANSARIA_SEND_ENDPOINT=${ENDPOINT}
HANSARIA_BULK_ENDPOINT=${BULK_ENDPOINT}
HANSARIA_SMS_ENDPOINT=${SMS_ENDPOINT}
HANSARIA_API_URL=${mode === "single" ? ENDPOINT : mode === "bulk" || mode === "bulkSms" ? BULK_ENDPOINT : SMS_ENDPOINT}
HANSARIA_API_KEY=${envValue(apiKey || "YOUR_API_KEY")}
${senderUserId.trim() ? `HANSARIA_SENDER_USER_ID=${envValue(senderUserId.trim())}\n` : ""}HANSARIA_ADMIN_ID=${envValue(template.adminId)}
HANSARIA_TEMPLATE_ID=${envValue(template._id)}
HANSARIA_TEMPLATE_NAME=${envValue(template.name)}`;

  const testCommand = `curl -H "Authorization: Bearer $HANSARIA_API_KEY" "${TEST_ENDPOINT}"`;
  const encodedSenderUserId = encodeURIComponent(senderUserId.trim());
  const testCommandWithTemplate = `curl -H "Authorization: Bearer $HANSARIA_API_KEY" "${TEST_ENDPOINT}?templateId=${encodedTemplateId}&adminId=${encodedAdminId}${senderUserId.trim() ? `&senderUserId=${encodedSenderUserId}` : ""}"`;

  const downloadPostmanCollection = () => {
    const collection = createPostmanCollection({
      name: template.name,
      templateId: template._id,
      adminId: template.adminId,
      senderUserId: senderUserId.trim() || undefined,
      defaultLanguage: template.defaultLanguage,
      variables: variableNames,
    });
    const blob = new Blob([JSON.stringify(collection, null, 2)], {
      type: "application/json",
    });
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const fileName =
      template.name.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "") ||
      "hansariaconnect";
    link.href = downloadUrl;
    link.download = `${fileName}-integration.postman_collection.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    setCopyStatus("Postman collection downloaded. Import it into Postman.");
  };

  const snippets: Record<CodeLanguage, string> = {
    curl: `curl -X POST "${ENDPOINT}" \\
  -H "Authorization: Bearer $HANSARIA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "adminId": ${JSON.stringify(template.adminId)},
${senderUserId.trim() ? `    "fromUserId": ${JSON.stringify(senderUserId.trim())},\n` : ""}    "templateId": ${JSON.stringify(template._id)},
    "toUserId": "RECIPIENT_MOBILE",
    "variables": ${valuesJson}
  }'`,
    JavaScript: `const response = await fetch("${ENDPOINT}", {
  method: "POST",
  headers: {
    Authorization: "Bearer " + process.env.HANSARIA_API_KEY,
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    adminId: ${jsonAdminId},
    ...(process.env.HANSARIA_SENDER_USER_ID ? { fromUserId: process.env.HANSARIA_SENDER_USER_ID } : {}),
    templateId: ${jsonTemplateId},
    toUserId: "RECIPIENT_MOBILE",
    variables: ${valuesJson}
  })
});

const result = await response.json();
if (!response.ok) throw new Error(result.error);
console.log(result.message);`,
    Python: `import os
import requests

response = requests.post(
    "${ENDPOINT}",
    headers={"Authorization": "Bearer " + os.environ["HANSARIA_API_KEY"]},
    json={
        "adminId": ${jsonAdminId},
        **({"fromUserId": os.environ["HANSARIA_SENDER_USER_ID"]} if os.getenv("HANSARIA_SENDER_USER_ID") else {}),
        "templateId": ${jsonTemplateId},
        "toUserId": "RECIPIENT_MOBILE",
        "variables": ${valuesJson},
    },
    timeout=30,
)

print(response.json())`,
    PHP: `<?php
$payload = [
  "adminId" => ${phpString(template.adminId)},
${senderUserId.trim() ? `  "fromUserId" => ${phpString(senderUserId.trim())},\n` : ""}  "templateId" => ${phpString(template._id)},
  "toUserId" => "RECIPIENT_MOBILE",
  "variables" => (object)[${phpValues}]
];

$ch = curl_init("${ENDPOINT}");
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_HTTPHEADER => [
    "Authorization: Bearer " . getenv("HANSARIA_API_KEY"),
    "Content-Type: application/json"
  ],
  CURLOPT_POSTFIELDS => json_encode($payload),
  CURLOPT_RETURNTRANSFER => true
]);

echo curl_exec($ch);`,
  };

  const smsSnippets: Record<CodeLanguage, string> = {
    curl: `# Set this from the recipient record in your app before sending.
RECIPIENT_MOBILE="CURRENT_RECIPIENT_MOBILE"
curl -X POST "${SMS_ENDPOINT}" \\
  -H "Authorization: Bearer $HANSARIA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "adminId": ${jsonAdminId},
    "templateId": ${jsonTemplateId},
    "language": ${JSON.stringify(activeSmsLanguage)},
    "toUserId": "'"$RECIPIENT_MOBILE"'",
    "variables": ${valuesJson}
  }'`,
    JavaScript: `async function sendTemplateSms(recipient) {
  if (!recipient?.mobile) throw new Error("Recipient has no mobile number");
  const response = await fetch("${SMS_ENDPOINT}", {
  method: "POST",
  headers: {
    Authorization: "Bearer " + process.env.HANSARIA_API_KEY,
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    adminId: ${jsonAdminId},
    templateId: ${jsonTemplateId},
    language: ${JSON.stringify(activeSmsLanguage)},
    toUserId: recipient.mobile,
    variables: ${valuesJson}
  })
});

const result = await response.json();
if (!response.ok) throw new Error(result.error);
  return result.message;
}

const recipient = await loadCurrentRecipientFromYourApp();
const sms = await sendTemplateSms(recipient);
console.log("Twilio status:", sms.status);`,
    Python: `import os
import requests

recipient = load_current_recipient_from_your_app()
if not recipient.get("mobile"):
    raise ValueError("Recipient has no mobile number")

response = requests.post(
    "${SMS_ENDPOINT}",
    headers={"Authorization": "Bearer " + os.environ["HANSARIA_API_KEY"]},
    json={
        "adminId": ${jsonAdminId},
        "templateId": ${jsonTemplateId},
        "language": ${JSON.stringify(activeSmsLanguage)},
        "toUserId": recipient["mobile"],
        "variables": ${valuesJson},
    },
    timeout=30,
)
response.raise_for_status()
print("Twilio status:", response.json()["message"]["status"])`,
    PHP: `<?php
// Load the user who triggered this event from your application's data source.
$recipient = loadCurrentRecipientFromYourApp();
if (empty($recipient["mobile"])) {
  throw new RuntimeException("Recipient has no mobile number");
}

$payload = [
  "adminId" => ${phpString(template.adminId)},
  "templateId" => ${phpString(template._id)},
  "language" => ${phpString(activeSmsLanguage)},
  "toUserId" => $recipient["mobile"],
  "variables" => (object)[${phpValues}]
];

$ch = curl_init("${SMS_ENDPOINT}");
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_HTTPHEADER => [
    "Authorization: Bearer " . getenv("HANSARIA_API_KEY"),
    "Content-Type: application/json"
  ],
  CURLOPT_POSTFIELDS => json_encode($payload),
  CURLOPT_RETURNTRANSFER => true
]);
$response = curl_exec($ch);
if ($response === false) {
  throw new RuntimeException(curl_error($ch));
}
echo $response;`,
  };

const bulkJavaScriptVariables = variableNames
  .map(
    (name) =>
      `      ${JSON.stringify(name)}: contact[${JSON.stringify(name)}],`,
  )
  .join("\n");
const bulkPythonVariables = variableNames
  .map(
    (name) =>
      `                ${JSON.stringify(name)}: contact[${JSON.stringify(name)}],`,
  )
  .join("\n");
const bulkPhpVariables = variableNames
  .map(
    (name) =>
      `      ${phpString(name)} => $contact[${phpString(name)}],`,
  )
  .join("\n");
const bulkSnippets: Record<CodeLanguage, string> = {
  curl: `# Generate this JSON from your app's current recipient records.
# Each recipient needs toUserId (the registered mobile number) and variables.
curl -X POST "${BULK_ENDPOINT}" \\
  -H "Authorization: Bearer $HANSARIA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d "$HANSARIA_BULK_PAYLOAD_JSON"`,
  JavaScript: `// Replace this with a query to your application's recipient data.
const contacts = await loadRecipientsFromYourApp();
if (contacts.length === 0) throw new Error("No recipients found");
if (contacts.length > 1000) throw new Error("Bulk sends allow up to 1,000 recipients");

const payload = {
  adminId: ${jsonAdminId},
  ...(process.env.HANSARIA_SENDER_USER_ID ? { fromUserId: process.env.HANSARIA_SENDER_USER_ID } : {}),
  templateId: ${jsonTemplateId},
  recipients: contacts.map((contact) => {
    if (!contact.mobile) throw new Error("A recipient is missing a mobile number");
    return {
      toUserId: contact.mobile,
      language: contact.language || ${JSON.stringify(template.defaultLanguage || "en")},
      variables: {
${bulkJavaScriptVariables}
      }
    };
  })
};

const response = await fetch("${BULK_ENDPOINT}", {
  method: "POST",
  headers: {
    Authorization: "Bearer " + process.env.HANSARIA_API_KEY,
    "Content-Type": "application/json"
  },
  body: JSON.stringify(payload)
});

const result = await response.json();
if (!response.ok) throw new Error(result.error || "Bulk request failed");
console.log("Job:", result.jobId, "Status:", result.statusUrl);`,
  Python: `import os
import requests

contacts = load_recipients_from_your_app()  # Replace with your app's database/API query.
if not contacts:
    raise ValueError("No recipients found")
if len(contacts) > 1000:
    raise ValueError("Bulk sends allow up to 1,000 recipients")

recipients = []
for contact in contacts:
    mobile = contact.get("mobile")
    if not mobile:
        raise ValueError("A recipient is missing a mobile number")
    recipients.append({
        "toUserId": mobile,
        "language": contact.get("language") or ${JSON.stringify(template.defaultLanguage || "en")},
        "variables": {
${bulkPythonVariables}
        },
    })

response = requests.post(
  "${BULK_ENDPOINT}",
  headers={"Authorization": "Bearer " + os.environ["HANSARIA_API_KEY"]},
  json={"adminId": ${jsonAdminId}, **({"fromUserId": os.environ["HANSARIA_SENDER_USER_ID"]} if os.getenv("HANSARIA_SENDER_USER_ID") else {}), "templateId": ${jsonTemplateId}, "recipients": recipients},
  timeout=30,
)
response.raise_for_status()
result = response.json()
print("Job:", result["jobId"], "Status:", result["statusUrl"])`,
  PHP: `<?php
$contacts = loadRecipientsFromYourApp(); // Replace with your app's database/API query.
if (!$contacts) {
  throw new RuntimeException("No recipients found");
}
if (count($contacts) > 1000) {
  throw new RuntimeException("Bulk sends allow up to 1,000 recipients");
}

$recipients = array_map(function ($contact) {
  if (empty($contact["mobile"])) {
    throw new RuntimeException("A recipient is missing a mobile number");
  }
  return [
    "toUserId" => $contact["mobile"],
    "language" => $contact["language"] ?? ${phpString(template.defaultLanguage || "en")},
    "variables" => (object)[
${bulkPhpVariables}
    ],
  ];
}, $contacts);

$payload = [
  "adminId" => ${phpString(template.adminId)},
${senderUserId.trim() ? `  "fromUserId" => ${phpString(senderUserId.trim())},\n` : ""}  "templateId" => ${phpString(template._id)},
  "recipients" => $recipients,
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
$response = curl_exec($ch);
if ($response === false) {
  throw new RuntimeException(curl_error($ch));
}
echo $response;`,
};
const bulkSmsSnippets: Record<CodeLanguage, string> = {
curl: `# Replace both mobile placeholders and each variable value.
# Use a separate recipient entry for each triggering user (maximum 50).
curl -X POST "${BULK_ENDPOINT}" \\
-H "Authorization: Bearer $HANSARIA_API_KEY" \\
-H "Content-Type: application/json" \\
--data-raw '{
  "adminId": ${JSON.stringify(template.adminId)},
  "templateId": ${JSON.stringify(template._id)},
  "deliveryChannel": "sms",
  "recipients": [
    {
      "toUserId": "REPLACE_WITH_REGISTERED_MOBILE_1",
      "language": ${JSON.stringify(template.defaultLanguage || "en")},
      "variables": ${JSON.stringify(Object.fromEntries(variableNames.map((name) => [name, `YOUR_${name.toUpperCase()}`])), null, 8)}
    },
    {
      "toUserId": "REPLACE_WITH_REGISTERED_MOBILE_2",
      "language": ${JSON.stringify(template.defaultLanguage || "en")},
      "variables": ${JSON.stringify(Object.fromEntries(variableNames.map((name) => [name, `YOUR_${name.toUpperCase()}`])), null, 8)}
    }
  ]
}'`,
JavaScript: `// Load only the users who should receive this notification.
const contacts = await loadRecipientsFromYourApp();
if (!contacts.length) throw new Error("No recipients found");
if (contacts.length > 50) throw new Error("Bulk SMS supports up to 50 recipients");

const recipients = contacts.map((contact) => {
if (!contact.mobile) throw new Error("A recipient is missing a mobile number");
return {
  toUserId: contact.mobile,
  language: contact.language || ${JSON.stringify(template.defaultLanguage || "en")},
  variables: {
${bulkJavaScriptVariables}
  }
};
});

const response = await fetch("${BULK_ENDPOINT}", {
method: "POST",
headers: {
  Authorization: "Bearer " + process.env.HANSARIA_API_KEY,
  "Content-Type": "application/json"
},
body: JSON.stringify({
  adminId: ${jsonAdminId},
  templateId: ${jsonTemplateId},
  deliveryChannel: "sms",
  recipients
})
});
const result = await response.json();
if (!response.ok) throw new Error(result.error || "Bulk SMS request failed");
console.log("Submitted:", result.submitted, "Failed:", result.failed);
console.log(result.recipients);`,
Python: `import os
import requests

contacts = load_recipients_from_your_app()
if not contacts:
  raise ValueError("No recipients found")
if len(contacts) > 50:
  raise ValueError("Bulk SMS supports up to 50 recipients")

recipients = []
for contact in contacts:
  mobile = contact.get("mobile")
  if not mobile:
      raise ValueError("A recipient is missing a mobile number")
  recipients.append({
      "toUserId": mobile,
      "language": contact.get("language") or ${JSON.stringify(template.defaultLanguage || "en")},
      "variables": {
${bulkPythonVariables}
      },
  })

response = requests.post(
  "${BULK_ENDPOINT}",
  headers={"Authorization": "Bearer " + os.environ["HANSARIA_API_KEY"]},
  json={
      "adminId": ${jsonAdminId},
      "templateId": ${jsonTemplateId},
      "deliveryChannel": "sms",
      "recipients": recipients,
  },
  timeout=60,
)
response.raise_for_status()
result = response.json()
print("Submitted:", result["submitted"], "Failed:", result["failed"])
print(result["recipients"])`,
PHP: `<?php
$contacts = loadRecipientsFromYourApp();
if (!$contacts) {
throw new RuntimeException("No recipients found");
}
if (count($contacts) > 50) {
throw new RuntimeException("Bulk SMS supports up to 50 recipients");
}

$recipients = array_map(function ($contact) {
if (empty($contact["mobile"])) {
  throw new RuntimeException("A recipient is missing a mobile number");
}
return [
  "toUserId" => $contact["mobile"],
  "language" => $contact["language"] ?? ${phpString(template.defaultLanguage || "en")},
  "variables" => (object)[
${bulkPhpVariables}
  ],
];
}, $contacts);

$payload = [
"adminId" => ${phpString(template.adminId)},
"templateId" => ${phpString(template._id)},
"deliveryChannel" => "sms",
"recipients" => $recipients,
];
$ch = curl_init("${BULK_ENDPOINT}");
curl_setopt_array($ch, [
CURLOPT_POST => true,
CURLOPT_HTTPHEADER => [
  "Authorization: Bearer " . getenv("HANSARIA_API_KEY"),
  "Content-Type: application/json"
],
CURLOPT_POSTFIELDS => json_encode($payload),
CURLOPT_RETURNTRANSFER => true,
CURLOPT_TIMEOUT => 60
]);
$response = curl_exec($ch);
if ($response === false) {
throw new RuntimeException(curl_error($ch));
}
echo $response;`,
};
const workspaceBroadcastSnippet = `// Call from your app server after saving a rate/status update.
async function queueWorkspaceTemplate(variables) {
const response = await fetch("${BULK_ENDPOINT}", {
  method: "POST",
  headers: {
    Authorization: "Bearer " + process.env.HANSARIA_API_KEY,
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    templateId: ${jsonTemplateId},
    recipientScope: "workspace",
    variables
  })
});
const result = await response.json();

if (response.status === 429) {
  const retryAfter = response.headers.get("Retry-After") || result.retryAfter || "60";
  throw new Error("HFConnect rate limit reached; retry after " + retryAfter + " seconds");
}
if (!response.ok) {
  throw new Error(result.error || "HFConnect could not queue the broadcast");
}

return {
  queued: result.queued,
  jobs: (result.jobs || []).map(({ jobId, statusUrl }) => ({ jobId, statusUrl }))
};
}

const queued = await queueWorkspaceTemplate(${valuesJson});
console.log("Queued:", queued.queued, "jobs:", queued.jobs);`;
const visibleSnippet =
  mode === "single"
    ? snippets[language]
    : mode === "bulk"
      ? bulkSnippets[language]
      : mode === "sms"
        ? smsSnippets[language]
        : bulkSmsSnippets[language];

const sendSms = async (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  setSmsSending(true);
  setSmsResult(null);
  try {
    const response = await fetch("/api/v1/messages/sms", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        adminId: template.adminId,
        templateId: template._id,
        language: activeSmsLanguage,
        toUserId: smsRecipient.trim(),
        variables: Object.fromEntries(
          smsVariableNames.map((name) => [name, smsVariables[name] || ""]),
        ),
      }),
    });
    const result = (await response.json().catch(() => null)) as {
      error?: string;
      message?: { to?: string; status?: string };
    } | null;
    if (!response.ok) {
      throw new Error(result?.error || `SMS request failed (${response.status})`);
    }
    setSmsResult({
      ok: true,
      text: `Twilio accepted the SMS for ${result?.message?.to || smsRecipient.trim()}. Initial status: ${result?.message?.status || "unknown"}; this is not a final delivery receipt.`,
    });
  } catch (error: unknown) {
    console.error("[admin] SMS send failed:", error);
    setSmsResult({
      ok: false,
      text: error instanceof Error ? error.message : "Could not send SMS.",
    });
  } finally {
    setSmsSending(false);
  }
};

const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(`${label} copied.`);
    } catch {
      setCopyStatus("Copy failed. Select the text and copy it manually.");
    }
  };

  return (
    <details className="mt-3">
      <summary
        className={`cursor-pointer text-sm font-medium ${
          isPlatformAdmin
            ? "text-indigo-700 dark:text-indigo-300"
            : "text-emerald-700 dark:text-emerald-300"
        }`}
      >
        Copy this template into your app
      </summary>
      <div className="mt-3 space-y-4 rounded-xl bg-slate-950 p-4 text-xs text-slate-100">
        <div>
          <h4 className="font-semibold text-white">1. API connection settings</h4>
          <p className="mt-1 leading-5 text-slate-300">
            Copy these settings into your other app&apos;s server-side
            environment file. Paste the API key to include it;
            this template&apos;s name and the in-app, bulk, and SMS endpoints
            are filled in automatically. The key must belong to this
            template&apos;s workspace. This is an HTTPS API configuration,
            not a database connection string. Enable template management for
            this key if your other app needs to create templates.
          </p>
          <div className="mt-2 flex gap-2">
            <input
              type={showApiKey ? "text" : "password"}
              autoComplete="off"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value.trim())}
              placeholder="Paste your API key"
              className="min-w-0 flex-1 rounded-md border border-white/20 bg-slate-800 px-3 py-2 text-white placeholder:text-slate-400"
            />
            <button
              type="button"
              onClick={() => setShowApiKey((visible) => !visible)}
              aria-label={showApiKey ? "Hide API key" : "Show API key"}
              aria-pressed={showApiKey}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-white/20 px-3 py-2 text-slate-100 hover:bg-white/10"
            >
              {showApiKey ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
              {showApiKey ? "Hide" : "Show"}
            </button>
          </div>
          <label className="mt-3 block">
            <span className="font-medium text-slate-200">
              Sender chat account ID (in-app messages only)
            </span>
            <input
              type="text"
              autoComplete="off"
              value={senderUserId}
              onChange={(event) => setSenderUserId(event.target.value.trim())}
              placeholder="24-character existing account ID"
              className="mt-1 w-full rounded-md border border-white/20 bg-slate-800 px-3 py-2 text-white placeholder:text-slate-400"
            />
            <span className="mt-1 block text-slate-400">
              If you enter one, it is added to generated in-app send requests.
              SMS uses the API key&apos;s workspace and the server&apos;s Twilio
              account.
            </span>
          </label>
          <pre className="mt-2 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-black/30 p-3">
            <code>{connectionValues}</code>
          </pre>
          <button
            type="button"
            onClick={() => copy(connectionValues, ".env values")}
            className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-emerald-400 px-3 py-1.5 font-semibold text-slate-950 hover:bg-emerald-300"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy API settings
          </button>
          <div className="mt-3 rounded-lg border border-white/15 p-3">
            <h5 className="font-semibold text-white">
              Import into another app
            </h5>
            <p className="mt-1 leading-5 text-slate-300">
              Your app connects by sending HTTP requests to HansariaConnect
              (incoming integration). Download a Postman v2.1 collection with
              a connection test, a single in-app request, a single SMS request,
              an in-app bulk request, a bulk SMS request, and a bulk status
              check. Import the JSON in
              Postman, then set the collection&apos;s <code>apiKey</code>{" "}
              variable. Replace the sample numbers with registered
              HansariaConnect mobile numbers. Bulk sends queue up to 1,000
              unique recipients; the collection saves the returned job ID for
              the status check. SMS uses Twilio and does not need a
              <code>fromUserId</code>; in-app sends do. The export contains no
              API secret.
            </p>
            <button
              type="button"
              onClick={downloadPostmanCollection}
              className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-emerald-400 px-3 py-1.5 font-semibold text-slate-950 hover:bg-emerald-300"
            >
              <Download className="h-3.5 w-3.5" />
              Download integration config
            </button>
          </div>
        </div>

        <div className="border-t border-white/15 pt-4">
          <h4 className="font-semibold text-white">
            2. Create and save a template from your app
          </h4>
          <p className="mt-1 leading-5 text-slate-300">
            Enable <strong>Template API</strong> for this key in Admin &gt; API
            Keys. This request stores the template in this workspace and
            returns its ID. Keep the key on your app&apos;s server; do not put
            it in browser code.
          </p>
          <pre className="mt-2 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-black/30 p-3">
            <code>{`const response = await fetch("https://hfconnect.in/api/v1/templates", {
  method: "POST",
  headers: {
    Authorization: "Bearer " + process.env.HANSARIA_API_KEY,
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    adminId: ${jsonAdminId},
    name: "Rate update",
    defaultLanguage: "en",
    body: "Rate update for {{commodity}} at {{location}}: {{rate}}"
  })
});
const result = await response.json();
if (!response.ok) throw new Error(result.error);
console.log("Saved template ID:", result.template._id);`}</code>
          </pre>
          <p className="mt-2 leading-5 text-slate-300">
            Then send using the returned <code>template._id</code> as{" "}
            <code>templateId</code> with <code>/api/v1/messages/send</code> or{" "}
            <code>/api/v1/messages/bulk</code>. Template creation does not send
            a message by itself.
          </p>
        </div>

        <div className="border-t border-white/15 pt-4">
          <h4 className="font-semibold text-white">3. Send a message</h4>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {(["single", "bulk", "sms", "bulkSms"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setMode(option)}
                aria-pressed={mode === option}
                className={`rounded-full px-3 py-1 font-medium ${
                  mode === option
                    ? "bg-emerald-300 text-slate-950"
                    : "border border-white/20 text-slate-200 hover:bg-white/10"
                }`}
              >
                {option === "single"
                  ? "One recipient (in-app)"
                  : option === "bulk"
                    ? "Bulk in-app (up to 1,000)"
                    : option === "sms"
                      ? "One recipient SMS"
                      : "Bulk SMS (up to 50)"}
              </button>
            ))}
            {LANGUAGES.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setLanguage(option)}
                className={`rounded-full px-3 py-1 font-medium ${
                  language === option
                    ? "bg-white text-slate-900"
                    : "border border-white/20 text-slate-200 hover:bg-white/10"
                }`}
              >
                {option}
              </button>
            ))}
            <button
              type="button"
              onClick={() => copy(visibleSnippet, `${language} example`)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 font-semibold text-slate-900 hover:bg-slate-200"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy
            </button>
          </div>
          {mode === "sms" && (
            <form
              onSubmit={sendSms}
              className="mt-3 rounded-lg border border-white/15 p-3"
            >
              <h5 className="font-semibold text-white">Send one real SMS</h5>
              <p className="mt-1 leading-5 text-slate-300">
                Sends only when you click the button. The recipient must be a
                registered account with a valid Indian mobile number. Twilio
                must be configured on the server. This form sends the API key
                from this browser, so use it only on a trusted admin device.
              </p>
              <label className="mt-3 block">
                <span className="font-medium text-slate-200">
                  Recipient mobile number
                </span>
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={smsRecipient}
                  onChange={(event) => setSmsRecipient(event.target.value)}
                  maxLength={14}
                  required
                  placeholder="10-digit registered mobile number"
                  className="mt-1 w-full rounded-md border border-white/20 bg-slate-800 px-3 py-2 text-white placeholder:text-slate-400"
                />
              </label>
              {smsLanguages.length > 1 && (
                <label className="mt-3 block">
                  <span className="font-medium text-slate-200">SMS language</span>
                  <select
                    value={activeSmsLanguage}
                    onChange={(event) => setSmsLanguage(event.target.value)}
                    className="mt-1 w-full rounded-md border border-white/20 bg-slate-800 px-3 py-2 text-white"
                  >
                    {smsLanguages.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {smsVariableNames.map((name) => (
                <label key={name} className="mt-3 block">
                  <span className="font-medium text-slate-200">{name}</span>
                  <input
                    value={smsVariables[name] || ""}
                    onChange={(event) =>
                      setSmsVariables((previous) => ({
                        ...previous,
                        [name]: event.target.value,
                      }))
                    }
                    required
                    className="mt-1 w-full rounded-md border border-white/20 bg-slate-800 px-3 py-2 text-white"
                  />
                </label>
              ))}
              <button
                type="submit"
                disabled={smsSending || !apiKey.trim()}
                className="mt-3 rounded-md bg-emerald-400 px-3 py-2 font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {smsSending ? "Sending SMS…" : "Send SMS"}
              </button>
              {!apiKey.trim() && (
                <p className="mt-2 text-xs text-amber-200">
                  Paste a send-enabled API key above to enable SMS sending.
                </p>
              )}
              {smsResult && (
                <p
                  role={smsResult.ok ? "status" : "alert"}
                  className={`mt-2 text-sm ${
                    smsResult.ok ? "text-emerald-200" : "text-rose-300"
                  }`}
                >
                  {smsResult.text}
                </p>
              )}
            </form>
          )}
          <pre className="mt-2 max-h-[26rem] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/30 p-3">
            <code>{visibleSnippet}</code>
          </pre>
          {mode === "single" ? (
            <p className="mt-2 leading-5 text-slate-300">
              Replace <code>RECIPIENT_MOBILE</code> with the recipient&apos;s
              registered mobile number
              {variableNames.length
                ? ` and these values on every send: ${variableNames
                    .map((name) => `YOUR_${name.toUpperCase()}`)
                    .join(", ")}.`
                : ". This template has no values to fill in."}
            </p>
          ) : mode === "bulk" ? (
            <p className="mt-2 leading-5 text-slate-300">
              Load contacts from your application&apos;s data source. The code
              maps each contact&apos;s <code>mobile</code> to the recipient and
              reads each template variable from that contact. Replace{" "}
              <code>loadRecipientsFromYourApp()</code> with your database/API
              query. For cURL, set <code>HANSARIA_BULK_PAYLOAD_JSON</code> to
              the JSON body generated from those records. Bulk sends queue an
              asynchronous job and return a{" "}
              <code>jobId</code> and <code>statusUrl</code>; keep the bulk
              worker running to process the job. Each request accepts up to
              1,000 recipients.
            </p>
          ) : mode === "sms" ? (
            <p className="mt-2 leading-5 text-slate-300">
              Read the number dynamically from the triggering user&apos;s
              record (for example, <code>recipient.mobile</code> in
              JavaScript). It must belong to a registered account. This calls
              Twilio directly, not the in-app bulk queue; the initial Twilio
              status is not a final carrier delivery receipt.
            </p>
          ) : (
            <p className="mt-2 leading-5 text-slate-300">
              This request reads each mobile number from your app&apos;s
              recipient records and submits each SMS directly to Twilio. Pass
              <code>deliveryChannel: &quot;sms&quot;</code> with up to 50
              registered recipients. The response includes each initial
              provider status and no in-app job ID.
            </p>
          )}
          <div className="mt-3 rounded-lg border border-white/15 p-3">
            <h5 className="font-semibold text-white">
              Broadcast this template to opted-in workspace users
            </h5>
            <p className="mt-1 leading-5 text-slate-300">
              For an update intended for this API key&apos;s workspace, use
              this instead of loading contacts from your app and sending a
              recipient list. Users must opt in under HansariaConnect Settings.
              Store and poll every returned status URL; queued is not a
              delivery receipt.
            </p>
            <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/30 p-3">
              <code>{workspaceBroadcastSnippet}</code>
            </pre>
            <button
              type="button"
              onClick={() =>
                copy(workspaceBroadcastSnippet, "Workspace broadcast example")
              }
              className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-emerald-400 px-3 py-1.5 font-semibold text-slate-950 hover:bg-emerald-300"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy workspace broadcast example
            </button>
            <p className="mt-2 leading-5 text-slate-400">
              The default limit is 1,000 queued messages per API key per
              minute. On HTTP 429, retry from a durable background job after
              the indicated delay rather than sleeping inside a web request.
            </p>
          </div>
          <p className="mt-1 leading-5 text-slate-300">
            The in-app modes use the chat send paths; the SMS modes use the
            server&apos;s Twilio channel. Bulk SMS submits up to 50 recipients
            directly without creating a pending in-app job. Keep API keys in
            server-side environment variables when integrating with another
            app. Browser requests expose the key to users; CORS only controls
            which browser origins may read responses.
          </p>
        </div>

        <div className="border-t border-white/15 pt-4">
          <h4 className="font-semibold text-white">
            Test the connection (sends nothing)
          </h4>
          <p className="mt-1 leading-5 text-slate-300">
            The API key is the only credential. Run this single line to confirm
            the connection — no workspace ID required.
          </p>
          <pre className="mt-2 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/30 p-3">
            <code>{testCommand}</code>
          </pre>
          <button
            type="button"
            onClick={() => copy(testCommand, "Test command")}
            className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 font-semibold text-slate-900 hover:bg-slate-200"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy test command
          </button>
          <p className="mt-3 leading-5 text-slate-300">
            Recommended — add the template ID and workspace ID to confirm the connection{" "}
            <em>and</em> the template in one call:
          </p>
          <pre className="mt-2 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/30 p-3">
            <code>{testCommandWithTemplate}</code>
          </pre>
          <button
            type="button"
            onClick={() =>
              copy(testCommandWithTemplate, "Template test command")
            }
            className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-emerald-400 px-3 py-1.5 font-semibold text-slate-950 hover:bg-emerald-300"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy template test command
          </button>
          <p className="mt-1 leading-5 text-slate-300">
            <code>template: ok</code> in the response means the exact template
            resolves in the selected workspace. The generated send requests
            use that same template ID and workspace ID.
          </p>
          <p className="mt-1 leading-5 text-slate-300">
            Every response returns a <code>checks</code> object marking{" "}
            <code>ok</code>, <code>failed</code>, or <code>skipped</code> for{" "}
            <code>apiKey</code>, <code>request</code>, <code>sender</code>,{" "}
            <code>adminWorkspace</code>, and <code>template</code>; on failure{" "}
            <code>failedAt</code> names the step to fix.
          </p>
        </div>

        <p
          className="flex min-h-5 items-center gap-1.5 font-medium text-emerald-300"
          aria-live="polite"
        >
          {copyStatus ? <Check className="h-3.5 w-3.5" /> : null}
          {copyStatus}
        </p>
      </div>
    </details>
  );
}
