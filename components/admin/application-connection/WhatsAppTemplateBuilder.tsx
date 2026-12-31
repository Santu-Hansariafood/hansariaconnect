"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCheck,
  LoaderCircle,
  MessageCircle,
  Phone,
  Reply,
  Send,
} from "lucide-react";
import {
  getTemplateVariableNames,
  renderMessageTemplate,
} from "@/lib/messageTemplates";
import { normalizeIndianMobile } from "@/lib/auth/normalizeIndianMobile";
import { getLocalizedTemplateText } from "@/lib/templateTranslations";
import type { BuilderTemplate } from "./types";

type SendResult = {
  ok: boolean;
  text: string;
  kind: "info" | "sent" | "queued" | "error";
};
type ConnectionMethod = "cURL" | "JavaScript" | "Python" | "PHP";

const API_BASE_URL = "https://hfconnect.in";

const buttonIcon = { call: Phone, reply: Reply, confirm: Check };

export default function WhatsAppTemplateBuilder({
  adminId,
  templates,
  isPlatformAdmin,
  onCreateTemplate,
}: {
  adminId: string;
  templates: BuilderTemplate[];
  isPlatformAdmin: boolean;
  onCreateTemplate: () => void;
}) {
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [language, setLanguage] = useState("");
  const [sampleValues, setSampleValues] = useState<Record<string, string>>({});
  const [recipient, setRecipient] = useState("");
  const [sendChannel, setSendChannel] = useState<"in-app" | "sms">("sms");
  const [smsApiKey, setSmsApiKey] = useState("");
  const [connectionMethod, setConnectionMethod] =
    useState<ConnectionMethod>("JavaScript");
  const [isSending, setIsSending] = useState(false);
  const [isLoadingRecipients, setIsLoadingRecipients] = useState(false);
  const [sendResult, setSendResult] = useState<SendResult | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [clockTime, setClockTime] = useState("");

  const accent = isPlatformAdmin
    ? "text-indigo-700 dark:text-indigo-300"
    : "text-emerald-700 dark:text-emerald-300";
  const accentSolid = isPlatformAdmin ? "bg-indigo-700" : "bg-emerald-700";
  const accentSoft = isPlatformAdmin
    ? "border-indigo-200 bg-indigo-50 dark:border-indigo-800 dark:bg-indigo-900/30"
    : "border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-900/30";

  useEffect(() => {
    const update = () =>
      setClockTime(
        new Date()
          .toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
          })
          .toLowerCase(),
      );
    update();
    const timer = window.setInterval(update, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const template =
    templates.find((item) => item._id === selectedTemplateId) || templates[0];

  const languages = useMemo(
    () =>
      template
        ? Array.from(
            new Set([
              template.defaultLanguage || "en",
              ...Object.keys(template.translations || {}),
            ]),
          )
        : [],
    [template],
  );
  const activeLanguage = languages.includes(language)
    ? language
    : languages[0] || "en";

  const headerText = template?.subject || template?.header || "";
  const bodyText = template
    ? getLocalizedTemplateText(
        template.body,
        template.translations,
        activeLanguage,
      )
    : "";
  const footerText = template?.footer || "";

  const variableNames = useMemo(
    () =>
      getTemplateVariableNames([headerText, bodyText, footerText].join("\n")),
    [headerText, bodyText, footerText],
  );

  const values = useMemo(() => {
    if (!template) return {};
    return Object.fromEntries(
      variableNames.map((name) => [
        name,
        sampleValues[`${template._id}:${name}`] || `Example ${name}`,
      ]),
    );
  }, [template, variableNames, sampleValues]);

  const renderedHeader = renderMessageTemplate(headerText, values).text;
  const renderedBody = renderMessageTemplate(bodyText, values).text;
  const renderedFooter = renderMessageTemplate(footerText, values).text;
  const recipients = recipient
    .split(/[,\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const isBulkSend = recipients.length > 1;
  const payload = template
    ? {
        adminId: template.adminId,
        templateId: template._id,
        language: activeLanguage,
        toUserId: recipient.trim() || "RECIPIENT_MOBILE",
        variables: values,
      }
    : null;
  const connectionDetails = `HFCONNECT_PROFILE_ID=${JSON.stringify(template?.adminId || adminId)}
HFCONNECT_API_KEY=YOUR_API_KEY
HFCONNECT_TEMPLATE_ID=${JSON.stringify(template?._id || "YOUR_TEMPLATE_ID")}
HFCONNECT_MESSAGE_URL=${API_BASE_URL}/api/v1/messages`;
  const requestPayload =
    !template || !payload
      ? null
      : isBulkSend
        ? {
            adminId: template.adminId,
            templateId: template._id,
            recipients: recipients.map((toUserId) => ({
              toUserId,
              language: activeLanguage,
              variables: values,
            })),
          }
        : {
            ...payload,
            toUserId: recipients[0] || "RECIPIENT_MOBILE",
          };
  const requestUrl = `${API_BASE_URL}/api/v1/messages`;
  const requestJson = JSON.stringify(requestPayload || {}, null, 2);
  const shellQuote = (value: string) =>
    `'${value.replace(/'/g, "'\\''")}'`;
  const phpQuote = (value: string) =>
    `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
  const connectionSnippets: Record<ConnectionMethod, string> = {
    cURL: `curl -X POST "${requestUrl}" \\
  -H "Authorization: Bearer $HFCONNECT_API_KEY" \\
  -H "Content-Type: application/json" \\
  --data ${shellQuote(requestJson)}`,
    JavaScript: `const response = await fetch("${requestUrl}", {
  method: "POST",
  headers: {
    Authorization: "Bearer " + process.env.HFCONNECT_API_KEY,
    "Content-Type": "application/json"
  },
  body: JSON.stringify(${requestJson})
});

const result = await response.json();
if (!response.ok) {
  throw new Error(result.error || \`Request failed: \${response.status}\`);
}
console.log(result);`,
    Python: `import json
import os
import requests

payload = json.loads(${JSON.stringify(requestJson)})
response = requests.post(
    "${requestUrl}",
    headers={"Authorization": "Bearer " + os.environ["HFCONNECT_API_KEY"]},
    json=payload,
    timeout=30,
)
response.raise_for_status()
print(response.json())`,
    PHP: `<?php
$payload = json_decode(${phpQuote(requestJson)}, true);
$ch = curl_init("${requestUrl}");
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_HTTPHEADER => [
    "Authorization: Bearer " . getenv("HFCONNECT_API_KEY"),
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
  throw new RuntimeException("Request failed: " . $body);
}
echo $body;`,
  };
  const activeConnectionSnippet = connectionSnippets[connectionMethod];

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(`${label} copied.`);
    } catch {
      setCopyStatus(
        `Copy failed. Select the ${label.toLowerCase()} and copy it manually.`,
      );
    }
  };

  const copyRequest = () =>
    copyText(`${activeConnectionSnippet}`, `${connectionMethod} method`);
  const copyConnectionDetails = () =>
    copyText(connectionDetails, "Connection details");

  const selectAllAccounts = async () => {
    setIsLoadingRecipients(true);
    setSendResult(null);
    try {
      const workspaceId = template?.adminId || adminId;
      const response = await fetch(
        `/api/admin/sender-accounts?adminId=${encodeURIComponent(workspaceId)}`,
        { cache: "no-store" },
      );
      const result = (await response.json().catch(() => null)) as {
        error?: string;
        accounts?: Array<{ mobile: string }>;
      } | null;
      if (!response.ok) {
        throw new Error(result?.error || "Failed to load workspace accounts.");
      }

      const mobileNumbers = (result?.accounts || [])
        .map((account) => account.mobile)
        .filter(Boolean);
      if (!mobileNumbers.length) {
        throw new Error("No accounts are available in this workspace.");
      }
      if (mobileNumbers.length > 1000) {
        throw new Error(
          `This workspace has ${mobileNumbers.length} accounts. The API supports up to 1,000 recipients per message.`,
        );
      }

      setRecipient(mobileNumbers.join(", "));
      setSendResult({
        ok: true,
        kind: "info",
        text: `Selected the mobile numbers for all ${mobileNumbers.length} workspace accounts. Sending here delivers in-app chat messages, not carrier SMS.`,
      });
    } catch (error: unknown) {
      console.error("[admin] Failed to select all workspace accounts:", error);
      setSendResult({
        ok: false,
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Failed to load workspace accounts.",
      });
    } finally {
      setIsLoadingRecipients(false);
    }
  };

  const sendTestMessage = async () => {
    if (!template || !payload) return;
    if (!recipients.length) {
      setSendResult({
        ok: false,
        kind: "error",
        text: "Enter at least one registered recipient mobile number.",
      });
      return;
    }
    if (sendChannel === "sms" && recipients.length > 50) {
      setSendResult({
        ok: false,
        kind: "error",
        text: "Send carrier SMS to a maximum of 50 numbers per batch.",
      });
      return;
    }
    if (sendChannel === "sms" && !smsApiKey.trim()) {
      setSendResult({
        ok: false,
        kind: "error",
        text: "Enter a send-enabled API key to send carrier SMS.",
      });
      return;
    }
    if (recipients.length > 1000) {
      setSendResult({
        ok: false,
        kind: "error",
        text: "You can send to a maximum of 1,000 recipients at a time.",
      });
      return;
    }
    setIsSending(true);
    setSendResult(null);
    try {
      if (sendChannel === "sms") {
        const normalizedRecipients = recipients.map(normalizeIndianMobile);
        const validRecipients = normalizedRecipients.filter(
          (mobile): mobile is string => mobile !== null,
        );
        if (validRecipients.length !== recipients.length) {
          throw new Error(
            "Every SMS recipient must be a valid registered Indian mobile number.",
          );
        }
        if (new Set(validRecipients).size !== validRecipients.length) {
          throw new Error(
            "Duplicate mobile numbers found. Remove duplicates to avoid sending duplicate SMS.",
          );
        }
        const smsResults: Array<{
          recipient: string;
          status?: string;
          error?: string;
        }> = new Array(validRecipients.length);
        let nextRecipientIndex = 0;
        const sendSmsBatch = async () => {
          while (nextRecipientIndex < validRecipients.length) {
            const index = nextRecipientIndex;
            nextRecipientIndex += 1;
            const toUserId = validRecipients[index];
            try {
              const response = await fetch("/api/v1/messages/sms", {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${smsApiKey.trim()}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  adminId: template.adminId,
                  templateId: template._id,
                  language: activeLanguage,
                  toUserId,
                  variables: values,
                }),
              });
              const result = (await response.json().catch(() => null)) as {
                error?: string;
                message?: { status?: string };
              } | null;
              if (!response.ok) {
                smsResults[index] = {
                  recipient: toUserId,
                  error:
                    result?.error || `SMS request failed: ${response.status}`,
                };
              } else {
                smsResults[index] = {
                  recipient: toUserId,
                  status: result?.message?.status || "unknown",
                };
              }
            } catch (error: unknown) {
              smsResults[index] = {
                recipient: toUserId,
                error:
                  error instanceof Error ? error.message : "Network error",
              };
            }
          }
        };
        await Promise.all(
          Array.from(
            { length: Math.min(3, validRecipients.length) },
            () => sendSmsBatch(),
          ),
        );
        const failed = smsResults.filter((item) => item.error);
        const details = smsResults
          .map((item) =>
            item.error
              ? `${item.recipient}: failed (${item.error})`
              : `${item.recipient}: Twilio ${item.status}`,
          )
          .join("\n");
        setSendResult({
          ok: failed.length === 0,
          kind: failed.length === 0 ? "sent" : "error",
          text: `Twilio accepted ${validRecipients.length - failed.length} of ${validRecipients.length} SMS request(s). These are initial statuses, not final carrier delivery receipts. ${details}`,
        });
        return;
      }

      const response = await fetch("/api/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-hfconnect-primary-workspace-id": adminId,
        },
        body: JSON.stringify(requestPayload),
      });
      const result = (await response.json().catch(() => null)) as {
        error?: string;
        message?: unknown;
        jobId?: string;
        statusUrl?: string;
      } | null;
      if (!response.ok) {
        const errorMessage =
          result?.error === "One or more recipients do not exist"
            ? "One or more recipient numbers are not registered HansariaConnect accounts. Register them first; this API sends in-app chat messages, not carrier SMS."
            : result?.error || `Request failed: ${response.status}`;
        throw new Error(errorMessage);
      }
      setSendResult({
        ok: true,
        kind: isBulkSend ? "queued" : "sent",
        text:
          isBulkSend
            ? `Queued ${recipients.length} recipient(s). Job ID: ${result?.jobId || "unknown"}. Check ${result?.statusUrl || "the bulk job status endpoint"} for progress.`
            : "Message created. App notification follows the recipient's notification settings.",
      });
    } catch (error: unknown) {
      console.error("[admin] Template test send failed:", error);
      setSendResult({
        ok: false,
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Failed to send the test message.",
      });
    } finally {
      setIsSending(false);
    }
  };

  if (!template) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <h3 className="font-semibold text-slate-900 dark:text-slate-100">
          HFConnect Template
        </h3>
        <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-400">
          Create and save a template to preview it, test single or bulk sends,
          and copy ready-to-use API requests for your other app.
        </p>
        <button
          type="button"
          onClick={onCreateTemplate}
          className={`mt-3 rounded-lg px-4 py-2 text-sm font-semibold text-white ${accentSolid}`}
        >
          Create message template
        </button>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <header className="flex items-center gap-3 bg-[#075e54] px-5 py-4 text-white">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15">
          <MessageCircle className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">HFConnect Template</h3>
          <p className="mt-0.5 text-xs text-emerald-100">
            Incoming webhook · Your app to HansariaConnect
          </p>
        </div>
        <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
          API
        </span>
      </header>

      <div className="space-y-4 bg-[#efeae2] p-4 sm:p-6">
        <div className="mx-auto max-w-4xl space-y-4">
          <div className="rounded-2xl border border-white/70 bg-white/90 p-4 shadow-sm">
            <p className="text-sm font-semibold text-slate-900">
              Configure a webhook in your other app
            </p>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              When an event occurs, have your app&apos;s server send an HTTP
              POST with the template and recipient data. Keep the API key on
              your server and pass it as a Bearer token. Use this same endpoint
              for one or many recipients.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-md bg-emerald-100 px-2 py-1 font-bold text-emerald-800">
                POST
              </span>
              <code className="break-all rounded-md bg-slate-100 px-2 py-1 text-slate-800">
                {API_BASE_URL}/api/v1/messages
              </code>
            </div>
          </div>

          <div className="rounded-2xl border border-white/70 bg-white/90 p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  Connection values
                </h4>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  Profile ID maps to <code>adminId</code>; Template ID selects
                  the saved template. Send <code>toUserId</code> for one
                  recipient or <code>recipients</code> for a batch. HFConnect
                  stores the chat message/job and returns its JSON response;
                  keep the API key in your other app&apos;s server environment.
                </p>
              </div>
              <button
                type="button"
                onClick={copyConnectionDetails}
                className="rounded-lg bg-[#075e54] px-3 py-2 text-xs font-semibold text-white hover:bg-[#064e46]"
              >
                Copy connection values
              </button>
            </div>
            <pre className="mt-3 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">
              <code>{connectionDetails}</code>
            </pre>
            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
              <p className="rounded-lg bg-slate-100 p-2 text-slate-700">
                <span className="font-semibold">Profile ID:</span>{" "}
                <code className="break-all">{template.adminId}</code>
              </p>
              <p className="rounded-lg bg-slate-100 p-2 text-slate-700">
                <span className="font-semibold">Template ID:</span>{" "}
                <code className="break-all">{template._id}</code>
              </p>
            </div>
          </div>

      <div className="mt-4 grid gap-3 rounded-2xl border border-white/70 bg-white/90 p-4 shadow-sm sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
          Template
          <select
            value={template._id}
            onChange={(event) => setSelectedTemplateId(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {templates.map((item) => (
              <option key={item._id} value={item._id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
          Language
          <select
            value={activeLanguage}
            onChange={(event) => setLanguage(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {languages.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
      </div>

      {variableNames.length ? (
        <div className="mt-4 rounded-2xl border border-white/70 bg-white/90 p-4 shadow-sm">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Sample values
          </h4>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Your other app replaces each placeholder with real data when it
            sends.
          </p>
          <div className="mt-2 grid gap-2">
            {variableNames.map((name) => (
              <label
                key={name}
                className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800"
              >
                <code
                  className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold ${accentSoft} ${accent}`}
                >{`{{${name}}}`}</code>
                <input
                  value={sampleValues[`${template._id}:${name}`] ?? ""}
                  onChange={(event) =>
                    setSampleValues((previous) => ({
                      ...previous,
                      [`${template._id}:${name}`]: event.target.value,
                    }))
                  }
                  placeholder={`Example ${name}`}
                  className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </label>
            ))}
          </div>
        </div>
      ) : (
        <p className="mt-4 rounded-2xl border border-white/70 bg-white/90 px-4 py-3 text-xs text-slate-500 shadow-sm">
          This template has no placeholders.
        </p>
      )}

      <div className="mt-4 rounded-2xl border border-white/70 bg-white/90 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-900">
            WhatsApp-style app notification preview
          </h4>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-600">
            Preview
          </span>
        </div>
        <div className="mt-2 rounded-2xl bg-[#d7e3dc] p-4">
          <div className="mx-auto max-w-sm">
            <div className="rounded-2xl rounded-tr-sm bg-[#d9fdd3] px-3 py-2 shadow-sm">
              {renderedHeader && (
                <p className="text-[15px] font-semibold text-[#111b21]">
                  {renderedHeader}
                </p>
              )}
              {renderedBody && (
                <p className="mt-0.5 whitespace-pre-wrap text-sm leading-6 text-[#111b21]">
                  {renderedBody}
                </p>
              )}
              {renderedFooter && (
                <p className="mt-1 text-xs text-[#667781]">{renderedFooter}</p>
              )}
              <p className="mt-1 flex items-center justify-end gap-1 text-[11px] text-[#667781]">
                {clockTime}
                {sendResult?.kind === "sent" ? (
                  <CheckCheck className="h-3.5 w-3.5 text-[#53bdeb]" />
                ) : sendResult?.kind === "queued" ? (
                  <span className="font-medium">Queued</span>
                ) : (
                  <span>Preview only</span>
                )}
              </p>
            </div>
            {Boolean(template.buttons?.length) && (
              <div className="mt-1 grid gap-px overflow-hidden rounded-xl bg-[#e9edef]">
                {template.buttons?.map((button, index) => {
                  const Icon = buttonIcon[button.type];
                  return (
                    <span
                      key={`${button.type}-${index}`}
                      className="flex items-center justify-center gap-2 bg-white py-2 text-sm font-medium text-[#00a884]"
                    >
                      <Icon className="h-4 w-4" />
                      {button.label}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        <p className="mt-2 text-xs leading-5 text-slate-600">
          In-app sends create the chat message and alert. Carrier SMS sends
          use Twilio and report its initial status; that status is not a final
          delivery receipt.
        </p>
      </div>

      <div className="mt-4 rounded-2xl bg-slate-950 p-4 text-xs text-slate-100 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="font-semibold text-white">
            Connection methods · your app to HansariaConnect
          </h4>
          <button
            type="button"
            onClick={copyRequest}
            className="rounded-md bg-white px-3 py-1.5 font-semibold text-slate-900 hover:bg-slate-200"
          >
            Copy {connectionMethod} method
          </button>
        </div>
        <p className="mt-1 text-slate-300">
          Send a server-to-server HTTPS POST from your app. Choose the code
          style your app uses; the request includes this profile, template,
          language, and current recipient selection. The JSON body decides
          single versus bulk automatically: <code>toUserId</code> sends one;
          <code>recipients</code> queues a batch.
        </p>
        <div
          className="mt-3 flex flex-wrap gap-2"
          role="group"
          aria-label="Choose connection code method"
        >
          {(["JavaScript", "Python", "PHP", "cURL"] as const).map((method) => (
            <button
              key={method}
              type="button"
              onClick={() => setConnectionMethod(method)}
              aria-pressed={connectionMethod === method}
              className={`rounded-full px-3 py-1.5 font-semibold transition ${
                connectionMethod === method
                  ? "bg-emerald-300 text-slate-950"
                  : "border border-white/20 text-slate-200 hover:bg-white/10"
              }`}
            >
              {method}
            </button>
          ))}
        </div>
        <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/30 p-3">
          <code>{activeConnectionSnippet}</code>
        </pre>
        <p className="mt-2 min-h-5 text-slate-300" aria-live="polite">
          {copyStatus}
        </p>
      </div>

      <div className="mt-4 grid gap-3 rounded-2xl border border-white/70 bg-white/90 p-4 shadow-sm sm:grid-cols-2">
        <div className="sm:col-span-2">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Delivery channel
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(["in-app", "sms"] as const).map((channel) => (
              <button
                key={channel}
                type="button"
                onClick={() => {
                  setSendChannel(channel);
                  setSendResult(null);
                }}
                aria-pressed={sendChannel === channel}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                  sendChannel === channel
                    ? `${accentSolid} text-white`
                    : "border border-slate-300 text-slate-700 dark:border-slate-600 dark:text-slate-200"
                }`}
              >
                {channel === "sms" ? "Carrier SMS (up to 50)" : "In-app chat"}
              </button>
            ))}
          </div>
        </div>
        <div className="grid content-start gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
          <span>Recipients ({recipients.length})</span>
          <textarea
            value={recipient}
            onChange={(event) => {
              setRecipient(event.target.value);
              setSendResult(null);
            }}
            rows={3}
            className="rounded-lg border border-slate-300 px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            placeholder={
              sendChannel === "sms"
                ? "One registered mobile number"
                : "One mobile number, or multiple separated by commas/new lines"
            }
          />
          {sendChannel === "in-app" && (
            <button
              type="button"
              onClick={selectAllAccounts}
              disabled={isLoadingRecipients || isSending}
              className="justify-self-start rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {isLoadingRecipients
                ? "Loading accounts..."
                : "Select all workspace mobile numbers"}
            </button>
          )}
          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
            {sendChannel === "sms"
              ? "Sends up to 50 registered Indian mobile numbers directly through Twilio, without creating an in-app bulk job. Twilio charges may apply per SMS."
              : "One registered number sends one chat message. Two or more automatically queue a bulk job (up to 1,000 accounts), delivered one recipient at a time."}
          </span>
        </div>
        {sendChannel === "sms" ? (
          <label className="grid content-start gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
            Send-enabled API key
            <input
              type="password"
              autoComplete="off"
              value={smsApiKey}
              onChange={(event) => setSmsApiKey(event.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              placeholder="Paste API key"
            />
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              Used only for these requests and not saved. The template must be
              approved and Twilio must be configured on the server. Use this
              only on a trusted admin device. Keep this page open until all
              per-number results appear.
            </span>
          </label>
        ) : (
          <p className="rounded-lg bg-emerald-50 p-3 text-xs leading-5 text-emerald-900 sm:col-span-2">
            In-app test sends use this workspace&apos;s active primary API key
            and its bound sender account. The key secret stays on the server
            and is not exposed here.
          </p>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-[#f0f2f5] p-3">
        <button
          type="button"
          onClick={sendTestMessage}
          disabled={isSending || isLoadingRecipients}
          aria-busy={isSending}
          aria-label={
            sendChannel === "sms"
              ? `Send ${recipients.length} carrier SMS recipient(s)`
              : `Send to ${recipients.length} recipient(s)`
          }
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#00a884] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#008f72] disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {isSending ? (
            <LoaderCircle
              className="h-5 w-5 animate-spin"
              aria-hidden="true"
            />
          ) : (
            <Send className="h-5 w-5" aria-hidden="true" />
          )}
          {isSending
            ? sendChannel === "sms"
              ? "Sending SMS..."
              : "Sending..."
            : sendChannel === "sms"
              ? recipients.length > 1
                ? `Send ${recipients.length} SMS`
                : "Send SMS"
              : `Send to ${recipients.length}`}
        </button>
        <span
          aria-live="polite"
          className={`min-w-0 flex-1 break-words whitespace-pre-wrap text-sm ${
            sendResult
              ? sendResult.ok
                ? "text-emerald-800"
                : "text-red-700"
              : "text-slate-600"
          }`}
        >
          {isSending
            ? sendChannel === "sms"
              ? "Sending one SMS through Twilio..."
              : isBulkSend
              ? `Queueing ${recipients.length} chat messages for delivery...`
              : "Creating the chat message and notifying the recipient..."
            : sendResult?.text ||
              (sendChannel === "sms"
                ? "Enter one number and click Send SMS"
                : isBulkSend
                ? `Send to ${recipients.length} registered accounts`
                : "Send a test to one registered account")}
        </span>
      </div>
      <p className="mt-2 px-1 text-xs leading-5 text-slate-600">
        In-app chat mode sends HansariaConnect messages and alerts, not
        WhatsApp messages or carrier SMS. Carrier SMS mode sends up to 50
        individual SMS requests through Twilio, without using the in-app bulk
        queue. The SMS API key is used for those requests only and is not saved
        by HansariaConnect.
      </p>
        </div>
      </div>
    </section>
  );
}
