import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { validateMessageApiKey } from "@/lib/apiKeyAuth";
import { connectDB } from "@/lib/db/db";
import User from "@/models/user/User";
import Admin from "@/models/admin/Admin";
import AdminTemplate from "@/models/admin/AdminTemplate";
import {
  joinTemplateParts,
  renderMessageTemplate,
} from "@/lib/messageTemplates";
import { getLocalizedTemplateText } from "@/lib/templateTranslations";
import { normalizeIndianMobile } from "@/lib/auth/normalizeIndianMobile";
import { readJsonRequestBody } from "@/lib/apiRequestBody";
import { sendSmsMessage, SmsNotConfiguredError } from "@/lib/sms";
import {
  applyApiRateLimitHeaders,
  consumeApiRateLimit,
  RateLimitStoreUnavailableError,
} from "@/lib/apiRateLimit";

const MAX_SMS_LENGTH = 1600;

const requestSchema = z.object({
  toUserId: z.string(),
  text: z.string().max(MAX_SMS_LENGTH).optional(),
  templateId: z.string().optional(),
  templateName: z.string().trim().min(1).max(100).optional(),
  language: z.string().trim().regex(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i).optional(),
  adminId: z.string().optional(),
  variables: z
    .record(
      z.string(),
      z.union([z.string().max(10000), z.number(), z.boolean()]),
    )
    .optional()
    .default({})
    .refine((variables) => Object.keys(variables).length <= 100, {
      message: "A maximum of 100 template variables is allowed",
    }),
});

