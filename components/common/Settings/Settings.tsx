"use client";

import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { fadeIn } from "@/utils/animations/animations";
import {
  Palette,
  Image as ImageIcon,
  Type,
  Bell,
  Info,
  BellRing,
  BellOff,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
  Play,
  Volume2,
  Vibrate,
} from "lucide-react";

import { useSettings } from "@/hooks/settings/useSettings";
import { useThemeSettings } from "@/hooks/settings/useThemeSettings";
import { useNotifications } from "@/hooks/useNotifications";
import type { Theme as ChatTheme } from "@/components/pages/ChatWindow/ChatWindowTypes";
import {
  ApiCacheTTL,
  cachedFetch,
  invalidateApiCache,
} from "@/lib/api/clientCache";
import type { TemplateActionType } from "@/lib/templateActionButtons";
import { ensurePushSubscription } from "@/lib/pushClient";
import dynamic from "next/dynamic";
import Loading from "../Loading/Loading";

const Navbar = dynamic(() => import("@/components/common/Navbar/Navbar"), {
  ssr: false,
  loading: () => <Loading />,
});

type NotificationKey = "messages" | "groups" | "enabled" | "vibrate";
type SettingsTheme = {
  primary: string;
  secondary: string;
  wallpaper: string;
  wallpaperImage?: string;
  textSize: string;
};
type SettingsProps = {
  user: {
    id?: string | number;
    name?: string;
    photo?: string;
  };
  theme: SettingsTheme;
  onThemeChange: (theme: SettingsTheme) => void;
  onLogout: () => void;
};

const notificationKeys: NotificationKey[] = ["messages", "groups", "enabled"];

/*
 * Android WebView builds advertise themselves with a `; wv)` marker in the
 * user agent. Unlike a Trusted Web Activity (which runs in Chrome and supports
 * Service Workers + Web Push), a plain WebView cannot show system
 * notifications at all, so this is what separates "notifications are off" from
 * "this APK can never show notifications".
 */
const isAndroidWebViewEnvironment = (): boolean =>
  typeof navigator !== "undefined" && /; wv\)/i.test(navigator.userAgent);

