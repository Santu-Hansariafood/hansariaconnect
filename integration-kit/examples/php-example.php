<?php
/**
 * PHP example - copy the useful parts into your app.
 * Run:  php examples/php-example.php   (with HANSARIA_* set in the environment)
 */

$baseUrl = rtrim(getenv("HANSARIA_BASE_URL") ?: "http://localhost:4000", "/");
$apiKey = getenv("HANSARIA_API_KEY") ?: throw new RuntimeException("Set HANSARIA_API_KEY");
$senderUserId = getenv("HANSARIA_SENDER_USER_ID") ?: "";

/** Perform a JSON request and throw on a non-2xx response. */
function hansariaRequest(string $method, string $url, ?array $body = null): array
{
    global $apiKey;
    $headers = ["Authorization: Bearer " . $apiKey, "Content-Type: application/json"];
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_POSTFIELDS => $body === null ? null : json_encode($body),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 30,
    ]);
    $raw = curl_exec($ch);
    if ($raw === false) {
        throw new RuntimeException(curl_error($ch));
    }
    $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $payload = json_decode($raw, true) ?? ["raw" => $raw];
    if ($status < 200 || $status >= 300) {
        throw new RuntimeException($payload["error"] ?? ("HTTP " . $status));
    }
    return $payload;
}

/** Verify the API key before sending. */
function checkConnection(array $params = []): array
{
    global $baseUrl;
    $query = $params ? ("?" . http_build_query($params)) : "";
    return hansariaRequest("GET", $baseUrl . "/api/v1/connection/test" . $query);
}

/** Send one in-app message to a registered user (mobile or chat account id). */
function sendMessage(string $to, string $text, array $extra = []): array
{
    global $baseUrl, $senderUserId;
    $body = array_merge(["toUserId" => $to, "text" => $text], $extra);
    if ($senderUserId && !isset($body["fromUserId"])) {
        $body["fromUserId"] = $senderUserId;
    }
    return hansariaRequest("POST", $baseUrl . "/api/v1/messages/send", $body);
}

/** Send to many recipients; each message is stored directly in the database. */
function sendToMany(array $recipients, array $defaults = []): array
{
    $sent = [];
    $failed = [];
    foreach ($recipients as $recipient) {
        try {
            $extra = array_merge($defaults, $recipient);
            unset($extra["to"], $extra["text"]);
            $result = sendMessage(
                $recipient["to"],
                $recipient["text"] ?? ($defaults["text"] ?? ""),
                $extra
            );
            $sent[] = ["to" => $recipient["to"], "id" => $result["message"]["id"]];
        } catch (Throwable $error) {
            $failed[] = ["to" => $recipient["to"] ?? null, "error" => $error->getMessage()];
        }
    }
    return ["total" => count($recipients), "sent" => $sent, "failed" => $failed];
}

// ---- Demo ----
echo "Connection: " . checkConnection()["message"] . PHP_EOL;

$single = sendMessage("9876543210", "Your order #1234 has been shipped.");
echo "Sent id: " . $single["message"]["id"] . PHP_EOL;

$many = sendToMany([
    ["to" => "9876543210", "text" => "Hi Asha, your order is on the way."],
    ["to" => "9876500000", "text" => "Hi Ravi, your order is on the way."],
]);
echo "Sent: " . count($many["sent"]) . " Failed: " . count($many["failed"]) . PHP_EOL;
