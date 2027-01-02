import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { connectDB } from "@/lib/db/db";
import { apiError, requireUser } from "@/lib/api/request";
import AdminTemplate from "@/models/admin/AdminTemplate";
import User from "@/models/user/User";
import { normalizeTemplateTranslations } from "@/lib/templateTranslations";

export async function GET(req: NextRequest) {
  try {
    const session = await requireUser(req);
    if (!session?.id || !Types.ObjectId.isValid(session.id)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();
    const user = await User.findById(session.id)
      .select("createdByAdminId preferredLanguage")
      .lean();
    const workspaceId = user?.createdByAdminId;

    if (!workspaceId) {
      return NextResponse.json(
        {
          templates: [],
          preferredLanguage: user?.preferredLanguage || "en",
        },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const templates = await AdminTemplate.find({
      adminId: String(workspaceId),
      isApproved: true,
    })
      .select("_id name body subject header footer defaultLanguage translations updatedAt")
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();

    return NextResponse.json(
      {
        templates: templates.map((template) => ({
          id: String(template._id),
          name: template.name,
          body: template.body,
          subject: template.subject || "",
          header: template.header || "",
          footer: template.footer || "",
          defaultLanguage: template.defaultLanguage || "en",
          translations: normalizeTemplateTranslations(template.translations),
        })),
        preferredLanguage: user.preferredLanguage || "en",
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error: unknown) {
    return apiError(error, "GET /api/messages/templates");
  }
}
