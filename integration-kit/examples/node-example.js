/**
 * Node.js example - copy the useful parts into your app.
 * Run:  node --env-file=.env examples/node-example.js
 */
import { createHansariaClient } from "../hansaria-client.js";

const client = createHansariaClient(); // reads HANSARIA_* env vars

// 1) Always verify the key first - it returns a clear reason on failure.
const check = await client.checkConnection();
console.log("Connection:", check.message);

// 2) Send one message to a registered user (mobile or chat account id).
const single = await client.sendMessage({
  to: "9876543210",
  text: "Your order #1234 has been shipped.",
});
console.log("Sent id:", single.message.id);

// 3) Send to many recipients. Each message is stored directly in the database
//    (no bulk job queue), and you get per-recipient success/failure.
const many = await client.sendToMany(
  [
    { to: "9876543210", text: "Hi Asha, your order is on the way." },
    { to: "9876500000", text: "Hi Ravi, your order is on the way." },
  ],
  // defaults merged into every recipient when using a shared template:
  // { template: "Hi {{name}}, your order is on the way.", variables: {} }
);
console.log("Sent:", many.sent.length, "Failed:", many.failed.length);
console.log(many.failed);

/*
 * Wiring this into your own event handler is the same one call:
 *
 *   export async function onOrderShipped(order) {
 *     return client.sendMessage({
 *       to: order.customerMobile,     // must be a registered user
 *       text: `Your order ${order.id} has been shipped.`,
 *     });
 *   }
 */
