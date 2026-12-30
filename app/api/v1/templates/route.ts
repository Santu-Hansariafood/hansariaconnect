import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { validateApiKey } from "@/lib/apiKeyAuth";
import { connectDB } from "@/lib/db/db";
import Admin from "@/models/admin/Admin";
import AdminTemplate from "@/models/admin/AdminTemplate";
import { readJsonRequestBody } from "@/lib/apiRequestBody";
import { templateActionButtonsSchema } from "@/lib/templateActionButtons";
import {
  serializeTemplateContentBlocks,
  templateContentBlocksSchema,
} from "@/lib/templateContentBlocks";

const requestSchema = z.object({
  adminId: z.string().optional(),
  name: z.string().trim().min(1).max(100),
  body: z.string().trim().max(2000).optional(),
  subject: z.string().trim().max(2000).optional(),
  header: z.string().trim().max(2000).optional(),
  footer: z.string().trim().max(2000).optional(),
  defaultLanguage: z
    .string()
    .trim()
    .regex(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i)
    .optional(),
  folder: z.string().trim().min(1).max(80).optional(),
  translations: z.record(z.string(), z.string().max(2000)).optional(),
  buttons: templateActionButtonsSchema.optional(),
  contentBlocks: templateContentBlocksSchema.optional(),
});

export async function GET(req: NextRequest) {
  const auth = await validateApiKey(req, "manageTemplates");
  if ("error" in auth) {
    return NextResponse.json(
      { success: false, error: auth.error },
      { status: auth.status },
    );
  }

  await connectDB();
  const templates = await AdminTemplate.find({
    adminId: String(auth.apiKey.adminId),
  })
    .select(
      "_id adminId name body subject header footer defaultLanguage folder translations buttons contentBlocks createdAt updatedAt",
    )
    .sort({ updatedAt: -1 })
    .lean();

  return NextResponse.json({ success: true, templates });
}

export async function POST(req: NextRequest) {
  const auth = await validateApiKey(req, "manageTemplates");
  if ("error" in auth) {
    return NextResponse.json(
      { success: false, error: auth.error },
      { status: auth.status },
    );
  }

  const bodyResult = await readJsonRequestBody(req);
  if (!bodyResult.success) {
    return NextResponse.json(
      {
        success: false,
        error:
          bodyResult.reason === "too_large"
            ? "Request body exceeds the 2 MB limit"
            : "Request body must be valid JSON",
      },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }

  const parsed = requestSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message || "Invalid template",
      },
      { status: 400 },
    );
  }

  try {
    await connectDB();
    const keyOwnerId = String(auth.apiKey.adminId);
    const keyOwner = await Admin.findById(keyOwnerId)
      .select("isSuperAdmin")
      .lean();
    const requestedAdminId = parsed.data.adminId?.trim();
    const adminId =
      keyOwner?.isSuperAdmin && requestedAdminId
        ? requestedAdminId
        : keyOwnerId;

    if (keyOwner?.isSuperAdmin && requestedAdminId) {
      if (!Types.ObjectId.isValid(adminId)) {
        return NextResponse.json(
          { success: false, error: "Admin workspace not found" },
          { status: 404 },
        );
      }
      const ownerExists = await Admin.exists({ _id: adminId });
      if (!ownerExists) {
        return NextResponse.json(
          { success: false, error: "Admin workspace not found" },
          { status: 404 },
        );
      }
    } else if (requestedAdminId && requestedAdminId !== keyOwnerId) {
      return NextResponse.json(
        {
          success: false,
          error: "This API key cannot access that admin workspace",
        },
        { status: 403 },
      );
    }

    const contentBlocks = parsed.data.contentBlocks;
    const renderedBlocks = contentBlocks
      ? serializeTemplateContentBlocks(contentBlocks)
      : undefined;
    const templateBody = renderedBlocks?.body || parsed.data.body?.trim() || "";
    const subject = renderedBlocks
      ? ""
      : (parsed.data.subject || parsed.data.header || "").trim();
    const footer = renderedBlocks ? "" : (parsed.data.footer || "").trim();
    if (!templateBody) {
      return NextResponse.json(
        {
          success: false,
          error: "Template body or non-empty contentBlocks are required",
        },
        { status: 400 },
      );
    }
    if (
      templateBody.length > 2000 ||
      subject.length > 2000 ||
      footer.length > 2000
    ) {
      return NextResponse.json(
        { success: false, error: "Template text cannot exceed 2,000 characters" },
        { status: 400 },
      );
    }

    const defaultLanguage = (
      parsed.data.defaultLanguage || "en"
    ).toLowerCase();
    const translations = parsed.data.translations || {};
    if (
      Object.entries(translations).some(
        ([language, text]) =>
          !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(language) ||
          text.trim().length > 2000,
      )
    ) {
      return NextResponse.json(
        { success: false, error: "Invalid template translations" },
        { status: 400 },
      );
    }

    const existing = await AdminTemplate.exists({
      adminId,
      name: parsed.data.name,
    });
    if (existing) {
      return NextResponse.json(
        {
          success: false,
          error: "A template with this name already exists in this workspace",
        },
        { status: 409 },
      );
    }

    const template = await AdminTemplate.create({
      adminId,
      name: parsed.data.name,
      body: templateBody,
      subject,
      header: "",
      footer,
      defaultLanguage,
      folder: parsed.data.folder || "General",
      translations: Object.fromEntries(
        Object.entries(translations).map(([language, text]) => [
          language.toLowerCase(),
          text.trim(),
        ]),
      ),
      buttons:
        renderedBlocks?.buttons || parsed.data.buttons || [],
      contentBlocks: contentBlocks || [],
    });

    return NextResponse.json(
      {
        success: true,
        template: {
          ...template.toObject(),
          subject: template.subject || "",
        },
      },
      { status: 201 },
    );
  } catch (error: unknown) {
    console.error("[api/v1/templates] Failed to create template:", error);
    return NextResponse.json(
      { success: false, error: "Failed to create template" },
      { status: 500 },
    );
  }
}
