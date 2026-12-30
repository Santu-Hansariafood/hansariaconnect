import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db/db";
import Profile from "@/models/profile/Profile";
import User from "@/models/user/User";
import { apiError, parseJson, requireUser } from "@/lib/api/request";
import type { TemplateActionType } from "@/lib/templateActionButtons";

type ThemeSettings = {
  wallpaper?: string;
  wallpaperImage?: string;
  primary?: string;
  secondary?: string;
  textSize?: string;
};

type NotificationSettings = {
  messages?: boolean;
  groups?: boolean;
  enabled?: boolean;
  vibrate?: boolean;
  ringtone?: string;
  mutedChats?: string[];
};

type StoredSettings = {
  theme?: ThemeSettings;
  notifications?: NotificationSettings;
  preferredLanguage?: string;
  allowedTemplateActions?: TemplateActionType[];
  workspaceBroadcastsOptIn?: boolean;
};

const settingsSchema = z.object({
  preferredLanguage: z
    .string()
    .regex(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i)
    .optional(),
  allowedTemplateActions: z
    .array(z.enum(["call", "reply", "confirm"]))
    .max(3)
    .refine((actions) => new Set(actions).size === actions.length, {
      message: "Action button preferences must be unique",
    })
    .optional(),
  workspaceBroadcastsOptIn: z.boolean().optional(),
  theme: z
    .object({
      wallpaper: z.string().max(200).optional(),
      wallpaperImage: z.string().url().max(2000).optional().or(z.literal("")),
      primary: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
      secondary: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
      textSize: z.enum(["text-sm", "text-base", "text-lg"]).optional(),
    })
    .optional(),
  notifications: z
    .object({
      messages: z.boolean().optional(),
      groups: z.boolean().optional(),
      enabled: z.boolean().optional(),
      vibrate: z.boolean().optional(),
      ringtone: z.string().max(200).optional(),
      mutedChats: z.array(z.string().max(120)).max(500).optional(),
    })
    .optional(),
});

export async function GET(req: NextRequest) {
  try {
    const session = await requireUser(req);
    if (!session?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const profile = await Profile.findOne({ userId: session.id }).lean();
    const user = await User.findById(session.id)
      .select(
        "preferredLanguage allowedTemplateActions workspaceBroadcastsOptIn",
      )
      .lean();
    const allowedTemplateActions = user?.allowedTemplateActions || [
      "call",
      "reply",
      "confirm",
    ];
    if (!profile) {
      return NextResponse.json({
        theme: {
          wallpaper: "",
          wallpaperImage: "",
          primary: "#10b981",
          textSize: "text-base",
        },
        notifications: {
          messages: true,
          groups: true,
          enabled: true,
          vibrate: true,
          ringtone: "whatsapp",
          mutedChats: [],
        },
        preferredLanguage: user?.preferredLanguage || "en",
        allowedTemplateActions,
        workspaceBroadcastsOptIn: user?.workspaceBroadcastsOptIn || false,
      });
    }

    return NextResponse.json({
      theme: (profile as StoredSettings).theme || {
        wallpaper: "",
        wallpaperImage: "",
        primary: "#10b981",
        textSize: "text-base",
      },
      notifications: (profile as StoredSettings).notifications || {
        messages: true,
        groups: true,
        enabled: true,
        vibrate: true,
        ringtone: "whatsapp",
        mutedChats: [],
      },
      preferredLanguage: user?.preferredLanguage || "en",
      allowedTemplateActions,
      workspaceBroadcastsOptIn: user?.workspaceBroadcastsOptIn || false,
    });
  } catch (error: unknown) {
    return apiError(error, "GET /api/settings");
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireUser(req);
    if (!session?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const parsedBody = await parseJson(req, settingsSchema);
    if (!parsedBody.success) return parsedBody.response;
    const {
      theme,
      notifications,
      preferredLanguage,
      allowedTemplateActions,
      workspaceBroadcastsOptIn,
    } = parsedBody.data;

    const updateData: StoredSettings = {};
    const currentProfile = await Profile.findOne({ userId: session.id }).lean<StoredSettings>();
    if (theme) {
      updateData.theme = {
        ...(currentProfile?.theme || {}),
        ...theme,
        wallpaper: theme.wallpaper || "",
        wallpaperImage: theme.wallpaperImage || "",
        primary: theme.primary || "#10b981",
        textSize: theme.textSize || "text-base",
      };
    }
    if (notifications) {
      updateData.notifications = {
        ...(currentProfile?.notifications || {}),
        ...(notifications.messages !== undefined && { messages: notifications.messages }),
        ...(notifications.groups !== undefined && { groups: notifications.groups }),
        ...(notifications.enabled !== undefined && { enabled: notifications.enabled }),
        ...(notifications.vibrate !== undefined && { vibrate: notifications.vibrate }),
        ...(notifications.ringtone !== undefined && { ringtone: notifications.ringtone || "whatsapp" }),
        ...(notifications.mutedChats !== undefined && { mutedChats: notifications.mutedChats }),
      };
    }
    const userUpdate: Record<string, unknown> = {};
    if (preferredLanguage) userUpdate.preferredLanguage = preferredLanguage;
    if (allowedTemplateActions) {
      userUpdate.allowedTemplateActions = allowedTemplateActions;
    }
    if (workspaceBroadcastsOptIn !== undefined) {
      userUpdate.workspaceBroadcastsOptIn = workspaceBroadcastsOptIn;
    }
    const updatedUser = Object.keys(userUpdate).length
      ? await User.findByIdAndUpdate(
          session.id,
          { $set: userUpdate },
          { new: true },
        )
          .select("preferredLanguage allowedTemplateActions workspaceBroadcastsOptIn")
          .lean()
      : await User.findById(session.id)
          .select("preferredLanguage allowedTemplateActions workspaceBroadcastsOptIn")
          .lean();

    const updated = Object.keys(updateData).length
      ? await Profile.findOneAndUpdate(
          { userId: session.id },
          { $set: updateData },
          { new: true, upsert: true },
        )
      : await Profile.findOne({ userId: session.id });

    return NextResponse.json({
      theme: (updated as unknown as StoredSettings | null)?.theme,
      notifications: (updated as unknown as StoredSettings | null)?.notifications,
      preferredLanguage: updatedUser?.preferredLanguage || "en",
      allowedTemplateActions:
        updatedUser?.allowedTemplateActions || ["call", "reply", "confirm"],
      workspaceBroadcastsOptIn:
        updatedUser?.workspaceBroadcastsOptIn || false,
    });
  } catch (error: unknown) {
    return apiError(error, "POST /api/settings");
  }
}
