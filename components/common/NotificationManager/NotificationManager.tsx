"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useNotifications } from "@/hooks/useNotifications";
import { useSocket } from "@/hooks/useSocket";

const getId = (value: unknown) => String(value ?? "");

type NotifyPayload = {
  kind: "direct" | "group";
  chatId: string;
  messageId?: string;
  chatName: string;
  chatAvatar?: string;
  fromUserId: string;
  fromName: string;
  fromAvatar?: string;
  preview?: string;
  messageType: string;
  mediaUrl?: string;
  timestamp?: string | Date;
  pushDispatched?: boolean;
  fallback?: boolean;
};

const isStandaloneApp = () => {
  if (typeof window === "undefined") return false;
  const standaloneMatch =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone,
  );
  return standaloneMatch || iosStandalone;
};

const buildUrlFromPayload = (p: NotifyPayload, adminSurface = false) => {
  if (adminSurface) return "/admin";
  const path =
    p.kind === "direct" ? `/chat/${p.chatId}` : `/chat/${p.chatId}?group=true`;
  return path;
};

/**
 * WhatsApp-style fallback previews for media-only messages.
 * Used whenever the payload has no textual preview.
 */
const getMessagePreview = (payload: NotifyPayload): string => {
  const trimmed = payload.preview?.trim();
  if (trimmed) return trimmed;

  const type = (payload.messageType || "").toLowerCase();
  switch (type) {
    case "image":
    case "photo":
      return "📷 Photo";
    case "video":
      return "🎥 Video";
    case "audio":
    case "voice":
    case "ptt":
    case "voice_note":
      return "🎤 Voice message";
    case "document":
    case "file":
      return "📎 Document";
    case "sticker":
      return "Sticker";
    case "gif":
      return "GIF";
    case "location":
      return "📍 Location";
    case "contact":
      return "👤 Contact";
    case "poll":
      return "📊 Poll";
    default:
      return "New message";
  }
};

/**
 * How long to wait for the service worker's Web Push alert before the page
 * surfaces the notification itself. The worker is the preferred path, so the
 * page only steps in when nothing was rendered.
 */
const BACKGROUND_NOTIFICATION_GRACE_MS = 1200;

/**
 * True when the device already shows a notification for this chat (optionally
 * for a specific message id). Used so the page never adds a second copy when
 * the service worker already rendered the Web Push alert for the same message.
 */
const hasShownNotification = async (
  tag: string,
  messageId?: string,
): Promise<boolean> => {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return false;
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return false;

    const shown = await registration.getNotifications({ tag });
    if (shown.length === 0) return false;
    if (!messageId) return true;

    return shown.some((notification) => {
      const data = (notification.data || {}) as {
        messageId?: string;
        messageIds?: string[];
      };
      const ids = Array.isArray(data.messageIds)
        ? data.messageIds
        : data.messageId
          ? [data.messageId]
          : [];
      return ids.includes(messageId);
    });
  } catch {
    return false;
  }
};

type NotificationManagerProps = {
  userId?: string | null;
};