const Settings = ({ user, theme, onThemeChange, onLogout }: SettingsProps) => {
  const { initialTheme } = useSettings();
  const {
    preferences: notifications,
    updatePreferences,
    playRingtone,
    pushReady,
    requestPermission,
  } = useNotifications(user?.id);

  const { localTheme, updateTheme } = useThemeSettings(
    initialTheme || theme,
    (updatedTheme: ChatTheme) =>
      onThemeChange({
        primary: updatedTheme.primary,
        secondary: updatedTheme.secondary ?? theme.secondary,
        wallpaper: updatedTheme.wallpaper ?? theme.wallpaper,
        wallpaperImage: updatedTheme.wallpaperImage ?? theme.wallpaperImage,
        textSize: updatedTheme.textSize ?? theme.textSize,
      }),
  );

  const colorOptions = [
    { primary: "#0CA678", secondary: "#A2F5BF", name: "Emerald" },
    { primary: "#0052CC", secondary: "#A5D8FF", name: "Royal Blue" },
    { primary: "#6B3FA0", secondary: "#CEB2E5", name: "Purple" },
    { primary: "#FF6B6B", secondary: "#FFD2D2", name: "Coral" },
    { primary: "#FF9700", secondary: "#FFDEA5", name: "Orange" },
    { primary: "#0891B2", secondary: "#A5F3FC", name: "Cyan" },
    { primary: "#7C3AED", secondary: "#DDD6FE", name: "Violet" },
    { primary: "#E11D48", secondary: "#FECDD3", name: "Rose" },
    { primary: "#4F46E5", secondary: "#C7D2FE", name: "Indigo" },
    { primary: "#475569", secondary: "#CBD5E1", name: "Slate" },
  ];

  const wallpaperOptions = [
    { value: "bg-gradient-to-br from-emerald-50 to-teal-50", name: "Emerald" },
    { value: "bg-gradient-to-br from-blue-50 to-indigo-50", name: "Ocean" },
    { value: "bg-gradient-to-br from-purple-50 to-pink-50", name: "Lavender" },
    { value: "bg-gradient-to-br from-orange-50 to-amber-50", name: "Sunset" },
    { value: "bg-white", name: "Clean White" },
  ];

  const textSizeOptions = [
    { value: "text-sm", name: "Small" },
    { value: "text-base", name: "Medium" },
    { value: "text-lg", name: "Large" },
  ];

  const [perm, setPerm] = useState<{ contacts: boolean; groups: boolean; status: boolean; attachments: boolean } | null>(null);
  const [wallpaperUploading, setWallpaperUploading] = useState(false);
  const [wallpaperUploadError, setWallpaperUploadError] = useState<string | null>(null);
  const [ringtoneUploading, setRingtoneUploading] = useState(false);
  const [ringtoneUploadError, setRingtoneUploadError] = useState<string | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const ringtoneInputRef = useRef<HTMLInputElement | null>(null);
  const [browserPerm, setBrowserPerm] = useState<
    NotificationPermission | "unsupported"
  >(() => {
    if (typeof window === "undefined") return "default";
    return "Notification" in window ? Notification.permission : "unsupported";
  });
  const [permRequesting, setPermRequesting] = useState(false);
  const [pushTestBusy, setPushTestBusy] = useState(false);
  const [pushTestStatus, setPushTestStatus] = useState("");
  const [pushTestError, setPushTestError] = useState("");
  const [notificationLoading, setNotificationLoading] = useState(false);
  const [preferredLanguage, setPreferredLanguage] = useState("en");
  const [languageSaving, setLanguageSaving] = useState(false);
  const [allowedTemplateActions, setAllowedTemplateActions] = useState<
    TemplateActionType[]
  >(["call", "reply", "confirm"]);
  const [actionPreferencesSaving, setActionPreferencesSaving] = useState(false);
  const [actionPreferencesError, setActionPreferencesError] = useState("");
  const [actionPreferencesSaved, setActionPreferencesSaved] = useState(false);
  const [workspaceBroadcastsOptIn, setWorkspaceBroadcastsOptIn] =
    useState(false);
  const [broadcastPreferenceSaving, setBroadcastPreferenceSaving] =
    useState(false);
  const [broadcastPreferenceError, setBroadcastPreferenceError] = useState("");
  const [broadcastPreferenceSaved, setBroadcastPreferenceSaved] =
    useState(false);

  useEffect(() => {
    let mounted = true;
    const run = async () => {
      try {
        const res = await fetch("/api/access/me", { cache: "no-store" });
        const data = await res.json();
        if (!mounted) return;
        if (res.ok && data?.permissions) setPerm(data.permissions);
      } catch {}
    };
    run();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    void cachedFetch("/api/settings", {
      cache: "no-store",
      ttlMs: ApiCacheTTL.long,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Failed to load language preference");
        return response.json();
      })
      .then((data) => {
        if (mounted && typeof data?.preferredLanguage === "string") {
          setPreferredLanguage(data.preferredLanguage);
        }
        if (mounted && Array.isArray(data?.allowedTemplateActions)) {
          setAllowedTemplateActions(data.allowedTemplateActions);
        }
        if (mounted && typeof data?.workspaceBroadcastsOptIn === "boolean") {
          setWorkspaceBroadcastsOptIn(data.workspaceBroadcastsOptIn);
        }
      })
      .catch((error) => {
        console.error("[Settings] Failed to load language preference:", error);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const saveAllowedTemplateActions = async () => {
    setActionPreferencesSaving(true);
    setActionPreferencesError("");
    setActionPreferencesSaved(false);
    try {
      const response = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowedTemplateActions }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Could not save action preferences");
      }
      invalidateApiCache("/api/settings");
      setActionPreferencesSaved(true);
    } catch (error) {
      console.error("[Settings] Failed to save message action preferences:", error);
      setActionPreferencesError(
        error instanceof Error
          ? error.message
          : "Could not save action preferences",
      );
    } finally {
      setActionPreferencesSaving(false);
    }
  };

  const saveWorkspaceBroadcastPreference = async (enabled: boolean) => {
    setBroadcastPreferenceSaving(true);
    setBroadcastPreferenceError("");
    setBroadcastPreferenceSaved(false);
    try {
      const response = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceBroadcastsOptIn: enabled }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Could not save broadcast preference");
      }
      setWorkspaceBroadcastsOptIn(Boolean(data.workspaceBroadcastsOptIn));
      invalidateApiCache("/api/settings");
      setBroadcastPreferenceSaved(true);
    } catch (error) {
      console.error("[Settings] Failed to save workspace update preference:", error);
      setBroadcastPreferenceError(
        error instanceof Error
          ? error.message
          : "Could not save broadcast preference",
      );
    } finally {
      setBroadcastPreferenceSaving(false);
    }
  };

  const savePreferredLanguage = async (language: string) => {
    setLanguageSaving(true);
    try {
      const response = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferredLanguage: language }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "Failed to save language");
      invalidateApiCache("/api/settings");
      setPreferredLanguage(language);
    } catch (error) {
      console.error("[Settings] Failed to save language preference:", error);
      window.alert(
        error instanceof Error ? error.message : "Failed to save language",
      );
    } finally {
      setLanguageSaving(false);
    }
  };

  useEffect(() => {
    const updateBrowserPermission = () => {
      setBrowserPerm(
        "Notification" in window
          ? Notification.permission
          : "unsupported",
      );
    };
    window.addEventListener("focus", updateBrowserPermission);
    document.addEventListener("visibilitychange", updateBrowserPermission);
    return () => {
      window.removeEventListener("focus", updateBrowserPermission);
      document.removeEventListener(
        "visibilitychange",
        updateBrowserPermission,
      );
    };
  }, []);

  const requestNotificationPermission = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    setPermRequesting(true);
    try {
      await requestPermission();
      setBrowserPerm(Notification.permission);
    } finally {
      setPermRequesting(false);
    }
  };

  const sendPushTest = async () => {
    setPushTestBusy(true);
    setPushTestStatus("");
    setPushTestError("");
    try {
      await requestPermission();
      const pushReadyForTest = await ensurePushSubscription();
      if (!pushReadyForTest) {
        throw new Error(
          "This device is not subscribed. Enable HTTPS/browser push support and try again.",
        );
      }
      const response = await fetch("/api/push/test", {
        method: "POST",
        credentials: "include",
      });
      const result = (await response.json().catch(() => null)) as {
        error?: string;
        acceptedDevices?: number;
      } | null;
      if (!response.ok) {
        throw new Error(result?.error || "Test notification failed.");
      }
      setPushTestStatus(
        `Push service accepted the notification for ${result?.acceptedDevices || 0} device(s). Check the device notification center.`,
      );
    } catch (error: unknown) {
      setPushTestError(
        error instanceof Error ? error.message : "Test notification failed.",
      );
    } finally {
      setPushTestBusy(false);
    }
  };

  const toggleNotification = async (key: NotificationKey) => {
    setNotificationLoading(true);
    try {
      await updatePreferences((current) => ({
        [key]: !current[key],
      }));
    } finally {
      setNotificationLoading(false);
    }
  };

  const unmuteAllChats = async () => {
    setNotificationLoading(true);
    try {
      await updatePreferences({ mutedChats: [] });
    } finally {
      setNotificationLoading(false);
    }
  };

  const setRingtone = async (ringtone: string, { preview = false }: { preview?: boolean } = {}) => {
    if (preview) {
      playRingtone(ringtone);
      return;
    }
    setNotificationLoading(true);
    try {
      await updatePreferences({ ringtone });
      setTimeout(() => playRingtone(ringtone), 80);
    } finally {
      setNotificationLoading(false);
    }
  };

  const openBrowserSettingsHelp = () => {
    // Show a helpful alert since we can't directly open browser settings
    const browserInfo =
      navigator.userAgent.indexOf("Chrome") > -1 || navigator.userAgent.indexOf("Edg") > -1
        ? "Click the 🔒 lock icon in the address bar → Site settings → Notifications → Allow"
        : navigator.userAgent.indexOf("Firefox") > -1
        ? "Click the 🔒 lock icon in the address bar → Connection secure → More information → Permissions → Notifications → Allow"
        : navigator.userAgent.indexOf("Safari") > -1
        ? "Safari → Settings → Websites → Notifications → Find this site → Allow"
        : "Check your browser site settings to enable notifications.";
    window.alert("Notifications are blocked.\n\n" + browserInfo + "\n\nThen refresh this page.");
  };

  const ringtoneOptions = [
    { value: "whatsapp", name: "WhatsApp" },
    { value: "chime", name: "Chime" },
    { value: "bell", name: "Bell" },
    { value: "pulse", name: "Pulse" },
    { value: "spark", name: "Spark" },
    { value: "none", name: "Silent" },
  ];
  const customRingtoneActive = notifications?.ringtone && !ringtoneOptions.some((option) => option.value === notifications.ringtone);
  const backgroundStyle = localTheme?.wallpaperImage
    ? {
        backgroundImage: `url(${localTheme.wallpaperImage})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }
    : undefined;

  const triggerWallpaperUpload = () => wallpaperInputRef.current?.click();
  const triggerRingtoneUpload = () => ringtoneInputRef.current?.click();

  const handleWallpaperUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    setWallpaperUploadError(null);
    const file = event.target.files?.[0];
    if (!file) return;

    setWallpaperUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "image");

      const res = await fetch("/api/upload", {
        method: "POST",
        body: form,
        credentials: "include",
      });

      const data = await res.json();
      if (!res.ok || !data?.url) {
        setWallpaperUploadError(data?.error || "Unable to upload wallpaper.");
        return;
      }

      updateTheme({ wallpaperImage: data.url, wallpaper: "" });
    } catch {
      setWallpaperUploadError("Upload failed. Please try again.");
    } finally {
      setWallpaperUploading(false);
    }
  };

  const handleRingtoneUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    setRingtoneUploadError(null);
    const file = event.target.files?.[0];
    if (!file) return;

    setRingtoneUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "audio");

      const res = await fetch("/api/upload", {
        method: "POST",
        body: form,
        credentials: "include",
      });

      const data = await res.json();
      if (!res.ok || !data?.url) {
        setRingtoneUploadError(data?.error || "Unable to upload ringtone.");
        return;
      }

      setRingtone(data.url);
    } catch {
      setRingtoneUploadError("Upload failed. Please try again.");
    } finally {
      setRingtoneUploading(false);
    }
  };

  return (
    <div
      className={`h-[100dvh] overflow-x-hidden overflow-y-auto overscroll-y-contain scroll-smooth touch-pan-y ${!localTheme?.wallpaperImage ? localTheme?.wallpaper : ""} dark:bg-neutral-950 dark:bg-none`}
      style={{ ...backgroundStyle, WebkitOverflowScrolling: "touch" }}
    >
      <Navbar user={user} onLogout={onLogout} />

      <div className="mx-auto max-w-4xl px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-6">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <h1
            className={`text-3xl font-bold text-gray-800 dark:text-slate-100 mb-2 ${localTheme?.textSize}`}
          >
            Settings
          </h1>
          <p className="text-gray-600 dark:text-slate-400">
            Customize your HansariaConnect experience
          </p>
        </motion.div>

        <motion.div
          {...fadeIn}
          className="mt-6 rounded-2xl bg-white p-6 shadow-lg dark:bg-slate-900"
        >
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={workspaceBroadcastsOptIn}
              disabled={broadcastPreferenceSaving}
              onChange={(event) =>
                void saveWorkspaceBroadcastPreference(event.target.checked)
              }
              className="mt-1 h-4 w-4 accent-emerald-600"
            />
            <span>
              <span className="block text-xl font-semibold text-gray-800 dark:text-slate-100">
                Receive workspace updates
              </span>
              <span className="mt-1 block text-sm text-gray-600 dark:text-slate-400">
                Allow your workspace admin to send you occasional in-app
                updates. You can turn this off at any time. This does not opt
                you into carrier SMS.
              </span>
            </span>
          </label>
          {broadcastPreferenceSaved && (
            <p className="mt-3 text-sm text-emerald-700 dark:text-emerald-300" role="status">
              Preference saved.
            </p>
          )}
          {broadcastPreferenceError && (
            <p className="mt-3 text-sm text-red-700 dark:text-red-300" role="alert">
              {broadcastPreferenceError}
            </p>
          )}
        </motion.div>

        <motion.div {...fadeIn} className="bg-white rounded-2xl p-6 shadow-lg mt-6 dark:bg-slate-900">
          <div className="mb-2">
            <h2 className="text-xl font-semibold text-gray-800 dark:text-slate-100">Your Access</h2>
            <p className="text-sm text-gray-600 dark:text-slate-400">Features available to you</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className={`px-4 py-3 rounded-xl border ${perm?.contacts ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:border-emerald-800 dark:text-emerald-300" : "border-gray-200 text-gray-600 dark:border-slate-700 dark:text-slate-400"}`}>Contacts</div>
            <div className={`px-4 py-3 rounded-xl border ${perm?.groups ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:border-emerald-800 dark:text-emerald-300" : "border-gray-200 text-gray-600 dark:border-slate-700 dark:text-slate-400"}`}>Groups</div>
            <div className={`px-4 py-3 rounded-xl border ${perm?.status ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:border-emerald-800 dark:text-emerald-300" : "border-gray-200 text-gray-600 dark:border-slate-700 dark:text-slate-400"}`}>Status</div>
            <div className={`px-4 py-3 rounded-xl border ${perm?.attachments ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:border-emerald-800 dark:text-emerald-300" : "border-gray-200 text-gray-600 dark:border-slate-700 dark:text-slate-400"}`}>Attachments</div>
          </div>
        </motion.div>

        <motion.div {...fadeIn} className="bg-white rounded-2xl p-6 shadow-lg mt-6 dark:bg-slate-900">
          <label
            htmlFor="preferred-language"
            className="block text-xl font-semibold text-gray-800 dark:text-slate-100"
          >
            Message language preference
          </label>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
            Bulk template messages use this language when no language is
            provided for your recipient.
          </p>
          <select
            id="preferred-language"
            value={preferredLanguage}
            disabled={languageSaving}
            onChange={(event) => void savePreferredLanguage(event.target.value)}
            className="mt-4 w-full max-w-sm rounded-xl border border-gray-300 px-4 py-3 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
          >
            {[
              ["en", "English"],
              ["hi", "Hindi"],
              ["bn", "Bengali"],
              ["gu", "Gujarati"],
              ["ta", "Tamil"],
              ["te", "Telugu"],
              ["mr", "Marathi"],
              ["ur", "Urdu"],
              ["es", "Spanish"],
              ["fr", "French"],
              ["ar", "Arabic"],
            ].map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </motion.div>

        <motion.div {...fadeIn} className="bg-white rounded-2xl p-6 shadow-lg mt-6 dark:bg-slate-900">
          <h2 className="text-xl font-semibold text-gray-800 dark:text-slate-100">
            Message button preferences
          </h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
            Choose which action buttons you want to see on messages sent from
            templates. Changes apply to messages you receive.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {(
              [
                ["call", "Call", "Open the phone app"],
                ["reply", "Reply", "Open the chat composer"],
                ["confirm", "Confirm", "Send a confirmation to the sender"],
              ] as const
            ).map(([action, title, description]) => (
              <label
                key={action}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 p-4 dark:border-slate-700"
              >
                <input
                  type="checkbox"
                  checked={allowedTemplateActions.includes(action)}
                  onChange={(event) => {
                    setActionPreferencesSaved(false);
                    setAllowedTemplateActions((current) =>
                      event.target.checked
                        ? [...current, action]
                        : current.filter((item) => item !== action),
                    );
                  }}
                  className="mt-1 h-4 w-4 accent-emerald-600"
                />
                <span>
                  <span className="block font-medium text-gray-800 dark:text-slate-100">{title}</span>
                  <span className="mt-1 block text-xs text-gray-500 dark:text-slate-400">
                    {description}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void saveAllowedTemplateActions()}
              disabled={actionPreferencesSaving}
              className="rounded-xl bg-emerald-700 px-4 py-2.5 font-semibold text-white disabled:opacity-60"
            >
              {actionPreferencesSaving ? "Saving..." : "Save preferences"}
            </button>
            {actionPreferencesSaved && (
              <p className="text-sm text-emerald-700 dark:text-emerald-300" role="status">
                Preferences saved.
              </p>
            )}
            {actionPreferencesError && (
              <p className="text-sm text-red-700 dark:text-red-300" role="alert">
                {actionPreferencesError}
              </p>
            )}
          </div>
        </motion.div>

        <motion.div {...fadeIn} className="mt-6 rounded-2xl bg-white p-6 shadow-lg dark:bg-slate-900">
          <div className="flex items-center gap-3 mb-4">
            <Palette className="w-6 h-6" style={{ color: localTheme?.primary }} />
            <h2 className="text-xl font-semibold text-gray-800 dark:text-slate-100">Theme Color</h2>
          </div>
          <p className="mb-4 text-sm text-gray-600 dark:text-slate-400">
            Choose an accent color. Chat appearance follows your device&apos;s light or dark mode.
          </p>

          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 sm:gap-4">
            {colorOptions.map((color) => (
              <button
                key={color.name}
                onClick={() => updateTheme(color)}
                aria-pressed={localTheme?.primary === color.primary}
                className={`flex flex-col items-center gap-2 rounded-xl p-3 transition-colors hover:bg-gray-50 dark:hover:bg-slate-800 ${
                  localTheme?.primary === color.primary
                    ? "bg-gray-50 ring-2 ring-[var(--brand-primary)] dark:bg-slate-800"
                    : ""
                }`}
              >
                <div
                  className="h-12 w-12 rounded-full border-4 border-white shadow-lg dark:border-slate-700"
                  style={{ backgroundColor: color.primary }}
                />
                <span className="text-xs text-gray-600 dark:text-slate-300">{color.name}</span>
              </button>
            ))}
          </div>
        </motion.div>

        <motion.div {...fadeIn} className="bg-white rounded-2xl p-6 shadow-lg mt-6 dark:bg-slate-900">
          <div className="flex items-center gap-3 mb-4">
            <ImageIcon className="w-6 h-6" style={{ color: localTheme?.primary }} />
            <h2 className="text-xl font-semibold text-gray-800 dark:text-slate-100">Chat Wallpaper</h2>
          </div>

          <div className="grid grid-cols-3 gap-4">
            {wallpaperOptions.map((wp) => (
              <button
                key={wp.name}
                onClick={() => updateTheme({ wallpaper: wp.value, wallpaperImage: "" })}
                className={`h-24 rounded-xl border-4 ${wp.value} ${
                  localTheme?.wallpaper === wp.value && !localTheme?.wallpaperImage
                    ? "border-emerald-500"
                    : "border-gray-200"
                }`}
              >
                <span className="text-xs font-medium text-gray-700">{wp.name}</span>
              </button>
            ))}
          </div>

          <div className="mt-6">
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2">
              Custom Wallpaper URL
            </label>
            <div className="flex gap-3 items-center mb-3">
              <input
                type="text"
                value={localTheme?.wallpaperImage || ""}
                onChange={(e) => updateTheme({ wallpaperImage: e.target.value, wallpaper: "" })}
                placeholder="https://example.com/wallpaper.jpg"
                className="w-full px-4 py-3 border rounded-xl dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => updateTheme({ wallpaperImage: "", wallpaper: localTheme?.wallpaper || "bg-white" })}
                className="px-4 py-3 rounded-xl bg-gray-100 text-gray-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={triggerWallpaperUpload}
                className="px-4 py-3 rounded-xl bg-emerald-500 text-white shadow-sm hover:bg-emerald-600 transition"
              >
                {wallpaperUploading ? "Uploading…" : "Upload from gallery"}
              </button>
              <span className="text-sm text-gray-500 dark:text-slate-400">
                Choose an image file from your device to set as chat wallpaper.
              </span>
            </div>
            {wallpaperUploadError && (
              <p className="text-red-500 dark:text-red-400 text-sm mt-2">{wallpaperUploadError}</p>
            )}
            <input
              ref={wallpaperInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleWallpaperUpload}
            />
            <p className="text-sm text-gray-500 dark:text-slate-400 mt-2">
              Paste a wallpaper image URL or upload one from your gallery.
            </p>
          </div>
        </motion.div>

        <motion.div {...fadeIn} className="bg-white rounded-2xl p-6 shadow-lg mt-6 dark:bg-slate-900">
          <div className="flex items-center gap-3 mb-4">
            <Type className="w-6 h-6" style={{ color: localTheme?.primary }} />
            <h2 className="text-xl font-semibold text-gray-800 dark:text-slate-100">Text Size</h2>
          </div>

          <div className="flex gap-4">
            {textSizeOptions.map((size) => (
              <button
                key={size.name}
                onClick={() => updateTheme({ textSize: size.value })}
                className={`flex-1 py-3 px-6 rounded-xl font-semibold ${
                  localTheme?.textSize === size.value
                    ? "text-white"
                    : "bg-gray-100 text-gray-700"
                }`}
                style={
                  localTheme?.textSize === size.value
                    ? { backgroundColor: localTheme?.primary }
                    : {}
                }
              >
                {size.name}
              </button>
            ))}
          </div>
        </motion.div>

        <motion.div {...fadeIn} className="bg-white rounded-2xl p-6 shadow-lg mt-6 dark:bg-slate-900">
          <div className="flex items-center gap-3 mb-4">
            <Bell className="w-6 h-6" style={{ color: localTheme?.primary }} />
            <h2 className="text-xl font-semibold text-gray-800 dark:text-slate-100">Notifications</h2>
          </div>

          {/* Browser Notification Permission Card - CRITICAL: REQUIRED USER CLICK */}
          <div className={`mb-6 px-4 py-4 rounded-xl border ${
            browserPerm === "granted" ? "border-emerald-200 bg-emerald-50 dark:bg-emerald-900/30 dark:border-emerald-800" :
            browserPerm === "denied" ? "border-red-200 bg-red-50 dark:bg-red-900/25 dark:border-red-800" :
            browserPerm === "unsupported" ? "border-gray-200 bg-gray-50 dark:bg-slate-800 dark:border-slate-700" :
            "border-amber-200 bg-amber-50 dark:bg-amber-900/25 dark:border-amber-800"
          }`}>
            <div className="flex items-start gap-3">
              {browserPerm === "granted" && (
                <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              )}
              {browserPerm === "default" && (
                <BellRing className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              )}
              {browserPerm === "denied" && (
                <ShieldAlert className="w-6 h-6 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              )}
              {browserPerm === "unsupported" && (
                <AlertCircle className="w-6 h-6 text-gray-500 dark:text-slate-400 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                {browserPerm === "unsupported" ? (
                  <>
                    <p className="font-semibold text-gray-700 dark:text-slate-200">
                      {isAndroidWebViewEnvironment()
                        ? "This APK cannot show notifications"
                        : "Notifications not supported"}
                    </p>
                    <p className="text-sm text-gray-600 dark:text-slate-400 mt-0.5">
                      {isAndroidWebViewEnvironment()
                        ? "This app is running in an in-app WebView, which does not support notifications. Rebuild the APK as a Trusted Web Activity (TWA) so it opens in Chrome — that is what lets message alerts reach the Android notification bar."
                        : "Your browser does not support the Notification API."}
                    </p>
                  </>
                ) : browserPerm === "granted" ? (
                  <>
                    <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                      {pushReady
                        ? "Background notifications enabled ✅"
                        : "Browser notifications allowed"}
                    </p>
                    <p className="text-sm text-emerald-600 dark:text-emerald-300 mt-0.5">
                      {pushReady
                        ? "System alerts can arrive when the app is in the background or closed."
                        : "Background delivery is not ready. Check browser push support, HTTPS, and the server VAPID configuration."}
                    </p>
                  </>
                ) : browserPerm === "denied" ? (
                  <>
                    <p className="font-semibold text-red-700 dark:text-red-300">Notifications blocked by browser ❌</p>
                    <p className="text-sm text-red-600 dark:text-red-300 mt-0.5">You&apos;ve blocked notifications. Enable them in browser settings to receive alerts.</p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-amber-700 dark:text-amber-300">Permission not granted ⚠️</p>
                    <p className="text-sm text-amber-600 dark:text-amber-300 mt-0.5">Click the button below to allow notifications. Your browser will show a prompt.</p>
                  </>
                )}

                <div className="mt-3">
                  {browserPerm === "default" && (
                    <button
                      type="button"
                      onClick={requestNotificationPermission}
                      disabled={permRequesting}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-white font-medium shadow-sm hover:opacity-90 transition disabled:opacity-60"
                      style={{ backgroundColor: localTheme?.primary }}
                    >
                      {permRequesting ? (
                        <span className="inline-block w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                      ) : (
                        <BellRing className="w-4 h-4" />
                      )}
                      {permRequesting ? "Requesting…" : "Allow Notifications"}
                    </button>
                  )}
                  {browserPerm === "granted" && (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={sendPushTest}
                        disabled={pushTestBusy}
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 font-medium text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {pushTestBusy
                          ? "Sending test..."
                          : "Send test notification"}
                      </button>
                      <p
                        aria-live="polite"
                        className={`text-sm ${
                          pushTestError
                            ? "text-red-600 dark:text-red-300"
                            : "text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {pushTestError || pushTestStatus}
                      </p>
                    </div>
                  )}
                  {browserPerm === "denied" && (
                    <button
                      type="button"
                      onClick={openBrowserSettingsHelp}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-500 text-white font-medium shadow-sm hover:bg-red-600 transition"
                    >
                      <BellOff className="w-4 h-4" />
                      How to Unblock
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {notificationKeys.map((key) => (
            <div
              key={key}
              className="flex items-center justify-between px-4 py-3 bg-gray-50 rounded-xl mb-3 dark:bg-slate-800"
            >
              <p className="font-medium text-gray-800 dark:text-slate-100 capitalize">
                {key} Notifications
              </p>

              <button
                onClick={() => toggleNotification(key)}
                disabled={notificationLoading}
                className={`w-12 h-6 rounded-full relative ${
                  notifications[key] ? "" : "bg-gray-300 dark:bg-slate-700"
                }`}
                style={
                  notifications[key]
                    ? { backgroundColor: localTheme?.primary }
                    : undefined
                }
              >
                <span
                  className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${
                    notifications[key] ? "right-1" : "left-1"
                  }`}
                />
              </button>
            </div>
          ))}

          <div className="flex items-center justify-between px-4 py-3 bg-gray-50 rounded-xl mb-3 dark:bg-slate-800">
            <div className="flex items-center gap-2">
              <Vibrate className="w-4 h-4 text-gray-500 dark:text-slate-400" />
              <p className="font-medium text-gray-800 dark:text-slate-100">Vibration</p>
            </div>

            <button
              onClick={() => toggleNotification("vibrate")}
              disabled={notificationLoading}
              aria-pressed={notifications.vibrate}
              aria-label="Vibration"
              className={`w-12 h-6 rounded-full relative ${
                notifications.vibrate ? "" : "bg-gray-300 dark:bg-slate-700"
              }`}
              style={
                notifications.vibrate
                  ? { backgroundColor: localTheme?.primary }
                  : undefined
              }
            >
              <span
                className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${
                  notifications.vibrate ? "right-1" : "left-1"
                }`}
              />
            </button>
          </div>

          {notifications.mutedChats.length > 0 && (
            <div className="mb-3 flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-900/25">
              <div className="flex items-center gap-2 min-w-0">
                <BellOff className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <p className="text-sm text-amber-700 dark:text-amber-300">
                  {notifications.mutedChats.length} muted{" "}
                  {notifications.mutedChats.length === 1 ? "chat" : "chats"}
                </p>
              </div>
              <button
                type="button"
                onClick={unmuteAllChats}
                disabled={notificationLoading}
                className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-600 transition disabled:opacity-60"
              >
                Unmute all
              </button>
            </div>
          )}

          <div className="mt-4">
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-3">
              Notification Ringtone
            </label>
            <p className="mb-3 text-sm text-gray-500 dark:text-slate-400">
              The selected ringtone plays while HansariaConnect is open. In
              the background or when closed, Web Push uses your device&apos;s
              system notification sound; browsers do not let PWAs choose a
              custom ringtone for system notifications.
            </p>
            <div className="grid grid-cols-2 gap-3">
              {ringtoneOptions.map((option) => {
                const isActive = notifications.ringtone === option.value;
                return (
                  <div
                    key={option.value}
                    className={`relative flex items-center gap-2 px-4 py-3 rounded-xl border transition ${
                      isActive
                        ? "bg-emerald-50 border-emerald-300 dark:bg-emerald-900/30 dark:border-emerald-800"
                        : "bg-white border-gray-200 hover:bg-gray-50 dark:bg-slate-900 dark:border-slate-700 dark:hover:bg-slate-800"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setRingtone(option.value)}
                      disabled={notificationLoading}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isActive && (
                          <Volume2
                            className="w-4 h-4 shrink-0"
                            style={{ color: localTheme?.primary }}
                          />
                        )}
                        <p className="font-medium text-gray-800 dark:text-slate-100 truncate">
                          {option.name}
                        </p>
                      </div>
                    </button>
                    {option.value !== "none" && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRingtone(option.value, { preview: true });
                        }}
                        aria-label={`Preview ${option.name} ringtone`}
                        title="Preview"
                        className={`shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full transition ${
                          isActive
                            ? "text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/30"
                            : "text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        }`}
                      >
                        <Play className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                onClick={triggerRingtoneUpload}
                className={`px-4 py-3 rounded-xl text-left border transition ${
                  customRingtoneActive
                    ? "bg-emerald-50 border-emerald-300 dark:bg-emerald-900/30 dark:border-emerald-800"
                    : "bg-white border-gray-200 hover:bg-gray-50 dark:bg-slate-900 dark:border-slate-700 dark:hover:bg-slate-800"
                }`}
              >
                <p className="font-medium text-gray-800 dark:text-slate-100">Upload Audio</p>
              </button>
            </div>
            <div className="mt-4 flex flex-col gap-3">
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-200">Custom Ringtone URL</label>
              <input
                type="text"
                value={notifications?.ringtone || ""}
                onChange={(e) => setRingtone(e.target.value)}
                placeholder="https://example.com/ringtone.mp3"
                className="w-full px-4 py-3 border rounded-xl dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={triggerRingtoneUpload}
                  className="px-4 py-3 rounded-xl bg-emerald-500 text-white shadow-sm hover:bg-emerald-600 transition"
                >
                  {ringtoneUploading ? "Uploading…" : "Upload Custom Ringtone"}
                </button>
                {ringtoneUploadError && (
                  <span className="text-sm text-red-500 dark:text-red-400">{ringtoneUploadError}</span>
                )}
              </div>
              <input
                ref={ringtoneInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={handleRingtoneUpload}
              />
              <p className="text-sm text-gray-500 dark:text-slate-400">
                Upload a local ringtone file or paste a remote audio URL.
              </p>
            </div>
          </div>
        </motion.div>

        <motion.div {...fadeIn} className="bg-white rounded-2xl p-6 shadow-lg mt-6 dark:bg-slate-900">
          <div className="flex items-center gap-3 mb-4">
            <Info className="w-6 h-6" style={{ color: localTheme?.primary }} />
            <h2 className="text-xl font-semibold text-gray-800 dark:text-slate-100">About</h2>
          </div>
          <p className="text-gray-600 dark:text-slate-400">HansariaConnect v1.0.0</p>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            © 2026 HansariaConnect. All rights reserved.
          </p>
        </motion.div>
      </div>
    </div>
  );
};

export default Settings;
