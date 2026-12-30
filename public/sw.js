const CACHE_NAME = "hansariaconnect-shell-v1";
const SYNC_DATABASE_NAME = "hansariaconnect-sync";
const SYNC_DATABASE_VERSION = 2;
const OUTBOUND_STORE_NAME = "outbound-messages";
const OUTBOUND_SYNC_TAG = "hansariaconnect-outbound-messages";
const PERIODIC_SYNC_TAG = "hansariaconnect-refresh";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Allows the page to force a waiting worker to activate immediately
// (used when the app detects a new version while the user is mid-typing).
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

/*
 * The browser fires `pushsubscriptionchange` when a push subscription expires
 * or is rotated by the push service (e.g. FCM credential refresh). Without
 * re-subscribing here, the app silently stops receiving background alerts even
 * though everything else still looks fine. We re-subscribe with the existing
 * application server key and POST the fresh endpoint to the server.
 */
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const registration = await self.registration;
        const oldSubscription = event.oldSubscription
          ? event.oldSubscription
          : await registration.pushManager.getSubscription();

        if (oldSubscription) {
          try {
            await oldSubscription.unsubscribe();
          } catch {
            /* The old subscription may already be gone. */
          }
        }

        const options = oldSubscription?.options || {
          userVisibleOnly: true,
        };
        const newSubscription = await registration.pushManager.subscribe(
          options,
        );

        const json = newSubscription.toJSON();
        await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            endpoint: newSubscription.endpoint,
            keys: {
              p256dh: json.keys?.p256dh,
              auth: json.keys?.auth,
            },
          }),
        });
      } catch (error) {
        console.error(
          "[sw] pushsubscriptionchange re-subscribe failed:",
          error,
        );
      }
    })(),
  );
});

const notifyClients = async (message) => {
  const clients = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  clients.forEach((client) => client.postMessage(message));
};

const toAbsoluteUrl = (value) => {
  if (!value) return undefined;
  if (
    /^https?:\/\//i.test(value) ||
    String(value).startsWith("data:") ||
    String(value).startsWith("blob:")
  ) {
    return value;
  }
  try {
    return new URL(value, self.location.origin).href;
  } catch {
    return value;
  }
};

const openSyncDatabase = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(SYNC_DATABASE_NAME, SYNC_DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(OUTBOUND_STORE_NAME)) {
        const store = database.createObjectStore(OUTBOUND_STORE_NAME, {
          keyPath: "clientMessageId",
        });
        store.createIndex("userId", "userId");
      }
      if (!database.objectStoreNames.contains(LAST_UNREAD_STORE)) {
        database.createObjectStore(LAST_UNREAD_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open sync storage"));
  });

const getQueuedMessages = async () => {
  const database = await openSyncDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database
        .transaction(OUTBOUND_STORE_NAME, "readonly")
        .objectStore(OUTBOUND_STORE_NAME)
        .getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error || new Error("Could not read queued messages"));
    });
  } finally {
    database.close();
  }
};

const removeQueuedMessage = async (clientMessageId) => {
  const database = await openSyncDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(OUTBOUND_STORE_NAME, "readwrite");
      transaction.objectStore(OUTBOUND_STORE_NAME).delete(clientMessageId);
      transaction.oncomplete = resolve;
      transaction.onerror = () =>
        reject(transaction.error || new Error("Could not remove queued message"));
      transaction.onabort = () =>
        reject(transaction.error || new Error("Could not remove queued message"));
    });
  } finally {
    database.close();
  }
};