export default function NotificationManager({
  userId,
}: NotificationManagerProps) {
  const pathname = usePathname();
  const isAdminSurface = Boolean(
    pathname?.startsWith("/admin") ||
    (typeof window !== "undefined" &&
      /^(admin|super)\./i.test(window.location.hostname)),
  );
  const [adminUserId, setAdminUserId] = useState<string | null>(null);
  const { socket, addListener, removeListener } = useSocket({
    subscribeOnline: false,
    enabled: Boolean(userId) || Boolean(isAdminSurface && adminUserId),
  });
  const {
    preferences,
    preferencesLoaded,
    playStartupTune,
    playRingtone,
    showNotification,
    refreshPreferences,
    setAppBadge,
  } = useNotifications(userId || undefined);
  const activeChatId = useRef<string | null>(null);
  const startupTunePlayed = useRef(false);
  const socketAdminUserId = useRef<string | null>(null);
  const notifiedMessageIds = useRef(new Set<string>());
  const handleNotifyRef = useRef<(payload: NotifyPayload) => void>(() => {});
  const baseDocumentTitleRef = useRef("HansariaConnect");

  // WhatsApp-style unread tracking per chat → drives the PWA app badge.
  const unreadCountsRef = useRef<Map<string, number>>(new Map());

  const syncBadge = useCallback(() => {
    const total = Array.from(unreadCountsRef.current.values()).reduce(
      (a, b) => a + b,
      0,
    );
    setAppBadge(total);
  }, [setAppBadge]);

  const bumpUnread = useCallback(
    (chatKey: string) => {
      unreadCountsRef.current.set(
        chatKey,
        (unreadCountsRef.current.get(chatKey) ?? 0) + 1,
      );
      syncBadge();
    },
    [syncBadge],
  );

  const clearUnreadForChat = useCallback(
    (chatId: string) => {
      unreadCountsRef.current.delete(`direct-${chatId}`);
      unreadCountsRef.current.delete(`group-${chatId}`);
      syncBadge();
    },
    [syncBadge],
  );

  useEffect(() => {
    const chatMatch = pathname?.match(/(?:^|\/)chat\/([^/?#]+)/);
    if (!chatMatch) {
      activeChatId.current = null;
      return;
    }
    const chatId = chatMatch[1] || null;
    activeChatId.current = chatId;
    if (chatId) clearUnreadForChat(chatId);
  }, [pathname, clearUnreadForChat]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    let cancelled = false;

    const clearActiveChatNotifications = async () => {
      const chatId = activeChatId.current;
      if (!chatId) return;
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }

      try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (!registration || cancelled) return;

        for (const tag of [`direct-${chatId}`, `group-${chatId}`]) {
          const shown = await registration.getNotifications({ tag });
          shown.forEach((notification) => notification.close());
        }
      } catch (error) {
        console.warn(
          "[NotificationManager] Could not clear chat notifications:",
          error,
        );
      }
    };

    void clearActiveChatNotifications();
    document.addEventListener("visibilitychange", clearActiveChatNotifications);

    return () => {
      cancelled = true;
      document.removeEventListener(
        "visibilitychange",
        clearActiveChatNotifications,
      );
    };
  }, [pathname]);

  useEffect(() => {
    if (!isAdminSurface) return;

    let cancelled = false;
    const loadAdminIdentity = async () => {
      try {
        const response = await fetch("/api/admin/me", {
          credentials: "include",
          cache: "no-store",
        });
        if (response.status === 401) {
          if (!cancelled) setAdminUserId(null);
          return;
        }
        if (!response.ok) {
          console.warn(
            "[NotificationManager] Could not load admin notification identity:",
            response.status,
          );
          return;
        }
        const data = await response.json();
        const userId = data?.admin?.userId;
        if (!cancelled && data?.success && typeof userId === "string") {
          setAdminUserId(userId);
        }
      } catch (error) {
        console.error(
          "[NotificationManager] Failed to load admin notification identity:",
          error,
        );
      }
    };

    void loadAdminIdentity();
    return () => {
      cancelled = true;
    };
  }, [isAdminSurface, pathname]);

  useEffect(() => {
    if (!isAdminSurface || !socket) return;
    if (socketAdminUserId.current === adminUserId) return;

    socketAdminUserId.current = adminUserId;
    socket.disconnect();
    socket.connect();
  }, [adminUserId, isAdminSurface, socket]);

  useEffect(() => {
    if (typeof document !== "undefined") {
      baseDocumentTitleRef.current = document.title || "HansariaConnect";
    }
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;

    const resetDocumentTitle = () => {
      document.title = baseDocumentTitleRef.current;
    };

    const handleVisibilityOrFocus = () => {
      if (
        document.visibilityState === "visible" &&
        (typeof document.hasFocus !== "function" || document.hasFocus())
      ) {
        resetDocumentTitle();
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      resetDocumentTitle();
    };
  }, []);

  // WhatsApp clears the home-screen unread badge as soon as the app is
  // brought back into focus.
  useEffect(() => {
    if (typeof document === "undefined") return;

    const resetBadge = () => {
      if (document.visibilityState === "visible") {
        unreadCountsRef.current.clear();
        syncBadge();
      }
    };

    document.addEventListener("visibilitychange", resetBadge);
    window.addEventListener("focus", resetBadge);
    return () => {
      document.removeEventListener("visibilitychange", resetBadge);
      window.removeEventListener("focus", resetBadge);
    };
  }, [syncBadge]);

  useEffect(() => {
    if (!preferencesLoaded || startupTunePlayed.current) return;
    startupTunePlayed.current = true;

    if (!isStandaloneApp()) return;
    void playStartupTune(preferences.ringtone || "whatsapp");
  }, [playStartupTune, preferences.ringtone, preferencesLoaded]);

  // A mute tapped on the notification is applied by the service worker; refresh
  // this page's cached preferences so the mute takes effect while it is open.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    const handleWorkerMessage = (event: MessageEvent) => {
      if (
        typeof event.data === "object" &&
        event.data !== null &&
        "type" in event.data &&
        event.data.type === "NOTIFICATION_MUTED"
      ) {
        void refreshPreferences();
      }
    };

    navigator.serviceWorker.addEventListener("message", handleWorkerMessage);
    return () => {
      navigator.serviceWorker.removeEventListener(
        "message",
        handleWorkerMessage,
      );
    };
  }, [refreshPreferences]);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      console.log(
        "[NotificationManager] Mounted. Current Notification permission state:",
        Notification.permission,
        "- preferences.enabled:",
        preferences.enabled,
      );
      if (Notification.permission === "default") {
        console.warn(
          "[NotificationManager] ⚠️ Notification permission is 'default'.",
          "Automatic permission prompts are BLOCKED by modern browsers.",
          "The 'Turn on notifications' card (or Settings → Notifications) grants it via a user-gesture.",
        );
      } else if (Notification.permission === "denied") {
        console.warn(
          "[NotificationManager] ❌ Notification permission is 'DENIED'.",
          "Tell user to click 'How to Unblock' in Settings → Notifications.",
        );
      } else if (Notification.permission === "granted") {
        console.log(
          "[NotificationManager] ✅ Notification permission is GRANTED. Ready to receive.",
        );
      }
    } else if (typeof window !== "undefined") {
      console.warn(
        "[NotificationManager] Notification API is not supported in this browser.",
      );
    }
  }, [preferences.enabled]);

  useEffect(() => {
    const currentUserId = isAdminSurface ? getId(adminUserId) : getId(userId);

    handleNotifyRef.current = (payload: NotifyPayload) => {
      if (!payload || typeof payload !== "object") {
        console.warn(
          "[NotificationManager] ⚠️ message:notify received invalid payload:",
          payload,
        );
        return;
      }
      if (payload.messageId && !payload.fallback) {
        if (notifiedMessageIds.current.has(payload.messageId)) return;
        notifiedMessageIds.current.add(payload.messageId);
        if (notifiedMessageIds.current.size > 200) {
          const oldest = notifiedMessageIds.current.values().next().value;
          if (oldest) notifiedMessageIds.current.delete(oldest);
        }
      }
      if (payload.fromUserId === currentUserId) {
        console.log(
          "[NotificationManager] ⏭️ message:notify skipped - notification is from self",
        );
        return;
      }

      const kindOk =
        payload.kind === "direct" ? preferences.messages : preferences.groups;
      if (!kindOk) {
        console.log(
          "[NotificationManager] ⏭️ message:notify skipped -",
          payload.kind,
          "notifications are disabled in preferences",
        );
        return;
      }

      // Chat muted from a notification action → stay completely quiet.
      const chatKey = `${payload.kind}-${payload.chatId}`;
      if (preferences.mutedChats.includes(chatKey)) {
        console.log(
          "[NotificationManager] 🔇 message:notify skipped - chat is muted:",
          chatKey,
        );
        return;
      }

      const isActiveChat =
        !isAdminSurface &&
        activeChatId.current &&
        activeChatId.current === payload.chatId;

      console.log(
        "[NotificationManager] 🔔 message:notify RECEIVED",
        "| kind:",
        payload.kind,
        "| chatId:",
        payload.chatId,
        "| chatName:",
        payload.chatName,
        "| fromUserId:",
        payload.fromUserId,
        "| fromName:",
        payload.fromName,
        "| isActiveChat:",
        !!isActiveChat,
        "| preview:",
        payload.preview,
      );

      // --- WhatsApp-style title / body -------------------------------
      const preview = getMessagePreview(payload);

      const notificationTitle =
        payload.kind === "group"
          ? payload.chatName || "New group message"
          : payload.fromName || payload.chatName || "New message";

      const notificationBody = isAdminSurface
        ? payload.kind === "group"
          ? "New message in a group"
          : "You have a new message"
        : payload.kind === "group"
          ? `${payload.fromName || "Someone"}: ${preview}`
          : preview;
      // --------------------------------------------------------------

      const isPageVisible = document.visibilityState === "visible";
      const isWindowFocused =
        typeof document.hasFocus === "function"
          ? document.hasFocus()
          : isPageVisible;
      const isFocusedConversation = Boolean(
        isActiveChat && isPageVisible && isWindowFocused,
      );

      console.log(
        "[NotificationManager] Focus state check:",
        "| isPageVisible:",
        isPageVisible,
        "| isWindowFocused:",
        isWindowFocused,
        "| isFocusedConversation:",
        isFocusedConversation,
      );

      const titleSource =
        payload.kind === "group"
          ? `${payload.fromName} in ${payload.chatName || "Group"}`
          : payload.fromName || payload.chatName || "New message";

      if (
        typeof document !== "undefined" &&
        (!isPageVisible || !isWindowFocused)
      ) {
        document.title = `${titleSource} - ${baseDocumentTitleRef.current}`;
      }

      const appInForeground = isPageVisible && isWindowFocused;

      console.log(
        "[NotificationManager] → Handling alert (page:",
        isPageVisible ? "visible" : "hidden",
        "| window:",
        isWindowFocused ? "focused" : "not focused",
        "| foreground:",
        appInForeground,
        ")",
      );

      const pushWillDisplay =
        payload.pushDispatched === true && !payload.fallback;

      // Chat alerts show the sender's profile photo (direct) or the group
      // photo (group); the other is the fallback.
      const notificationIcon =
        payload.kind === "group"
          ? payload.chatAvatar || payload.fromAvatar
          : payload.fromAvatar || payload.chatAvatar;

      const showLocalNotification = () =>
        showNotification(
          notificationTitle,
          notificationBody,
          chatKey,
          buildUrlFromPayload(payload, isAdminSurface),
          appInForeground,
          isAdminSurface ? undefined : payload.mediaUrl,
          payload.messageId,
          notificationIcon,
        );

      if (!pushWillDisplay) {
        void showLocalNotification();
      }

      if (appInForeground) {
        void playRingtone(preferences.ringtone || "whatsapp");

        if (!isFocusedConversation) {
          bumpUnread(chatKey);
        }
        return;
      }

      /*
       * The app is in the background. When push is dispatched the service
       * worker is expected to show the notification and ring. As a safety net
       * we re-check shortly after: if the device still shows nothing for this
       * chat, the alert is surfaced here instead, so a notification is never
       * silently lost (e.g. the push service accepts the message but the
       * worker fails to render it). The shared tag + message id keep the two
       * paths from creating duplicates.
       */
      if (pushWillDisplay) {
        const pendingMessageId = payload.messageId;
        window.setTimeout(async () => {
          if (await hasShownNotification(chatKey, pendingMessageId)) return;
          void showLocalNotification();
          void playRingtone(preferences.ringtone || "whatsapp");
        }, BACKGROUND_NOTIFICATION_GRACE_MS);
      } else {
        void playRingtone(preferences.ringtone || "whatsapp");
      }
      bumpUnread(chatKey);
    };
  }, [
    adminUserId,
    bumpUnread,
    isAdminSurface,
    playRingtone,
    preferences.groups,
    preferences.messages,
    preferences.mutedChats,
    preferences.ringtone,
    showNotification,
    userId,
  ]);

  useEffect(() => {
    if (!preferences.enabled || (isAdminSurface ? !adminUserId : !userId)) {
      return;
    }

    const notificationEvent = isAdminSurface
      ? "admin:message:notify"
      : "message:notify";
    const listener = (payload: NotifyPayload) =>
      handleNotifyRef.current(payload);

    console.log(
      "[NotificationManager] Setting up socket listeners for user:",
      isAdminSurface ? getId(adminUserId) : getId(userId),
    );
    addListener(notificationEvent, listener);

    return () => {
      console.log("[NotificationManager] Removing socket listeners");
      removeListener(notificationEvent, listener);
    };
  }, [
    addListener,
    adminUserId,
    isAdminSurface,
    preferences.enabled,
    removeListener,
    userId,
  ]);

  return null;
}
