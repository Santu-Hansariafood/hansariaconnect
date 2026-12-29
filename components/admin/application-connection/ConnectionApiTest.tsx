"use client";

import { useEffect, useState } from "react";
import {
  getTemplateVariableNames,
  renderMessageTemplate,
} from "@/lib/messageTemplates";
import { getLocalizedTemplateText } from "@/lib/templateTranslations";

type WorkspaceApiKey = {
  _id: string;
  adminId: string;
  name: string;
  isActive: boolean;
  isPrimary: boolean;
  permissions: { sendMessage: boolean };
  expiresAt?: string;
  isExpired?: boolean;
  senderUserId?: string;
};

type AdminOption = {
  _id: string;
  userId: string;
  email: string;
};

type SenderAccountOption = {
  id: string;
  name: string;
  mobile: string;
  adminId: string;
};

type WorkspaceTemplate = {
  _id: string;
  adminId: string;
  name: string;
  body: string;
  subject?: string;
  header?: string;
  footer?: string;
  defaultLanguage?: string;
  translations?: Record<string, string>;
};

type ConnectionApiTestProps = {
  adminId: string;
  adminUserId: string;
  isSuperAdmin: boolean;
  admins: AdminOption[];
  apiKeys: WorkspaceApiKey[];
  templates: WorkspaceTemplate[];
  onKeyCreated: () => void;
};

const sampleMessage = "Hello, I am from Hansaria Connect.";

type RecipientResult = {
  recipient: string;
  success: boolean;
  messageId?: string;
  error?: string;
};

type ConnectionChecks = Record<string, "ok" | "failed" | "skipped">;

const requestTemplate = `curl -X POST "https://hfconnect.in/api/v1/messages/send" \\
  -H "Authorization: Bearer $HANSARIA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "toUserId": "REGISTERED_RECIPIENT_MOBILE",
    "text": "${sampleMessage}"
  }'`;

