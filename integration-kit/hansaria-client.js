/**
 * HansariaConnect / HFConnect messaging client
 * -------------------------------------------
 * Zero-dependency client you can copy into any Node.js app (Node 18+).
 * It uses the built-in global `fetch`, so there is nothing to install.
 *
 * Everything is configured through environment variables, exactly like the
 * WhatsApp Cloud API:
 *
 *   HANSARIA_BASE_URL=https://hfconnect.in     # your server
 *   HANSARIA_API_KEY=xxxxx                     # the API key secret (shown once)
 *   HANSARIA_SENDER_USER_ID=                    # optional sender chat account id
 *
 * Quick use:
 *
 *   import { createHansariaClient } from "./hansaria-client.js";
 *   const client = createHansariaClient();          // reads the env vars above
 *   await client.checkConnection();                 // verify the key first
 *   await client.sendMessage({ to: "9876543210", text: "Hello" });
 */

const DEFAULT_BASE_URL = "http://localhost:4000";
const DEFAULT_TIMEOUT_MS = 30_000;

/** Error thrown for any failed API call. Carries the HTTP status and body. */
export class HansariaApiError extends Error {
  constructor(message, { status, body } = {}) {
    super(message);
    this.name = "HansariaApiError";
    this.status = status;
    this.body = body;
  }
}

/**
 * Create a client.
 * @param {object} [options]
 * @param {string} [options.baseUrl]      API server root, e.g. https://hfconnect.in
 * @param {string} [options.apiKey]       API key secret from Admin -> API Keys
 * @param {string} [options.senderUserId] Chat account id bound as the sender
 * @param {number} [options.timeoutMs]    Per-request timeout (default 30s)
 */
