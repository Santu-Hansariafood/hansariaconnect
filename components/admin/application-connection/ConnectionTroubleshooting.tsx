export default function ConnectionTroubleshooting() {
  return (
    <>
      <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-900/30">
        <h3 className="font-semibold text-amber-950 dark:text-amber-200">
          Getting HTTP 401? Check your API key
        </h3>
        <ul className="mt-2 list-inside list-disc space-y-1 text-sm leading-6 text-amber-900 dark:text-amber-300">
          <li>
            Send the API key as <code>Authorization: Bearer YOUR_API_KEY</code>.
            Confirm it is active, not expired, and copied correctly.
          </li>
          <li>
            Use an active API key from the workspace you want to send from.
            Inline messages do not need a saved template, admin login ID, or
            password.
          </li>
          <li>
            Read the response&apos;s <code>error</code> field for details.
          </li>
        </ul>
      </section>
      <section className="rounded-xl border border-sky-300 bg-sky-50 p-4 dark:border-sky-800 dark:bg-sky-900/30">
        <h3 className="font-semibold text-sky-950 dark:text-sky-200">
          Which step failed? Read <code>failedAt</code>
        </h3>
        <ul className="mt-2 list-inside list-disc space-y-1 text-sm leading-6 text-sky-900 dark:text-sky-300">
          <li>
            Call <code>GET /api/v1/connection/test</code> with only your{" "}
            <code>Authorization: Bearer</code> header — nothing else is
            required. Check <code>failedAt</code> on failure. Every response
            also returns a <code>checks</code> object showing <code>ok</code>,{" "}
            <code>failed</code>, or <code>skipped</code> for <code>apiKey</code>
            , <code>request</code>, <code>sender</code>,{" "}
            <code>adminWorkspace</code>, and <code>template</code>. Parameters
            you do not send are reported as <code>skipped</code>, not failed, so
            a valid key alone returns <code>success: true</code>.
          </li>
          <li>
            If you use saved templates, confirm the connection <em>and</em> a
            template in one call by adding
            the template name you see in My templates:{" "}
            <code>?templateName=Order+Update</code>. The name is resolved inside
            the workspace that owns the key, so no workspace ID or internal
            template ID is needed; the response reports{" "}
            <code>template: ok</code> when it matches. <code>templateId</code>,{" "}
            <code>adminId</code>, and <code>senderUserId</code> remain available
            when you want to check those too.
          </li>
          <li>
            Keep the API key on your server. A key placed in browser JavaScript
            can be copied and reused by anyone who visits your app; CORS does
            not protect or authenticate the key. If a trusted browser app must
            call the API directly, configure its exact origin in{" "}
            <code>API_CORS_ALLOWED_ORIGINS</code> on the API server (comma
            separated for multiple origins). Browser access is denied until at
            least one origin is configured. Server-to-server calls are not
            restricted by CORS.
          </li>
          <li>
            Rate-limit headers (<code>X-RateLimit-*</code>) are exposed to the
            browser, so an allowed browser origin can read its remaining quota
            and <code>Retry-After</code> on a <code>429</code>.
          </li>
        </ul>
      </section>
      <p className="text-sm leading-6 text-slate-600 dark:text-slate-400">
        The example sends an in-app message, not SMS. It sends to one recipient
        using <code>POST /api/v1/messages/send</code>. To send to multiple
        recipients, use <code>POST /api/v1/messages/bulk</code> with a{" "}
        <code>recipients</code> array; use each recipient&apos;s registered
        Indian mobile number (chat account IDs are also accepted). The single
        request takes message text in <code>text</code>; a bulk request takes
        shared message text in <code>text</code> and recipient numbers in{" "}
        <code>recipients</code>. Saved templates are optional and only needed
        for template-based messages. A bulk request can use a sender account
        already bound to the API key, an internal chat-account ID in{" "}
        <code>fromUserId</code>, or a registered account phone in{" "}
        <code>fromPhoneNumber</code>. The sender phone must belong to a
        HansariaConnect chat account in the key&apos;s workspace; the admin
        profile phone alone is not a sender account.
      </p>
      <p className="text-sm leading-6 text-slate-600 dark:text-slate-400">
        Bulk sends return HTTP <code>202</code> with a <code>jobId</code> and{" "}
        <code>statusUrl</code> as soon as the request is accepted. Poll the
        status URL with the same API key to track each recipient; the VPS bulk
        worker processes up to 10 recipients concurrently and retries temporary
        failures. A batch can include up to 1,000 unique recipients. These
        endpoints deliver in-app chat messages, not carrier SMS.
      </p>
    </>
  );
}