export async function POST(req: NextRequest) {
  try {
    const authResult = await validateMessageApiKey(req, "sendMessage");
    if ("error" in authResult) {
      return NextResponse.json(
        { success: false, error: authResult.error },
        { status: authResult.status },
      );
    }

    let rateLimit = await consumeApiRateLimit(
      String(authResult.apiKey._id),
      0,
    );
    if (!rateLimit.allowed) {
      const response = NextResponse.json(
        {
          success: false,
          error: "API rate limit exceeded",
          retryAfter: rateLimit.retryAfter,
        },
        { status: 429 },
      );
      applyApiRateLimitHeaders(response.headers, rateLimit);
      return response;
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
          error: parsed.error.issues[0]?.message || "Invalid request",
        },
        { status: 400 },
      );
    }
    const input = parsed.data;
    if (input.templateId && input.templateName) {
      return NextResponse.json(
        { success: false, error: "Provide templateName or templateId, not both" },
        { status: 400 },
      );
    }

    await connectDB();

    const recipientPhone = normalizeIndianMobile(input.toUserId);
    if (!Types.ObjectId.isValid(input.toUserId) && !recipientPhone) {
      return NextResponse.json(
        {
          success: false,
          error:
            "toUserId must be a chat account ID or a valid registered Indian mobile number",
        },
        { status: 400 },
      );
    }
    const recipientProfile = await User.findOne(
      Types.ObjectId.isValid(input.toUserId)
        ? { _id: input.toUserId }
        : { mobile: recipientPhone },
    )
      .select("_id mobile preferredLanguage")
      .lean();
    if (!recipientProfile) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Recipient account not found. Register this recipient once in HansariaConnect, then use their registered mobile number or chat account ID.",
        },
        { status: 404 },
      );
    }
    const recipientMobile = normalizeIndianMobile(recipientProfile.mobile);
    if (!recipientMobile) {
      return NextResponse.json(
        {
          success: false,
          error:
            "This recipient has no valid registered Indian mobile number on file, so an SMS cannot be delivered.",
        },
        { status: 400 },
      );
    }
    const toE164 = `+91${recipientMobile}`;
    const language =
      input.language || recipientProfile.preferredLanguage || "en";

    const keyOwner = await Admin.findById(String(authResult.apiKey.adminId))
      .select("isSuperAdmin")
      .lean();
    const requestedAdminId = input.adminId?.trim();
    if (requestedAdminId && !Types.ObjectId.isValid(requestedAdminId)) {
      return NextResponse.json(
        { success: false, error: "adminId must be a valid workspace ID" },
        { status: 400 },
      );
    }
    if (
      requestedAdminId &&
      !keyOwner?.isSuperAdmin &&
      requestedAdminId !== String(authResult.apiKey.adminId)
    ) {
      return NextResponse.json(
        { success: false, error: "This API key cannot access that admin workspace" },
        { status: 403 },
      );
    }
    if (
      requestedAdminId &&
      keyOwner?.isSuperAdmin &&
      !(await Admin.exists({ _id: requestedAdminId }))
    ) {
      return NextResponse.json(
        { success: false, error: "Admin workspace not found" },
        { status: 404 },
      );
    }
    const templateScope = keyOwner?.isSuperAdmin
      ? requestedAdminId
        ? { adminId: requestedAdminId }
        : {}
      : { adminId: String(authResult.apiKey.adminId) };

    let messageText = input.text || "";
    let savedTemplateName: string | undefined;
    if (input.templateName) {
      const matchingTemplates = await AdminTemplate.find({
        name: input.templateName,
        ...templateScope,
      })
        .select("name body subject header footer translations isApproved")
        .limit(keyOwner?.isSuperAdmin ? 2 : 1)
        .lean();
      if (matchingTemplates.length > 1) {
        return NextResponse.json(
          {
            success: false,
            error: "Template name is used by multiple workspaces; provide templateId instead",
          },
          { status: 409 },
        );
      }
      const savedTemplate = matchingTemplates[0];
      if (!savedTemplate) {
        return NextResponse.json(
          {
            success: false,
            error: `No template named "${input.templateName}" in this workspace. Check the name in My templates, or pass templateId instead.`,
          },
          { status: 404 },
        );
      }
      if (!savedTemplate.isApproved) {
        return NextResponse.json(
          {
            success: false,
            error: `Template "${savedTemplate.name}" is not approved. Approve it in Admin > Templates before sending.`,
          },
          { status: 403 },
        );
      }
      messageText = joinTemplateParts(
        savedTemplate.subject || savedTemplate.header,
        getLocalizedTemplateText(
          savedTemplate.body,
          savedTemplate.translations,
          language,
        ),
        savedTemplate.footer,
      );
      savedTemplateName = savedTemplate.name;
    } else if (input.templateId) {
      if (!Types.ObjectId.isValid(input.templateId)) {
        return NextResponse.json(
          { success: false, error: "Template not found for this API key" },
          { status: 404 },
        );
      }
      const savedTemplate = await AdminTemplate.findOne({
        _id: input.templateId,
        ...templateScope,
      })
        .select("name body subject header footer translations isApproved")
        .lean();
      if (!savedTemplate) {
        return NextResponse.json(
          { success: false, error: "Template not found for this API key" },
          { status: 404 },
        );
      }
      if (!savedTemplate.isApproved) {
        return NextResponse.json(
          {
            success: false,
            error: `Template "${savedTemplate.name}" is not approved. Approve it in Admin > Templates before sending.`,
          },
          { status: 403 },
        );
      }
      messageText = joinTemplateParts(
        savedTemplate.subject || savedTemplate.header,
        getLocalizedTemplateText(
          savedTemplate.body,
          savedTemplate.translations,
          language,
        ),
        savedTemplate.footer,
      );
      savedTemplateName = savedTemplate.name;
    }

    if (input.templateId || input.templateName) {
      const rendered = renderMessageTemplate(messageText, input.variables);
      if (rendered.missingVariables.length) {
        return NextResponse.json(
          {
            success: false,
            error: `Provide values for template variables: ${rendered.missingVariables.join(", ")}`,
            missingVariables: rendered.missingVariables,
          },
          { status: 400 },
        );
      }
      messageText = rendered.text;
    }
    if (!messageText.trim()) {
      return NextResponse.json(
        { success: false, error: "text or a saved message template is required" },
        { status: 400 },
      );
    }
    if (messageText.length > MAX_SMS_LENGTH) {
      return NextResponse.json(
        {
          success: false,
          error: `SMS text must be ${MAX_SMS_LENGTH} characters or fewer`,
        },
        { status: 400 },
      );
    }

    rateLimit = await consumeApiRateLimit(
      String(authResult.apiKey._id),
      1,
      false,
    );
    if (!rateLimit.allowed) {
      const response = NextResponse.json(
        {
          success: false,
          error: "API rate limit exceeded",
          retryAfter: rateLimit.retryAfter,
        },
        { status: 429 },
      );
      applyApiRateLimitHeaders(response.headers, rateLimit);
      return response;
    }

    const sent = await sendSmsMessage({ to: toE164, body: messageText });

    const response = NextResponse.json(
      {
        success: true,
        message: {
          id: sent.sid,
          type: "sms",
          from: sent.from,
          to: sent.to,
          text: messageText,
          template: savedTemplateName,
          status: sent.status,
          timestamp: new Date().toISOString(),
        },
      },
      { status: 201 },
    );
    applyApiRateLimitHeaders(response.headers, rateLimit);
    return response;
  } catch (error: unknown) {
    if (error instanceof SmsNotConfiguredError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 503 },
      );
    }
    if (error instanceof RateLimitStoreUnavailableError) {
      return NextResponse.json(
        { success: false, error: "API rate limiting is temporarily unavailable" },
        { status: 503 },
      );
    }
    console.error("[api/v1/messages/sms] Failed to send SMS:", error);
    return NextResponse.json(
      { success: false, error: "Failed to send SMS" },
      { status: 500 },
    );
  }
}