export function createHansariaClient(options = {}) {
  const baseUrl =
    options.baseUrl || process.env.HANSARIA_BASE_URL || DEFAULT_BASE_URL;
  const apiKey = options.apiKey || process.env.HANSARIA_API_KEY;
  const senderUserId =
    options.senderUserId || process.env.HANSARIA_SENDER_USER_ID || "";
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;

  if (!apiKey) {
    throw new Error(
      "Missing API key. Set HANSARIA_API_KEY in your .env (or pass { apiKey }).",
    );
  }

  const root = baseUrl.replace(/\/+$/, "");

  async function request(path, { method = "GET", body, query } = {}) {
    const url = new URL(root + path);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null && value !== "") {
          url.searchParams.set(key, String(value));
        }
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (error) {
      clearTimeout(timer);
      if (error && error.name === "AbortError") {
        throw new HansariaApiError(
          `Request timed out after ${timeoutMs}ms. The server is slow or unreachable.`,
        );
      }
      throw new HansariaApiError(
        `Could not reach ${root}. Check HANSARIA_BASE_URL and that the server is running. (${error?.message})`,
      );
    }
    clearTimeout(timer);

    const text = await response.text();
    let payload = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = { raw: text };
      }
    }

    if (!response.ok) {
      const message =
        (payload && (payload.error || payload.message)) ||
        `Request failed with status ${response.status}`;
      throw new HansariaApiError(message, {
        status: response.status,
        body: payload,
      });
    }
    return payload;
  }

  /** Verify the API key (and optionally a sender/template) before sending. */
  function checkConnection(params = {}) {
    return request("/api/v1/connection/test", { query: params });
  }

  /**
   * Send one in-app message to a registered user. The message is stored
   * directly in the database by the server.
   * @param {object} input
   * @param {string} input.to         Registered mobile number OR chat account id
   * @param {string} [input.text]     Message text
   * @param {object} [input.variables] Values for {{placeholders}} in a template
   * @param {string} [input.template] Inline template text (optional)
   * @param {string} [input.templateId]
   * @param {string} [input.templateName]
   * @param {string} [input.language]
   * @param {string} [input.type]     text | image | video | voice | pdf | excel | link | file
   * @param {string} [input.fromUserId] Overrides HANSARIA_SENDER_USER_ID
   */
  function sendMessage(input = {}) {
    const { to, ...rest } = input;
    if (!to) {
      throw new HansariaApiError(
        "sendMessage needs a 'to' value: a registered mobile number or chat account id.",
      );
    }
    const payload = { toUserId: String(to), ...rest };
    if (senderUserId && !payload.fromUserId) {
      payload.fromUserId = senderUserId;
    }
    return request("/api/v1/messages/send", { method: "POST", body: payload });
  }

  /**
   * Send to several recipients. Each recipient is sent through the single
   * endpoint, so every message is written straight to the database (no bulk
   * job queue). Runs sequentially and reports per-recipient results.
   * @param {Array<{to: string, text?: string, variables?: object}>} recipients
   * @param {object} [defaults] Shared fields merged into each recipient
   */
  async function sendToMany(recipients, defaults = {}) {
    if (!Array.isArray(recipients)) {
      throw new HansariaApiError("sendToMany expects an array of recipients.");
    }
    const sent = [];
    const failed = [];
    for (const recipient of recipients) {
      try {
        const result = await sendMessage({ ...defaults, ...recipient });
        sent.push({ to: recipient?.to, id: result?.message?.id });
      } catch (error) {
        failed.push({ to: recipient?.to, error: error.message });
      }
    }
    return { total: recipients.length, sent, failed };
  }

  /**
   * Queue carrier SMS to registered recipients. The server accepts the job
   * (HTTP 202) and a background worker sends the messages at the SMS
   * provider's pace, retrying failures. Poll the returned statusUrl (or
   * getBulkJob) for per-recipient results.
   * @param {Array<{to: string, variables?: object, language?: string}>} recipients
   * @param {object} [defaults] Shared template and workspace fields
   */
  function sendSmsToMany(recipients, defaults = {}) {
    if (!Array.isArray(recipients) || recipients.length === 0) {
      throw new HansariaApiError(
        "sendSmsToMany expects a non-empty array of recipients.",
      );
    }
    if (recipients.length > 1000) {
      throw new HansariaApiError(
        "sendSmsToMany supports at most 1000 recipients per request.",
      );
    }
    if (defaults.fromUserId || defaults.fromPhoneNumber) {
      throw new HansariaApiError(
        "Sender fields are not used for carrier SMS.",
      );
    }

    const sharedVariables = defaults.variables || {};
    const requestDefaults = { ...defaults };
    delete requestDefaults.variables;
    const mappedRecipients = recipients.map((recipient) => {
      if (!recipient?.to) {
        throw new HansariaApiError(
          "Every SMS recipient needs a registered mobile number or account ID.",
        );
      }
      const { to, variables, ...recipientFields } = recipient;
      return {
        ...recipientFields,
        toUserId: String(to),
        variables: { ...sharedVariables, ...(variables || {}) },
      };
    });

    return request("/api/v1/messages/bulk", {
      method: "POST",
      body: {
        ...requestDefaults,
        deliveryChannel: "sms",
        recipients: mappedRecipients,
      },
    });
  }

  /**
   * Send a real SMS to a registered user's mobile number through the server's
   * SMS channel. The recipient must be a registered HansariaConnect user.
   * @param {object} input
   * @param {string} input.to                 Registered mobile number OR chat account id
   * @param {string} [input.text]             SMS text
   * @param {string} [input.templateName]     Pre-approved saved template name
   * @param {string} [input.templateId]       Pre-approved saved template id
   * @param {object} [input.variables]        Values for {{placeholders}}
   * @param {string} [input.language]         e.g. "en"
   */
  function sendSms(input = {}) {
    const { to, ...rest } = input;
    if (!to) {
      throw new HansariaApiError(
        "sendSms needs a 'to' value: a registered mobile number or chat account id.",
      );
    }
    return request("/api/v1/messages/sms", {
      method: "POST",
      body: { toUserId: String(to), ...rest },
    });
  }

  return {
    checkConnection,
    sendMessage,
    sendSms,
    sendToMany,
    sendSmsToMany,
    request,
    config: { baseUrl: root, senderUserId },
  };
}

/** Convenience: build a client purely from environment variables. */
export function createHansariaClientFromEnv() {
  return createHansariaClient();
}

export default createHansariaClient;