export default function ConnectionApiTest({
  adminId,
  adminUserId,
  isSuperAdmin,
  admins,
  apiKeys,
  templates,
  onKeyCreated,
}: ConnectionApiTestProps) {
  const [selectedAdminId, setSelectedAdminId] = useState(adminId);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [templateLanguage, setTemplateLanguage] = useState("");
  const [templateValues, setTemplateValues] = useState<Record<string, string>>(
    {},
  );
  const [apiKey, setApiKey] = useState("");
  const [senderUserId, setSenderUserId] = useState("");
  const [senderAccounts, setSenderAccounts] = useState<SenderAccountOption[]>([]);
  const [senderAccountsAdminId, setSenderAccountsAdminId] = useState("");
  const [senderAccountsError, setSenderAccountsError] = useState("");
  const [adminPhoneNumber, setAdminPhoneNumber] = useState("");
  const [selectedApiKeyId, setSelectedApiKeyId] = useState("");
  const [recipientInput, setRecipientInput] = useState("");
  const [messageText, setMessageText] = useState(sampleMessage);
  const [recipientResults, setRecipientResults] = useState<RecipientResult[]>([]);
  const [busy, setBusy] = useState<
    "key" | "check" | "send" | "bulk" | null
  >(null);
  const [testKeyCreated, setTestKeyCreated] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [keyCopyStatus, setKeyCopyStatus] = useState("");
  const selectedOwnerAdminId = selectedAdminId || adminId;
  const senderAccountsLoading =
    Boolean(selectedOwnerAdminId) &&
    senderAccountsAdminId !== selectedOwnerAdminId;
  const currentSenderAccountsError =
    senderAccountsAdminId === selectedOwnerAdminId ? senderAccountsError : "";
  useEffect(() => {
    if (!selectedOwnerAdminId) return;

    let cancelled = false;
    const loadSenderAccounts = async () => {
      try {
        const response = await fetch(
          `/api/admin/sender-accounts?adminId=${encodeURIComponent(selectedOwnerAdminId)}`,
          { cache: "no-store" },
        );
        const result = (await response.json().catch(() => null)) as {
          error?: string;
          adminPhoneNumber?: string;
          accounts?: SenderAccountOption[];
        } | null;
        if (!response.ok) {
          throw new Error(result?.error || "Failed to load sender accounts.");
        }
        if (!cancelled) {
          setSenderAccounts(result?.accounts || []);
          setAdminPhoneNumber(result?.adminPhoneNumber || "");
          setSenderAccountsAdminId(selectedOwnerAdminId);
          setSenderAccountsError("");
        }
      } catch (cause: unknown) {
        console.error("[admin] Failed to load sender accounts:", cause);
        if (!cancelled) {
          setSenderAccounts([]);
          setAdminPhoneNumber("");
          setSenderAccountsAdminId(selectedOwnerAdminId);
          setSenderAccountsError(
            cause instanceof Error
              ? cause.message
              : "Failed to load sender accounts.",
          );
        }
      }
    };

    void loadSenderAccounts();
    return () => {
      cancelled = true;
    };
  }, [selectedOwnerAdminId]);

  const activeSendKeys = apiKeys.filter(
    (key) =>
      key.adminId === selectedOwnerAdminId &&
      key.isActive &&
      !key.isExpired &&
      key.permissions.sendMessage,
  );
  const primarySendKey = activeSendKeys.find((key) => key.isPrimary);
  const availableSenderAccounts =
    senderAccountsAdminId === selectedOwnerAdminId ? senderAccounts : [];
  const effectiveSelectedApiKeyId =
    selectedApiKeyId ||
    primarySendKey?._id ||
    (activeSendKeys.length === 1 ? activeSendKeys[0]._id : "");
  const selectedApiKey = activeSendKeys.find(
    (key) => key._id === effectiveSelectedApiKeyId,
  );
  const usesPrimarySession = Boolean(selectedApiKey?.isPrimary);
  const activeSenderUserId =
    selectedApiKey?.senderUserId || senderUserId;
  const activeAdminPhoneNumber =
    senderAccountsAdminId === selectedOwnerAdminId ? adminPhoneNumber : "";
  const availableTemplates = templates.filter(
    (template) => template.adminId === selectedOwnerAdminId,
  );
  const selectedTemplate =
    selectedTemplateId === "plain-text"
      ? null
      : availableTemplates.find(
          (template) => template._id === selectedTemplateId,
        ) ||
        availableTemplates[0] ||
        null;
  const templateLanguages = selectedTemplate
    ? Array.from(
        new Set([
          selectedTemplate.defaultLanguage || "en",
          ...Object.keys(selectedTemplate.translations || {}),
        ]),
      )
    : [];
  const activeTemplateLanguage = templateLanguages.includes(templateLanguage)
    ? templateLanguage
    : templateLanguages[0] || "en";
  const localizedTemplateBody = selectedTemplate
    ? getLocalizedTemplateText(
        selectedTemplate.body,
        selectedTemplate.translations,
        activeTemplateLanguage,
      )
    : "";
  const templateHeader =
    selectedTemplate?.subject || selectedTemplate?.header || "";
  const templateVariableNames = selectedTemplate
    ? getTemplateVariableNames(
        [templateHeader, localizedTemplateBody, selectedTemplate.footer]
          .filter(Boolean)
          .join("\n"),
      )
    : [];
  const testTemplateVariables = Object.fromEntries(
    templateVariableNames.map((name) => [
      name,
      templateValues[
        `${selectedTemplate?._id}:${activeTemplateLanguage}:${name}`
      ] ?? `Example ${name}`,
    ]),
  );
  const renderedTemplatePreview = selectedTemplate
    ? renderMessageTemplate(
        [templateHeader, localizedTemplateBody, selectedTemplate.footer]
          .filter(Boolean)
          .join("\n"),
        testTemplateVariables,
      ).text
    : "";
  const isRateTemplate = [
    "commodity",
    "company",
    "location",
    "rate",
    "quantity",
    "updated",
  ].every((name) => templateVariableNames.includes(name));
  const variableMapper = isRateTemplate
    ? `function mapTemplateVariables(rate) {
  return {
    commodity: rate.commodity || "",
    company: rate.group || "",
    location: rate.origin || "",
    rate: String(rate.rate ?? ""),
    quantity: String(rate.quantity ?? ""),
    updated: rate.endTime || ""
  };
}`
    : templateVariableNames.length
      ? `function mapTemplateVariables(record) {
  return {
${templateVariableNames
  .map(
    (name) =>
      `    ${JSON.stringify(name)}: record[${JSON.stringify(name)}] ?? "",`,
  )
  .join("\n")}
  };
}`
      : "function mapTemplateVariables() { return {}; }";
  const variableSource = isRateTemplate ? "rate" : "record";
  const integrationEnvironment = `HANSARIA_API_BASE_URL=https://hfconnect.in/api/v1
HANSARIA_API_URL=https://hfconnect.in/api/v1/messages
HANSARIA_SEND_ENDPOINT=https://hfconnect.in/api/v1/messages/send
HANSARIA_BULK_ENDPOINT=https://hfconnect.in/api/v1/messages/bulk
HANSARIA_API_KEY=PASTE_YOUR_ACTIVE_KEY_SECRET_HERE
HANSARIA_ADMIN_ID=${selectedOwnerAdminId}
HANSARIA_SENDER_USER_ID=${activeSenderUserId || "YOUR_BOUND_CHAT_USER_ID"}
HANSARIA_TEMPLATE_ID=${selectedTemplate?._id || "SELECT_A_SAVED_TEMPLATE"}
HANSARIA_TEMPLATE_LANGUAGE=${activeTemplateLanguage}`;
  const integrationJavaScript = `const API_URL =
  process.env.HANSARIA_API_URL ||
  "https://hfconnect.in/api/v1/messages";

${variableMapper}

async function sendTemplate({ toUserId, recipients, variables = {} }) {
  const apiKey = process.env.HANSARIA_API_KEY;
  const adminId = process.env.HANSARIA_ADMIN_ID;
  const fromUserId = process.env.HANSARIA_SENDER_USER_ID;
  const templateId = process.env.HANSARIA_TEMPLATE_ID;
  const language = process.env.HANSARIA_TEMPLATE_LANGUAGE || "en";

  if (!apiKey || !adminId || !templateId) {
    throw new Error("Set HANSARIA_API_KEY, HANSARIA_ADMIN_ID, and HANSARIA_TEMPLATE_ID on the server.");
  }
  if (!fromUserId || fromUserId === "YOUR_BOUND_CHAT_USER_ID") {
    throw new Error("Set HANSARIA_SENDER_USER_ID to an existing chat account ID, or bind a sender to the API key.");
  }
  if (!Array.isArray(recipients) && !toUserId) {
    throw new Error("Provide toUserId or recipients.");
  }
  if (Array.isArray(recipients) && recipients.length === 0) {
    throw new Error("Provide at least one recipient.");
  }

  const common = { adminId, fromUserId, templateId };
  const payload = Array.isArray(recipients)
    ? {
        ...common,
        recipients: recipients.map((item) => {
          const recipient =
            typeof item === "string" ? { toUserId: item } : item;
          return {
            toUserId: recipient.toUserId,
            language: recipient.language || language,
            variables: recipient.variables || variables,
          };
        }),
      }
    : { ...common, toUserId, language, variables };

  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || \`HansariaConnect request failed: \${response.status}\`);
  }
  return result;
}

// Single: await sendTemplate({ toUserId: "REGISTERED_RECIPIENT_MOBILE", variables: mapTemplateVariables(${variableSource}) });
// Bulk: await sendTemplate({ recipients: yourRecords.map((item) => ({ toUserId: item.mobile, variables: mapTemplateVariables(item${isRateTemplate ? ".rate" : ""}) })) });`;
  const connectionCheckCommand = `curl -sS -H "Authorization: Bearer $HANSARIA_API_KEY" "https://hfconnect.in/api/v1/connection/test?adminId=${encodeURIComponent(selectedOwnerAdminId)}&templateId=${encodeURIComponent(selectedTemplate?._id || "")}${activeSenderUserId ? `&senderUserId=${encodeURIComponent(activeSenderUserId)}` : ""}"`;
  const [connectionChecks, setConnectionChecks] =
    useState<ConnectionChecks | null>(null);

  const requestHeaders = () => ({
    "Content-Type": "application/json",
    ...(usesPrimarySession
      ? { "x-hfconnect-primary-workspace-id": selectedOwnerAdminId }
      : { Authorization: `Bearer ${apiKey.trim()}` }),
  });

  const checkConnection = async () => {
    if (!effectiveSelectedApiKeyId) {
      setError("Select an active send-enabled workspace key.");
      return;
    }
    if (!usesPrimarySession && !apiKey.trim() && !testKeyCreated) {
      setError("Paste the selected key's secret or create a test key.");
      return;
    }
    if (!activeSenderUserId.trim()) {
      setError("Select or bind a sender chat account before checking.");
      return;
    }

    setBusy("check");
    setError("");
    setStatus("");
    setConnectionChecks(null);
    const query = new URLSearchParams({
      adminId: selectedOwnerAdminId,
      senderUserId: activeSenderUserId.trim(),
      expectedApiKeyId: effectiveSelectedApiKeyId,
    });
    if (selectedTemplate) {
      query.set("templateId", selectedTemplate._id);
    }
    try {
      const response = await fetch(
        `/api/v1/connection/test?${query.toString()}`,
        { headers: requestHeaders(), cache: "no-store" },
      );
      const result = (await response.json().catch(() => null)) as {
        success?: boolean;
        error?: string;
        message?: string;
        checks?: ConnectionChecks;
      } | null;
      setConnectionChecks(result?.checks || null);
      if (!response.ok || !result?.success) {
        throw new Error(result?.error || `Check failed: ${response.status}`);
      }
      setStatus(result.message || "Connection check passed.");
    } catch (cause: unknown) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Failed to check the workspace connection.",
      );
    } finally {
      setBusy(null);
    }
  };

  const createTestKey = async () => {
    if (!activeSenderUserId.trim()) {
      setError("Select an existing sender account before creating a test key.");
      return;
    }
    setBusy("key");
    setError("");
    setStatus("");
    try {
      const response = await fetch("/api/admin/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Connection test (24 hours)",
          adminId: selectedOwnerAdminId,
          senderUserId: activeSenderUserId.trim(),
          testOnly: true,
        }),
      });
      const result = (await response.json().catch(() => null)) as {
        error?: string;
        apiKey?: { _id?: string; key?: string };
      } | null;
      if (!response.ok) {
        throw new Error(result?.error || `Key request failed: ${response.status}`);
      }
      if (!result?.apiKey?._id || !result.apiKey.key) {
        throw new Error("The key was created, but the secret was not returned.");
      }
      setApiKey(result.apiKey.key);
      setSelectedApiKeyId(result.apiKey._id);
      setTestKeyCreated(true);
      setStatus(
        "A send-only key bound to this sender was created for this workspace. It expires in 24 hours; copy it now because it cannot be shown again.",
      );
      onKeyCreated();
    } catch (cause: unknown) {
      console.error("[admin] Failed to create connection test key:", cause);
      setError(
        cause instanceof Error
          ? cause.message
          : "Failed to create a connection test key.",
      );
    } finally {
      setBusy(null);
    }
  };

  const sendTestMessage = async () => {
    if (!usesPrimarySession && !apiKey.trim() && !testKeyCreated) {
      setError(
        effectiveSelectedApiKeyId
          ? "Paste the secret for the selected active key, or create a new test key."
          : "Select an active key or create a new test key.",
      );
      return;
    }
    if (!selectedTemplate && !messageText.trim()) {
      setError("Enter a message before sending.");
      return;
    }
    if (!effectiveSelectedApiKeyId) {
      setError("Select an active send-enabled workspace key.");
      return;
    }
    if (!activeSenderUserId.trim()) {
      setError("Select an existing sender account.");
      return;
    }
    const recipients = recipientInput
      .split(/[\n,;]+/)
      .map((recipient) => recipient.trim())
      .filter(Boolean);
    if (!recipients.length) {
      setError("Enter at least one recipient's registered mobile number.");
      return;
    }
    if (recipients.length > 10) {
      setError("You can test up to 10 recipients at a time.");
      return;
    }

    setBusy("send");
    setError("");
    setStatus("");
    setConnectionChecks(null);
    setRecipientResults([]);
    const results: RecipientResult[] = [];
    try {
      for (const recipient of Array.from(new Set(recipients))) {
        try {
          const response = await fetch("/api/v1/messages/send", {
            method: "POST",
            headers: requestHeaders(),
            body: JSON.stringify({
              fromUserId: activeSenderUserId.trim(),
              toUserId: recipient,
              ...(selectedTemplate
                ? {
                    templateId: selectedTemplate._id,
                    language: activeTemplateLanguage,
                    variables: testTemplateVariables,
                  }
                : { text: messageText.trim() }),
              expectedApiKeyId: effectiveSelectedApiKeyId,
            }),
          });
          const result = (await response.json().catch(() => null)) as {
            success?: boolean;
            error?: string;
            message?: { id?: string };
          } | null;
          if (!response.ok || !result?.success) {
            results.push({
              recipient,
              success: false,
              error:
                result?.error || `Message request failed: ${response.status}`,
            });
          } else {
            results.push({
              recipient,
              success: true,
              messageId: result.message?.id,
            });
          }
        } catch (cause: unknown) {
          results.push({
            recipient,
            success: false,
            error:
              cause instanceof Error
                ? cause.message
                : "Failed to send the test message.",
          });
        }
      }
    } finally {
      setRecipientResults(results);
      const sentCount = results.filter((result) => result.success).length;
      setStatus(
        `${sentCount} of ${results.length} in-app chat message(s) created. Check each recipient's chat; this does not send carrier SMS.`,
      );
      setBusy(null);
    }
  };

  const sendBulkTestMessage = async () => {
    if (!usesPrimarySession && !apiKey.trim() && !testKeyCreated) {
      setError(
        effectiveSelectedApiKeyId
          ? "Paste the secret for the selected active key, or create a new test key."
          : "Select an active key or create a new test key.",
      );
      return;
    }
    if (!selectedTemplate && !messageText.trim()) {
      setError("Enter a message before sending.");
      return;
    }
    if (!effectiveSelectedApiKeyId) {
      setError("Select an active send-enabled workspace key.");
      return;
    }
    if (!activeSenderUserId.trim()) {
      setError("Select an existing sender account.");
      return;
    }

    const recipients = Array.from(
      new Set(
        recipientInput
          .split(/[\n,;]+/)
          .map((recipient) => recipient.trim())
          .filter(Boolean),
      ),
    );
    if (!recipients.length) {
      setError("Enter at least one recipient's registered mobile number.");
      return;
    }
    if (recipients.length > 10) {
      setError("You can test a bulk batch of up to 10 recipients here.");
      return;
    }

    setBusy("bulk");
    setError("");
    setStatus("");
    setConnectionChecks(null);
    setRecipientResults([]);
    try {
      const response = await fetch("/api/v1/messages/bulk", {
        method: "POST",
        headers: requestHeaders(),
        body: JSON.stringify({
          expectedApiKeyId: effectiveSelectedApiKeyId,
          fromUserId: activeSenderUserId.trim(),
          ...(selectedTemplate
            ? {
                templateId: selectedTemplate._id,
                recipients: recipients.map((toUserId) => ({
                  toUserId,
                  language: activeTemplateLanguage,
                  variables: testTemplateVariables,
                })),
              }
            : {
                text: messageText.trim(),
                recipients: recipients.map((toUserId) => ({ toUserId })),
              }),
        }),
      });
      const result = (await response.json().catch(() => null)) as {
        success?: boolean;
        error?: string;
        queued?: number;
        skipped?: number;
        jobId?: string;
      } | null;
      if (!response.ok || !result?.success) {
        throw new Error(
          result?.error || `Bulk request failed: ${response.status}`,
        );
      }
      if (!result.jobId) {
        throw new Error(
          "No bulk job was created. Check that recipients are registered and are not the sender account.",
        );
      }
      const queuedCount = result.queued ?? recipients.length;
      const skippedCount = result.skipped ?? 0;
      setStatus(
        `Queued ${queuedCount} recipient(s); skipped ${skippedCount} unregistered or ineligible recipient(s). Job ${result.jobId} will appear under In-app message history > Bulk send jobs.`,
      );
    } catch (cause: unknown) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Failed to queue the bulk test.",
      );
    } finally {
      setBusy(null);
    }
  };

  const copyRequestTemplate = async () => {
    try {
      await navigator.clipboard.writeText(requestTemplate);
      setCopyStatus("Request template copied.");
    } catch {
      setCopyStatus("Copy failed. Select the request and copy it manually.");
    }
  };

  const copyIntegrationText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(`${label} copied.`);
    } catch {
      setCopyStatus(`Copy failed. Select the ${label.toLowerCase()} and copy it manually.`);
    }
  };

  const copyApiKey = async () => {
    try {
      await navigator.clipboard.writeText(apiKey);
      setKeyCopyStatus("Key copied.");
    } catch {
      setKeyCopyStatus("Copy failed. Select the key field and copy it manually.");
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div>
        <h3 className="font-semibold text-slate-900 dark:text-slate-100">
          Send in-app messages
        </h3>
        <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-400">
          These tools test HansariaConnect in-app chat delivery, not carrier
          SMS. The active primary key is selected by default and used through
          your authenticated admin session; other keys require their secret.
          Super admins can select a workspace; admins see their own. Use
          registered recipients, then run a connection check (no message is
          sent) or explicitly send a test chat message.
        </p>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {isSuperAdmin && (
          <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200 sm:col-span-2">
            Admin workspace
            <select
              value={selectedOwnerAdminId}
              onChange={(event) => {
                setSelectedAdminId(event.target.value);
                setApiKey("");
                setSenderUserId("");
                setSelectedApiKeyId("");
                setTestKeyCreated(false);
                setConnectionChecks(null);
                setRecipientResults([]);
                setError("");
                setStatus("");
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value={adminId}>
                Your Super Admin workspace ({adminUserId})
              </option>
              {admins
                .filter((admin) => admin._id !== adminId)
                .map((admin) => (
                  <option key={admin._id} value={admin._id}>
                    {admin.userId} - {admin.email}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200 sm:col-span-2">
          Active workspace API key
          <select
            value={effectiveSelectedApiKeyId}
            onChange={(event) => {
              const nextKey = activeSendKeys.find(
                (key) => key._id === event.target.value,
              );
              setSelectedApiKeyId(event.target.value);
              setApiKey("");
              setTestKeyCreated(false);
              setKeyCopyStatus("");
              setConnectionChecks(null);
              setSenderUserId(nextKey?.senderUserId || "");
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="">Select an active key</option>
            {activeSendKeys.map((key) => (
              <option key={key._id} value={key._id}>
                {key.name}
                {key.isPrimary ? " - Primary" : ""}
                {` - ID ${key._id.slice(-6)}`}
                {key.expiresAt
                  ? ` - expires ${new Date(key.expiresAt).toLocaleDateString()}`
                  : " - no expiry"}
              </option>
            ))}
            {testKeyCreated &&
              selectedApiKeyId &&
              !activeSendKeys.some(
                (key) => key._id === selectedApiKeyId,
              ) && (
                <option value={selectedApiKeyId}>
                  Temporary test key - just created
                </option>
              )}
          </select>
          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
            {activeSendKeys.length
              ? usesPrimarySession
                ? "The primary key is selected by default. It is used through your authenticated admin session; its secret is not exposed."
                : "Select an active key and provide its secret below. The ID suffix and primary label help distinguish keys."
              : "No active send-enabled keys found in this workspace. Create a temporary test key below."}
          </span>
        </label>
        <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
          Chat sender account (internal)
          <select
            value={activeSenderUserId}
            onChange={(event) => setSenderUserId(event.target.value)}
            disabled={
              senderAccountsLoading ||
              testKeyCreated ||
              Boolean(selectedApiKey?.senderUserId)
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="">
              {senderAccountsLoading
                ? "Loading sender accounts..."
                : "Select a registered sender phone"}
            </option>
            {activeSenderUserId &&
              !availableSenderAccounts.some(
                (account) => account.id === activeSenderUserId,
              ) && (
                <option value={activeSenderUserId}>
                  Bound sender (phone number unavailable)
                </option>
              )}
            {availableSenderAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.mobile}
              </option>
            ))}
          </select>
          {currentSenderAccountsError ? (
            <span className="text-xs font-normal text-red-600 dark:text-red-300">
              {currentSenderAccountsError}
            </span>
          ) : !senderAccountsLoading && availableSenderAccounts.length === 0 ? (
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              No sender accounts are available in this workspace.
            </span>
          ) : null}
          {testKeyCreated && (
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              This test key is bound to the sender shown here.
            </span>
          )}
          {!testKeyCreated && selectedApiKey?.senderUserId && (
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              This key is bound to the sender shown here.
            </span>
          )}
        </label>
        <div className="grid gap-3 rounded-lg bg-slate-50 p-3 sm:col-span-2 sm:grid-cols-2 dark:bg-slate-800">
          <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
            Workspace Admin ID
            <input
              readOnly
              value={selectedOwnerAdminId}
              placeholder="Unavailable"
              className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 font-mono text-xs font-normal dark:border-slate-700 dark:bg-slate-900"
            />
          </label>
          <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
            Sender phone number (fixed from Admin Profile)
            <input
              readOnly
              value={activeAdminPhoneNumber}
              placeholder="Not set in Admin Profile"
              className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-900"
            />
          </label>
          <p className="text-xs leading-5 text-slate-500 dark:text-slate-400 sm:col-span-2">
            This phone number is read from the selected workspace&apos;s Admin
            Profile and does not change when the internal chat sender account
            is selected.
          </p>
        </div>
        <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
          Template to test
          <select
            value={
              selectedTemplateId === "plain-text"
                ? "plain-text"
                : selectedTemplate?._id || "plain-text"
            }
            onChange={(event) => {
              setSelectedTemplateId(event.target.value);
              setTemplateLanguage("");
              setConnectionChecks(null);
              setError("");
              setStatus("");
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="plain-text">Plain text (no template)</option>
            {availableTemplates.map((template) => (
              <option key={template._id} value={template._id}>
                {template.name}
              </option>
            ))}
          </select>
          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
            Choose a saved template to validate it and send it with test values.
          </span>
        </label>
        {selectedTemplate && (
          <>
            <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
              Template language
              <select
                value={activeTemplateLanguage}
                onChange={(event) => setTemplateLanguage(event.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {templateLanguages.map((language) => (
                  <option key={language} value={language}>
                    {language}
                  </option>
                ))}
              </select>
            </label>
            {templateVariableNames.length > 0 && (
              <div className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:col-span-2 dark:bg-slate-800">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Test template variables
                </p>
                {templateVariableNames.map((name) => {
                  const key = `${selectedTemplate._id}:${activeTemplateLanguage}:${name}`;
                  return (
                    <label
                      key={key}
                      className="grid gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 sm:grid-cols-[auto_1fr] sm:items-center"
                    >
                      <code>{`{{${name}}}`}</code>
                      <input
                        value={templateValues[key] ?? `Example ${name}`}
                        onChange={(event) =>
                          setTemplateValues((previous) => ({
                            ...previous,
                            [key]: event.target.value,
                          }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal dark:border-slate-700 dark:bg-slate-900"
                      />
                    </label>
                  );
                })}
              </div>
            )}
            <div className="rounded-lg border border-slate-200 bg-white p-3 sm:col-span-2 dark:border-slate-700 dark:bg-slate-900">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Rendered template preview
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-100">
                {renderedTemplatePreview}
              </p>
            </div>
          </>
        )}
        <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
          Add a registered recipient
          <select
            value=""
            onChange={(event) => {
              const mobile = event.target.value;
              if (!mobile) return;
              const currentRecipients = recipientInput
                .split(/[\n,;]+/)
                .map((recipient) => recipient.trim())
                .filter(Boolean);
              if (!currentRecipients.includes(mobile)) {
                setRecipientInput([...currentRecipients, mobile].join(", "));
              }
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="">Select a workspace mobile number</option>
            {availableSenderAccounts.map((account) => (
              <option key={account.id} value={account.mobile}>
                {account.name} - {account.mobile}
              </option>
            ))}
          </select>
          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
            Selecting an account adds its mobile number to the recipient list.
          </span>
        </label>
        <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
          Recipient mobile numbers
          <textarea
            value={recipientInput}
            onChange={(event) => setRecipientInput(event.target.value)}
            rows={3}
            maxLength={400}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            placeholder={"Registered mobile number, one per line"}
          />
          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
            Separate registered mobile numbers with a new line, comma, or
            semicolon. Up to 10 per test. New recipients must be onboarded
            first.
          </span>
        </label>
        {!selectedTemplate && (
          <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200 sm:col-span-2">
            Message
            <textarea
              value={messageText}
              onChange={(event) => setMessageText(event.target.value)}
              rows={4}
              maxLength={10000}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              placeholder="Type the message to send"
            />
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              Each recipient with a registered HansariaConnect account receives this as an in-app chat message.
            </span>
          </label>
        )}
        {usesPrimarySession ? (
          <p className="rounded-lg bg-emerald-50 p-3 text-xs leading-5 text-emerald-900 sm:col-span-2">
            The active primary key is used server-side for the connection
            check and test sends. Its secret is not retrieved or exposed.
          </p>
        ) : (
          <label className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200 sm:col-span-2">
            Workspace API key
            <span className="flex flex-wrap gap-2">
              <input
                type="password"
                autoComplete="off"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value.trim())}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                placeholder={
                  effectiveSelectedApiKeyId
                    ? "Paste the selected key's secret, or create a test key"
                    : "Select an active key or create a test key"
                }
              />
              <button
                type="button"
                onClick={copyApiKey}
                disabled={!apiKey}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:text-slate-200"
              >
                Copy key
              </button>
            </span>
            <span aria-live="polite" className="min-h-4 text-xs font-normal text-slate-500 dark:text-slate-400">
              {keyCopyStatus ||
                (testKeyCreated
                  ? "The generated key is already selected for sending; no paste is needed."
                  : effectiveSelectedApiKeyId
                    ? "Existing non-primary keys require their secret; it cannot be retrieved."
                    : "Select an active key and paste its secret, or create a 24-hour key below.")}
            </span>
          </label>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {!usesPrimarySession && (
          <button
            type="button"
            onClick={createTestKey}
            disabled={
              busy !== null ||
              !selectedOwnerAdminId ||
              testKeyCreated ||
              Boolean(apiKey.trim())
            }
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:text-slate-200"
          >
            {busy === "key"
              ? "Creating key..."
              : testKeyCreated
                ? "Test key created"
                : "Create and use 24-hour test key"}
          </button>
        )}
        <button
          type="button"
          onClick={checkConnection}
          disabled={busy !== null || !effectiveSelectedApiKeyId}
          className="rounded-lg border border-indigo-300 px-4 py-2 text-sm font-semibold text-indigo-800 disabled:cursor-not-allowed disabled:opacity-50 dark:border-indigo-700 dark:text-indigo-300"
        >
          {busy === "check" ? "Checking..." : "Check connection (sends nothing)"}
        </button>
        <button
          type="button"
          onClick={sendTestMessage}
          disabled={busy !== null}
          className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {busy === "send" ? "Sending..." : "Send test chat message(s)"}
        </button>
        <button
          type="button"
          onClick={sendBulkTestMessage}
          disabled={busy !== null}
          className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {busy === "bulk" ? "Queueing bulk..." : "Queue test chat batch"}
        </button>
        <span
          aria-live="polite"
          className={`text-sm ${error ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300"}`}
        >
          {error || status}
        </span>
      </div>

      {connectionChecks && (
        <ul
          className="mt-3 grid gap-2 sm:grid-cols-2"
          aria-label="Connection check results"
        >
          {Object.entries(connectionChecks).map(([name, check]) => (
            <li
              key={name}
              className={`rounded-lg px-3 py-2 text-sm ${
                check === "ok"
                  ? "bg-emerald-50 text-emerald-800"
                  : check === "failed"
                    ? "bg-red-50 text-red-800"
                    : "bg-slate-100 text-slate-600"
              }`}
            >
              <span className="font-semibold">{name}:</span> {check}
            </li>
          ))}
        </ul>
      )}

      {recipientResults.length > 0 && (
        <ul className="mt-4 space-y-2">
          {recipientResults.map((result, index) => (
            <li
              key={`${result.recipient}-${index}`}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="break-all text-slate-800 dark:text-slate-100">
                  {result.recipient}
                </span>
                <span
                  className={
                    result.success
                      ? "font-semibold text-emerald-700 dark:text-emerald-300"
                      : "font-semibold text-red-700 dark:text-red-300"
                  }
                >
                  {result.success ? "Created in chat" : "Failed"}
                </span>
              </div>
              {result.error && (
                <p className="mt-1 text-xs text-red-700 dark:text-red-300">
                  {result.error}
                </p>
              )}
              {result.messageId && (
                <p className="mt-1 break-all text-xs text-slate-500 dark:text-slate-400">
                  Message ID: {result.messageId}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">
        New test keys are workspace-scoped, bound to the sender above,
        send-only, expire after 24 hours, and are shown only once. The entered
        key stays in this page&apos;s temporary state and is not saved by
        HansariaConnect. It still uses one of the workspace&apos;s three key
        slots, so delete it from API key settings after testing.
      </p>

      {selectedTemplate && (
        <div className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
          <div>
            <h4 className="font-semibold text-emerald-950 dark:text-emerald-100">
              Copy-paste setup for your other app
            </h4>
            <p className="mt-1 text-sm leading-5 text-emerald-900 dark:text-emerald-200">
              Copy the <code>.env</code> block into the other app&apos;s server
              project root, replace the API-key placeholder with your active
              key secret, and restart that app. Never put this secret in
              browser/client code or commit the .env file. The secret is never
              copied from HansariaConnect.
              The request automatically uses single delivery for{" "}
              <code>toUserId</code> or bulk delivery for{" "}
              <code>recipients</code>. Use a key with its sender account bound
              in Workspace keys, and adapt the sample recipient/data names to
              your app.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                void copyIntegrationText(integrationEnvironment, ".env settings")
              }
              className="rounded-lg bg-emerald-800 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
            >
              Copy .env settings
            </button>
            <button
              type="button"
              onClick={() =>
                void copyIntegrationText(integrationJavaScript, "JavaScript helper")
              }
              className="rounded-lg border border-emerald-800 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 dark:text-emerald-100 dark:hover:bg-emerald-900/40"
            >
              Copy JavaScript helper
            </button>
            <button
              type="button"
              onClick={() =>
                void copyIntegrationText(
                  connectionCheckCommand,
                  "connection check command",
                )
              }
              className="rounded-lg border border-emerald-800 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 dark:text-emerald-100 dark:hover:bg-emerald-900/40"
            >
              Copy no-send connection check
            </button>
          </div>
          <details>
            <summary className="cursor-pointer text-xs font-semibold text-emerald-950 dark:text-emerald-100">
              Preview copy-paste files
            </summary>
            <p className="mt-3 text-xs font-semibold text-emerald-950 dark:text-emerald-100">
              .env
            </p>
            <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">
              <code>{integrationEnvironment}</code>
            </pre>
            <p className="mt-3 text-xs font-semibold text-emerald-950 dark:text-emerald-100">
              JavaScript
            </p>
            <pre className="mt-1 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">
              <code>{integrationJavaScript}</code>
            </pre>
            <p className="mt-3 text-xs font-semibold text-emerald-950 dark:text-emerald-100">
              Verify connection (sends no message)
            </p>
            <pre className="mt-1 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">
              <code>{connectionCheckCommand}</code>
            </pre>
          </details>
          <p aria-live="polite" className="min-h-4 text-xs text-emerald-900 dark:text-emerald-200">
            {copyStatus}
          </p>
        </div>
      )}

      <div className="mt-4 rounded-xl bg-slate-950 p-4 text-xs text-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="font-semibold text-white">Sample request template</h4>
          <button
            type="button"
            onClick={copyRequestTemplate}
            className="rounded-md bg-white px-3 py-1.5 font-semibold text-slate-900 hover:bg-slate-200"
          >
            Copy request
          </button>
        </div>
        <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-black/30 p-3">
          <code>{requestTemplate}</code>
        </pre>
        <p aria-live="polite" className="mt-2 min-h-5 text-slate-300">
          {copyStatus}
        </p>
      </div>
    </section>
  );
}
