import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Types } from "mongoose";

import { connectDB } from "@/lib/db/db";
import Profile from "@/models/profile/Profile";
import { apiError, parseJson, requireUser } from "@/lib/api/request";
import { getAdminSessionFromRequest } from "@/lib/adminAuth";
import { invalidateNotificationPreferences } from "@/lib/webPush";

/**
 * Mute / unmute a single chat from its notification action button. The chat key
 * matches the notification tag (`direct-<id>` / `group-<id>`), so the service
 * worker can send it as-is without knowing the chat's shape.
 */
const muteSchema = z.object({
  chatKey: z
    .string()
    .max(120)
    .regex(/^(direct|group)-[a-f0-9]{24}$/i, "Invalid chat key"),
  muted: z.boolean(),
});

export async function POST(req: NextRequest) {
  try {
    const userSession = await requireUser(req);
    const adminSession = userSession
      ? null
      : await getAdminSessionFromRequest(req);
    const userId = userSession?.id || adminSession?.userId;
    if (!userId || !Types.ObjectId.isValid(userId)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const parsedBody = await parseJson(req, muteSchema);
    if (!parsedBody.success) return parsedBody.response;

    const { chatKey, muted } = parsedBody.data;

    await connectDB();

    const profile = await Profile.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      muted
        ? { $addToSet: { "notifications.mutedChats": chatKey } }
        : { $pull: { "notifications.mutedChats": chatKey } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    )
      .select("notifications.mutedChats")
      .lean<{ notifications?: { mutedChats?: string[] } } | null>();

    invalidateNotificationPreferences(userId);

    return NextResponse.json({
      success: true,
      mutedChats: profile?.notifications?.mutedChats || [],
    });
  } catch (error: unknown) {
    return apiError(error, "POST /api/notifications/mute");
  }
}
