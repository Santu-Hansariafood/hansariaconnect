/**
 * Connection check.
 * Run:  node --env-file=.env test-connection.js
 *
 * Confirms the API key (and optional sender/template) before you send anything.
 * Exits with a non-zero code if the check fails, so you can use it in CI.
 */
import { createHansariaClient, HansariaApiError } from "./hansaria-client.js";

try {
  const client = createHansariaClient();
  const result = await client.checkConnection();

  console.log("Connection OK");
  console.log("  server :", client.config.baseUrl);
  console.log("  message:", result.message);
  console.log("  checks :", result.checks);
} catch (error) {
  if (error instanceof HansariaApiError) {
    console.error("Connection FAILED:", error.message);
    if (error.body?.failedAt) console.error("  failed at:", error.body.failedAt);
    if (error.body?.checks) console.error("  checks   :", error.body.checks);
    if (error.body?.diagnostics)
      console.error("  diagnostics:", error.body.diagnostics);
  } else {
    console.error("Connection FAILED:", error.message);
  }
  process.exit(1);
}