const sendQueuedMessages = async () => {
  const sessionResponse = await fetch("/api/auth/me", {
    credentials: "include",
    cache: "no-store",
  });
  if (sessionResponse.status === 401) return;
  if (!sessionResponse.ok) {
    throw new Error(`Session check returned HTTP ${sessionResponse.status}`);
  }

  const session = await sessionResponse.json();
  const userId = session?.user?.id;
  if (typeof userId !== "string") {
    throw new Error("Session check returned an invalid user");
  }

  const queuedMessages = await getQueuedMessages();
  for (const queued of queuedMessages) {
    if (queued.userId !== userId) continue;

    const endpoint = queued.isGroup
      ? `/api/groups/${encodeURIComponent(queued.targetId)}/messages`
      : `/api/messages/${encodeURIComponent(queued.targetId)}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      cache: "no-store",
      body: JSON.stringify(queued.payload),
    });

    if (response.status === 401) return;
    const responseData = await response.json().catch(() => null);
    if (response.ok) {
      await removeQueuedMessage(queued.clientMessageId);
      await notifyClients({
        type: "QUEUED_MESSAGE_RESULT",
        clientMessageId: queued.clientMessageId,
        message: responseData?.message,
      });
      continue;
    }

    if (response.status >= 500 || response.status === 408 || response.status === 429) {
      throw new Error(`Queued message retry returned HTTP ${response.status}`);
    }

    await removeQueuedMessage(queued.clientMessageId);
    await notifyClients({
      type: "QUEUED_MESSAGE_RESULT",
      clientMessageId: queued.clientMessageId,
      error:
        typeof responseData?.error === "string"
          ? responseData.error
          : `Message could not be sent (HTTP ${response.status})`,
    });
  }
};

self.addEventListener("sync", (event) => {
  if (event.tag === OUTBOUND_SYNC_TAG) {
    event.waitUntil(sendQueuedMessages());
  }
});

/*
 * Periodic Background Sync is a best-effort Chrome/Edge feature that lets the
 * service worker wake up on a roughly 15-minute cadence. We use it to refresh
 * cached data AND, as a fallback when Web Push did not reach the device, to
 * surface a notification for any new unread messages discovered. The last-seen
 * unread total is persisted in IndexedDB so we can detect a delta even after
 * the service worker is terminated and restarted.
 */
const LAST_UNREAD_STORE = "last-unread";
const LAST_UNREAD_KEY = "total";

const getLastUnreadTotal = async () => {
  try {
    const database = await openSyncDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const request = database
          .transaction(LAST_UNREAD_STORE, "readonly")
          .objectStore(LAST_UNREAD_STORE)
          .get(LAST_UNREAD_KEY);
        request.onsuccess = () => resolve(Number(request.result || 0));
        request.onerror = () =>
          reject(request.error || new Error("Could not read last unread total"));
      });
    } finally {
      database.close();
    }
  } catch {
    return 0;
  }
};

const setLastUnreadTotal = async (total) => {
  try {
    const database = await openSyncDatabase();
    try {
      await new Promise((resolve, reject) => {
        const transaction = database.transaction(LAST_UNREAD_STORE, "readwrite");
        transaction.objectStore(LAST_UNREAD_STORE).put(total, LAST_UNREAD_KEY);
        transaction.oncomplete = resolve;
        transaction.onerror = () =>
          reject(transaction.error || new Error("Could not store last unread total"));
      });
    } finally {
      database.close();
    }
  } catch {
    /* ignore */
  }
};

self.addEventListener("periodicsync", (event) => {
  if (event.tag !== PERIODIC_SYNC_TAG) return;

  event.waitUntil(
    (async () => {
      const results = await Promise.allSettled(
        ["/api/conversations", "/api/status", "/api/unread-counts"].map(
          async (url) => {
            const response = await fetch(url, {
              credentials: "include",
              cache: "no-store",
            });
            if (response.status === 401) return null;
            if (!response.ok) {
              throw new Error(
                `Background refresh ${url} returned HTTP ${response.status}`,
              );
            }
            if (url === "/api/unread-counts") return response.json();
            return null;
          },
        ),
      );

      const unreadResult = results[2];
      if (unreadResult.status === "fulfilled" && unreadResult.value) {
        const data = unreadResult.value;
        const total = Number(data?.total || 0);
        const lastTotal = await getLastUnreadTotal();

        if (total > lastTotal && total > 0) {
          const delta = total - lastTotal;
          try {
            await self.registration.showNotification("HansariaConnect", {
              body:
                delta > 1
                  ? `You have ${delta} new messages`
                  : "You have 1 new message",
              icon: toAbsoluteUrl("/favicon/android-chrome-192x192.png"),
              badge: toAbsoluteUrl("/favicon/android-chrome-192x192.png"),
              tag: "periodic-unread-summary",
              renotify: true,
              silent: false,
              requireInteraction: false,
              vibrate: [0, 200, 100, 200],
              timestamp: Date.now(),
              data: { url: "/chat" },
            });
          } catch (error) {
            console.error(
              "[sw] Could not show periodic unread notification:",
              error,
            );
          }
        }

        await setLastUnreadTotal(total);
      }

      await notifyClients({ type: "BACKGROUND_SYNC_COMPLETE" });
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  // Keep authenticated chat and API responses network-only.
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) {
    return;
  }
});

/*
 * Web Push: raised while the app is minimised or closed — the push service
 * wakes this worker over the internet, so the alert arrives even though no page
 * or socket is alive. The server only sends a push when the recipient is not
 * actively viewing the chat (per Redis visibility), so this notification is the
 * primary alert. It plays the device's own notification tone via `silent`
 * (which is `false` unless the recipient chose the "none" ringtone) and
 * vibrates when enabled. Consecutive messages of one chat share a tag and
 * stack into a single notification whose body counts them, like a native
 * messaging app.
 */
self.addEventListener("push", (event) => {
  let payload = {};

  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "" };
  }

  const title = payload.title || "HansariaConnect";
  const icon =
    toAbsoluteUrl(payload.icon) ||
    toAbsoluteUrl("/favicon/android-chrome-192x192.png");
  const image = toAbsoluteUrl(payload.image);
  const targetUrl = toAbsoluteUrl(payload.url || "/chat") || "/chat";
  const tag = payload.tag;
  const messageId = payload.messageId;

  event.waitUntil(
    (async () => {
      let count = 1;
      let messageIds = [];
      let isDuplicate = false;

      if (tag) {
        try {
          const existing = await self.registration.getNotifications({ tag });
          const previousData = (existing[0] && existing[0].data) || {};
          const previousIds = Array.isArray(previousData.messageIds)
            ? previousData.messageIds
            : previousData.messageId
              ? [previousData.messageId]
              : [];

          if (messageId && previousIds.includes(messageId)) {
            isDuplicate = true;
          } else {
            messageIds = messageId
              ? previousIds.concat(messageId).slice(-25)
              : previousIds;
            count = messageId
              ? (typeof previousData.count === "number"
                  ? previousData.count
                  : 0) + 1
              : 1;
          }
        } catch {
          // Fall back to a single-message alert.
        }
      }

      if (isDuplicate) return;

      // Chat alerts get WhatsApp-style quick actions. Non-chat alerts (e.g. the
      // Settings test) stay action-free, matching the page-side notifications.
      const isChatTag = typeof tag === "string" && /^(direct|group)-/i.test(tag);
      const chatActions = isChatTag
        ? [
            { action: "read", title: "Mark as read" },
            { action: "mute", title: "Mute" },
          ]
        : [];

      const silent = payload.silent === true;
      const shouldVibrate = !silent && payload.vibrate !== false;

      // WhatsApp-style stacking: one notification per chat. The body always
      // shows the latest message text; how many are waiting is reflected in
      // the title (e.g. "Asha (3)").
      const displayTitle = count > 1 ? `${title} (${count})` : title;

      const options = {
        body: payload.body || "You have a new message",
        icon,
        image,
        badge: toAbsoluteUrl("/favicon/android-chrome-192x192.png"),
        tag,
        renotify: Boolean(tag),
        silent,
        requireInteraction: true,
        vibrate: shouldVibrate ? [0, 200, 100, 200] : undefined,
        timestamp: payload.timestamp || Date.now(),
        actions: chatActions,
        data: {
          url: targetUrl,
          tag,
          messageId,
          count,
          messageIds,
        },
      };

      await self.registration.showNotification(displayTitle, options);
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  const notification = event.notification;
  const action = event.action;
  const data = notification.data || {};
  const tag = data.tag;
  const targetUrl = data.url || "/chat";

  const parseChat = () => {
    if (typeof tag !== "string") return null;
    const match = tag.match(/^(direct|group)-([a-f0-9]{24})$/i);
    return match ? { kind: match[1].toLowerCase(), chatId: match[2] } : null;
  };

  // Quick action buttons: mute the chat, or mark it read — without opening the app.
  if (action === "mute" || action === "read") {
    const chat = parseChat();
    const endpoint =
      action === "mute" ? "/api/notifications/mute" : "/api/read-receipts";

    event.waitUntil(
      (async () => {
        // WhatsApp clears the whole stack for that chat when acted upon.
        if (typeof tag === "string") {
          const shown = await self.registration
            .getNotifications({ tag })
            .catch(() => []);
          shown.forEach((item) => item.close());
        } else {
          notification.close();
        }

        if (!chat) return;

        const body =
          action === "mute"
            ? { chatKey: tag, muted: true }
            : chat.kind === "group"
              ? { groupId: chat.chatId }
              : { peerId: chat.chatId };

        await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(body),
        }).catch(() => {});

        // Let any open page drop its cached preferences so the mute applies
        // immediately instead of after the next full reload.
        if (action === "mute") {
          const clients = await self.clients
            .matchAll({ type: "window", includeUncontrolled: true })
            .catch(() => []);
          clients.forEach((client) =>
            client.postMessage({ type: "NOTIFICATION_MUTED", chatKey: tag }),
          );
        }
      })(),
    );
    return;
  }

  notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((client) => "focus" in client);
      if (existing) {
        existing.navigate(targetUrl);
        return existing.focus();
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});
