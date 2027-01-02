import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { normalizeIndianMobile } from "@/lib/auth/normalizeIndianMobile";
import { validateMessageApiKey } from "@/lib/apiKeyAuth";
import { connectDB } from "@/lib/db/db";
import {
  decryptDirectMessageContent,
  encryptDirectMessageContent,
} from "@/lib/crypto";
import Message from "@/models/message/Message";
import Conversation from "@/models/conversation/Conversation";
import User from "@/models/user/User";
import Admin from "@/models/admin/Admin";
import AdminTemplate from "@/models/admin/AdminTemplate";
import { joinTemplateParts, renderMessageTemplate } from "@/lib/messageTemplates";
import { getLocalizedTemplateText } from "@/lib/templateTranslations";
import { readJsonRequestBody } from "@/lib/apiRequestBody";
import { isSmsConfigured, sendSmsMessage } from "@/lib/sms";
import {
  invalidateDirectMessages,
  invalidateUserConversations,
} from "@/lib/redis/redis";
import { emitDirectMessageReceived } from "@/lib/socketEmitter";
import { dispatchWebhookEvent } from "@/lib/webhooks";
import {
  applyApiRateLimitHeaders,
  consumeApiRateLimit,
  RateLimitStoreUnavailableError,
} from "@/lib/apiRateLimit";

const MAX_RECIPIENTS = 1000;
const MAX_SMS_RECIPIENTS = 50;
const MAX_SMS_LENGTH = 1600;
const messageTypes = ["image", "video", "voice", "pdf", "excel", "file"] as const;
const senderPhoneSchema = z.union([
  z.string().trim().min(1).max(32),
  z.number().int().positive().transform((value) => String(value)),
]);

const requestSchema = z.object({
  fromUserId: z.string().optional(),
  fromPhoneNumber: senderPhoneSchema.optional(),
  expectedApiKeyId: z.string().optional(),
  adminId: z.string().optional(),
  templateId: z.string().optional(),
  templateName: z.string().trim().min(1).max(100).optional(),
  template: z.string().max(2000).optional(),
  text: z.string().max(10000).optional(),
  deliveryChannel: z.enum(["in-app", "sms"]).default("in-app"),
  recipientScope: z.literal("workspace").optional(),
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
  recipients: z
    .array(
      z.object({
        toUserId: z.string().optional(),
        userId: z.string().optional(),
        language: z.string().trim().regex(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i).optional(),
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
        attachment: z
          .object({
            type: z.enum(messageTypes),
            mediaUrl: z.string().min(1).max(2048),
            fileName: z.string().max(255).optional(),
            fileSize: z.string().max(32).optional(),
          })
          .optional(),
      }),
    )
    .min(1)
    .max(MAX_RECIPIENTS)
    .optional(),
}).superRefine((request, context) => {
  if (!request.recipients && request.recipientScope !== "workspace") {
    context.addIssue({
      code: "custom",
      message: "Provide recipients or set recipientScope to workspace",
      path: ["recipients"],
    });
  }
  if (request.recipients && request.recipientScope) {
    context.addIssue({
      code: "custom",
      message: "Provide recipients or recipientScope, not both",
      path: ["recipientScope"],
    });
  }
  if (request.deliveryChannel === "sms" && request.recipientScope) {
    context.addIssue({
      code: "custom",
      message: "SMS bulk sends require an explicit recipient list",
      path: ["recipientScope"],
    });
  }
  if (
    request.deliveryChannel === "sms" &&
    (request.fromUserId || request.fromPhoneNumber)
  ) {
    context.addIssue({
      code: "custom",
      message: "Sender fields are not used for SMS delivery",
      path: ["fromUserId"],
    });
  }
});

const isHttpsUrl = (value: string) => {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};

export async function POST(req: NextRequest) {
  const requestId = randomUUID();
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
    const parsedBody = requestSchema.safeParse(bodyResult.body);
    if (!parsedBody.success) {
      return NextResponse.json(
        { success: false, error: parsedBody.error.issues[0]?.message || "Invalid request" },
        { status: 400 },
      );
    }
    if (
      parsedBody.data.expectedApiKeyId &&
      String(authResult.apiKey._id) !== parsedBody.data.expectedApiKeyId
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "The API key does not match the selected active key.",
        },
        { status: 403 },
      );
    }

    const deliveryChannel = parsedBody.data.deliveryChannel;
    const isSmsBulk = deliveryChannel === "sms";
    if (
      isSmsBulk &&
      (parsedBody.data.recipients?.length || 0) > MAX_SMS_RECIPIENTS
    ) {
      return NextResponse.json(
        {
          success: false,
          error: `Carrier SMS bulk sends are limited to ${MAX_SMS_RECIPIENTS} recipients per request.`,
        },
        { status: 400 },
      );
    }
    if (isSmsBulk && !isSmsConfigured()) {
      const response = NextResponse.json(
        {
          success: false,
          error: "SMS is not configured on the server.",
        },
        { status: 503 },
      );
      applyApiRateLimitHeaders(response.headers, rateLimit);
      return response;
    }

    const requestedSenderUserId = isSmsBulk
      ? ""
      : parsedBody.data.fromUserId?.trim() || "";
    const requestedSenderPhone =
      parsedBody.data.fromPhoneNumber ||
      (requestedSenderUserId &&
      !Types.ObjectId.isValid(requestedSenderUserId)
        ? requestedSenderUserId
        : "");
    if (requestedSenderUserId && parsedBody.data.fromPhoneNumber) {
      return NextResponse.json(
        {
          success: false,
          error: "Provide fromUserId or fromPhoneNumber, not both",
        },
        { status: 400 },
      );
    }

    await connectDB();
    const keyOwner = await Admin.findById(String(authResult.apiKey.adminId))
      .select("isSuperAdmin")
      .lean();
    let senderId = "";
    if (!isSmsBulk) {
      let requestedSenderId = Types.ObjectId.isValid(requestedSenderUserId)
        ? requestedSenderUserId
        : "";
      if (requestedSenderPhone) {
        const normalizedSenderPhone =
          normalizeIndianMobile(requestedSenderPhone);
        if (!normalizedSenderPhone) {
          return NextResponse.json(
            {
              success: false,
              error: "fromPhoneNumber must be a valid Indian mobile number",
            },
            { status: 400 },
          );
        }

        const senderQuery: Record<string, unknown> = {
          mobile: normalizedSenderPhone,
        };
        if (!keyOwner?.isSuperAdmin) {
          senderQuery.$or = [
            { createdByAdminId: String(authResult.apiKey.adminId) },
            { createdByAdminId: null },
          ];
        }
        const senderAccount = await User.findOne(senderQuery)
          .select("_id")
          .lean();
        if (!senderAccount) {
          return NextResponse.json(
            {
              success: false,
              error:
                "No registered sender chat account was found for this phone number in the API key's workspace.",
            },
            { status: 404 },
          );
        }
        requestedSenderId = String(senderAccount._id);
      }

      if (
        authResult.apiKey.senderUserId &&
        requestedSenderId &&
        String(authResult.apiKey.senderUserId) !== requestedSenderId
      ) {
        return NextResponse.json(
          {
            success: false,
            error:
              "The supplied sender must match the sender bound to this API key",
          },
          { status: 403 },
        );
      }
      senderId = String(authResult.apiKey.senderUserId || requestedSenderId);
      if (!Types.ObjectId.isValid(senderId)) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Provide fromPhoneNumber or a chat-account ID in fromUserId, or bind a sender to this API key.",
          },
          { status: 400 },
        );
      }
    }

    const requestedAdminId = parsedBody.data.adminId?.trim();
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

    if (parsedBody.data.templateId && parsedBody.data.templateName) {
      return NextResponse.json(
        { success: false, error: "Provide templateName or templateId, not both" },
        { status: 400 },
      );
    }

    const matchingTemplates = parsedBody.data.templateName
      ? await AdminTemplate.find({
          name: parsedBody.data.templateName,
          ...templateScope,
        })
          .select("name body subject header footer translations buttons isApproved")
          .limit(keyOwner?.isSuperAdmin ? 2 : 1)
          .lean()
      : [];
    if (matchingTemplates.length > 1) {
      return NextResponse.json(
        {
          success: false,
          error: "Template name is used by multiple workspaces; provide templateId instead",
        },
        { status: 409 },
      );
    }
    const savedTemplate = parsedBody.data.templateName
      ? matchingTemplates[0]
      : parsedBody.data.templateId
        ? Types.ObjectId.isValid(parsedBody.data.templateId)
          ? await AdminTemplate.findOne({
              _id: parsedBody.data.templateId,
              ...templateScope,
            })
              .select("name body subject header footer translations buttons isApproved")
              .lean()
          : null
        : undefined;
    if (
      (parsedBody.data.templateName || parsedBody.data.templateId) &&
      !savedTemplate
    ) {
      return NextResponse.json(
        {
          success: false,
          error: parsedBody.data.templateName
            ? `No template named "${parsedBody.data.templateName}" in this workspace. Check the name in My templates, or pass templateId instead.`
            : "Template not found for this API key",
        },
        { status: 404 },
      );
    }
    if (savedTemplate && !savedTemplate.isApproved) {
      return NextResponse.json(
        {
          success: false,
          error: `Template "${savedTemplate.name}" is not approved. Approve it in Admin > Templates before sending.`,
        },
        { status: 403 },
      );
    }
    const templateText = savedTemplate
      ? joinTemplateParts(
          savedTemplate.subject || savedTemplate.header,
          savedTemplate.body,
          savedTemplate.footer,
        )
      : parsedBody.data.template || parsedBody.data.text;
    const savedTemplateName = savedTemplate?.name;
    if (!templateText) {
      return NextResponse.json(
        {
          success: false,
          error: "Provide a saved templateName or template text",
        },
        { status: 400 },
      );
    }

    if (!isSmsBulk) {
      const sender = await User.exists({ _id: senderId });
      if (!sender) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Sender account not found. Check the chat account ID bound to this API key; the account must still exist.",
          },
          { status: 400 },
        );
      }
    }

    const recipientScope = parsedBody.data.recipientScope;
    const workspaceId = requestedAdminId || String(authResult.apiKey.adminId);
    const workspaceRecipients = recipientScope
      ? await User.find({
          createdByAdminId: workspaceId,
          workspaceBroadcastsOptIn: true,
        })
        .select("_id mobile preferredLanguage")
          .lean()
      : [];
    const recipients: NonNullable<
      z.infer<typeof requestSchema>["recipients"]
    > =
      parsedBody.data.recipients ||
      workspaceRecipients.map((user) => ({
        toUserId: user.mobile,
        language: user.preferredLanguage || "en",
        variables: parsedBody.data.variables,
      }));
    if (recipientScope && !recipients.length) {
      const response = NextResponse.json({
        success: true,
        recipientScope,
        eligible: 0,
        queued: 0,
        skipped: 0,
        message: "No opted-in users were found in this workspace.",
      });
      applyApiRateLimitHeaders(response.headers, rateLimit);
      return response;
    }
    const recipientTargets = recipients.map((recipient) => {
      const input = String(recipient.toUserId || recipient.userId || "").trim();
      if (Types.ObjectId.isValid(input)) {
        return { recipient, userId: input, mobile: null };
      }
      const mobile = normalizeIndianMobile(input);
      return mobile ? { recipient, userId: null, mobile } : null;
    });
    if (recipientTargets.some((target) => !target)) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Every recipient needs a valid chat account ID or registered Indian mobile number",
        },
        { status: 400 },
      );
    }
    const validTargets = recipientTargets.filter(
      (target): target is NonNullable<typeof target> => target !== null,
    );
    const targetKeys = validTargets.map((target) =>
      target.mobile
        ? `mobile:${target.mobile}`
        : `user:${target.userId?.toLowerCase()}`,
    );
    if (new Set(targetKeys).size !== targetKeys.length) {
      return NextResponse.json(
        { success: false, error: "Each recipient may only appear once per batch" },
        { status: 400 },
      );
    }
    const recipientIds = validTargets.flatMap((target) =>
      target.userId ? [target.userId] : [],
    );
    const recipientMobiles = validTargets.flatMap((target) =>
      target.mobile ? [target.mobile] : [],
    );
    const recipientProfiles = await User.find({
      $or: [
        ...(recipientIds.length ? [{ _id: { $in: recipientIds } }] : []),
        ...(recipientMobiles.length
          ? [{ mobile: { $in: recipientMobiles } }]
          : []),
      ],
    })
      .select("_id mobile preferredLanguage")
      .lean();
    const profilesById = new Map(
      recipientProfiles.map((profile) => [String(profile._id), profile]),
    );
    const profilesByMobile = new Map(
      recipientProfiles.map((profile) => [profile.mobile, profile]),
    );
    const resolvedRecipients = validTargets.map((target) => {
      const profile = target.userId
        ? profilesById.get(target.userId)
        : target.mobile
          ? profilesByMobile.get(target.mobile)
          : undefined;
      return {
        target,
        profile,
        recipientInput: String(
          target.recipient.toUserId || target.recipient.userId || "",
        ),
      };
    });
    const knownRecipients = resolvedRecipients.filter(
      (item): item is typeof item & { profile: NonNullable<typeof item.profile> } =>
        Boolean(item.profile),
    );
    const unknownRecipients = resolvedRecipients.filter(
      (item) => !item.profile,
    );
    const uniqueRecipientIds = new Set(
      knownRecipients.map((item) => String(item.profile._id)),
    );
    if (uniqueRecipientIds.size !== knownRecipients.length) {
      return NextResponse.json(
        { success: false, error: "Each recipient may only appear once per batch" },
        { status: 400 },
      );
    }
    const recipientLanguages = new Map(
      recipientProfiles.map((profile) => [
        String(profile._id),
        profile.preferredLanguage || "en",
      ]),
    );

    const preparedMessages: Array<{
      recipient: string;
      toUserId: string;
      smsTo?: string;
      text: string;
      type: "text" | (typeof messageTypes)[number];
      mediaUrl: string;
      fileName: string;
      fileSize: string;
    }> = [];
    const skippedRecipients: Array<{
      recipient: string;
      toUserId: string;
      status: "skipped";
      attempts: number;
      error: string;
    }> = unknownRecipients.map(({ target }) => ({
      recipient: target.mobile || String(target.userId || ""),
      toUserId: "",
      status: "skipped",
      attempts: 0,
      error: "Recipient is not registered in HansariaConnect; no message was sent.",
    }));

    for (const { target, profile, recipientInput } of knownRecipients) {
      const toUserId = String(profile._id);
      if (!isSmsBulk && toUserId === senderId) {
        skippedRecipients.push({
          recipient: recipientInput,
          toUserId,
          status: "skipped",
          attempts: 0,
          error: "Cannot send a message to the sender account.",
        });
        continue;
      }

      const smsMobile = normalizeIndianMobile(profile.mobile);
      if (isSmsBulk && !smsMobile) {
        return NextResponse.json(
          {
            success: false,
            error: `Recipient ${toUserId} has no valid registered Indian mobile number for SMS.`,
          },
          { status: 400 },
        );
      }

      const language =
        (target.recipient.language ||
          recipientLanguages.get(toUserId) ||
          "en").toLowerCase();
      const recipientTemplateText = savedTemplate
        ? joinTemplateParts(
            savedTemplate.subject || savedTemplate.header,
            getLocalizedTemplateText(
              savedTemplate.body,
              savedTemplate.translations,
              language,
            ),
            savedTemplate.footer,
          )
        : templateText;
      const { text, missingVariables } = renderMessageTemplate(
        recipientTemplateText,
        target.recipient.variables,
      );
      if (missingVariables.length) {
        return NextResponse.json(
          {
            success: false,
            error: `Recipient ${toUserId} is missing template variables: ${missingVariables.join(", ")}`,
          },
          { status: 400 },
        );
      }
      if (isSmsBulk && target.recipient.attachment) {
        return NextResponse.json(
          {
            success: false,
            error: `Recipient ${toUserId} has an attachment; carrier SMS supports text only.`,
          },
          { status: 400 },
        );
      }
      if (text.length > (isSmsBulk ? MAX_SMS_LENGTH : 10000)) {
        return NextResponse.json(
          {
            success: false,
            error: isSmsBulk
              ? `Recipient ${toUserId}'s SMS must be ${MAX_SMS_LENGTH} characters or fewer`
              : `Recipient ${toUserId}'s rendered message is too long`,
          },
          { status: 400 },
        );
      }
      const attachment = target.recipient.attachment;
      if (!text.trim() && isSmsBulk) {
        return NextResponse.json(
          {
            success: false,
            error: `Recipient ${toUserId}'s SMS text cannot be empty.`,
          },
          { status: 400 },
        );
      }
      if (!text.trim() && !attachment) continue;

      const attachmentValues = attachment
        ? [
            renderMessageTemplate(attachment.mediaUrl, target.recipient.variables),
            renderMessageTemplate(attachment.fileName || "", target.recipient.variables),
            renderMessageTemplate(attachment.fileSize || "", target.recipient.variables),
          ]
        : [];
      const missingAttachmentVariables = Array.from(
        new Set(attachmentValues.flatMap((value) => value.missingVariables)),
      );
      if (missingAttachmentVariables.length) {
        return NextResponse.json(
          {
            success: false,
            error: `Recipient ${toUserId} is missing attachment variables: ${missingAttachmentVariables.join(", ")}`,
          },
          { status: 400 },
        );
      }
      const [mediaUrl = "", fileName = "", fileSize = ""] =
        attachmentValues.map((value) => value.text);
      if (attachment && !isHttpsUrl(mediaUrl)) {
        return NextResponse.json(
          {
            success: false,
            error: `Recipient ${toUserId} has an invalid attachment URL; use HTTPS`,
          },
          { status: 400 },
        );
      }
      if (mediaUrl.length > 2048 || fileName.length > 255 || fileSize.length > 32) {
        return NextResponse.json(
          {
            success: false,
            error: `Recipient ${toUserId}'s rendered attachment details are too long`,
          },
          { status: 400 },
        );
      }

      preparedMessages.push({
        recipient: String(recipientInput || toUserId),
        toUserId,
        ...(smsMobile ? { smsTo: `+91${smsMobile}` } : {}),
        text,
        type: attachment?.type || "text",
        mediaUrl,
        fileName,
        fileSize,
      });
    }

    if (!preparedMessages.length && !skippedRecipients.length) {
      const response = NextResponse.json({
        success: true,
        sent: 0,
        queued: 0,
        skipped: 0,
        template: savedTemplateName,
      });
      applyApiRateLimitHeaders(response.headers, rateLimit);
      return response;
    }

    if (preparedMessages.length > 0) {
      rateLimit = await consumeApiRateLimit(
        String(authResult.apiKey._id),
        preparedMessages.length,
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
    }

    if (isSmsBulk) {
      const smsResults: Array<{
        recipient: string;
        toUserId: string;
        status: string;
        messageId?: string;
        error?: string;
      }> = new Array(preparedMessages.length);
      let nextIndex = 0;

      const sendSmsBatch = async () => {
        while (nextIndex < preparedMessages.length) {
          const index = nextIndex++;
          const message = preparedMessages[index];
          try {
            if (!message.smsTo) {
              throw new Error("Recipient has no normalized mobile number");
            }
            const sent = await sendSmsMessage({
              to: message.smsTo,
              body: message.text,
            });
            smsResults[index] = {
              recipient: message.recipient,
              toUserId: message.toUserId,
              status: sent.status,
              messageId: sent.sid,
            };
          } catch (error: unknown) {
            console.error(
              `[api/v1/messages/bulk] Direct SMS failed for recipient ${index} (request ${requestId}):`,
              error,
            );
            smsResults[index] = {
              recipient: message.recipient,
              toUserId: message.toUserId,
              status: "failed",
              error: "Twilio could not submit this SMS.",
            };
          }
        }
      };

      await Promise.all(
        Array.from(
          { length: Math.min(3, preparedMessages.length) },
          sendSmsBatch,
        ),
      );

      const failed = smsResults.filter((item) => item.error).length;
      const submitted = smsResults.length - failed;
      const skipped = skippedRecipients.map((item) => ({
        recipient: item.recipient,
        toUserId: item.toUserId,
        status: "skipped" as const,
        error: item.error,
      }));
      const response = NextResponse.json({
        success: failed === 0 && skipped.length === 0,
        deliveryChannel: "sms",
        status:
          failed === 0 && skipped.length === 0
            ? "completed"
            : submitted > 0
              ? "partial"
              : "failed",
        total: recipients.length,
        submitted,
        failed,
        skipped: skipped.length,
        queued: 0,
        recipients: [...smsResults, ...skipped],
        template: savedTemplateName,
        message:
          "SMS requests were submitted directly to Twilio; initial statuses are not final carrier delivery receipts.",
      });
      applyApiRateLimitHeaders(response.headers, rateLimit);
      return response;
    }

    const inAppResults: Array<{
      recipient: string;
      toUserId: string;
      status: "sent" | "failed";
      messageId?: string;
      error?: string;
    }> = new Array(preparedMessages.length);
    let nextIndex = 0;

    const sendInAppBatch = async () => {
      while (nextIndex < preparedMessages.length) {
        const index = nextIndex++;
        const message = preparedMessages[index];
        const senderObjectId = new Types.ObjectId(senderId);
        const recipientObjectId = new Types.ObjectId(message.toUserId);

        try {
          const encrypted = {
            text: encryptDirectMessageContent(
              senderId,
              message.toUserId,
              message.text,
            ),
            mediaUrl: encryptDirectMessageContent(
              senderId,
              message.toUserId,
              message.mediaUrl,
            ),
            fileName: encryptDirectMessageContent(
              senderId,
              message.toUserId,
              message.fileName,
            ),
            fileSize: encryptDirectMessageContent(
              senderId,
              message.toUserId,
              message.fileSize,
            ),
          };
          const created = await Message.create({
            from: senderObjectId,
            to: recipientObjectId,
            apiKeyId: String(authResult.apiKey._id),
            apiTemplateName: savedTemplateName,
            type: message.type,
            ...encrypted,
            buttons: savedTemplate?.buttons || [],
            status: "sent",
          });

          const userA =
            senderId < message.toUserId
              ? senderObjectId
              : recipientObjectId;
          const userB =
            senderId < message.toUserId
              ? recipientObjectId
              : senderObjectId;
          await Conversation.findOneAndUpdate(
            { userA, userB },
            { userA, userB, lastMessageAt: created.createdAt },
            { upsert: true, runValidators: true },
          );
          await Promise.all([
            invalidateDirectMessages(senderId, message.toUserId),
            invalidateUserConversations(senderId),
            invalidateUserConversations(message.toUserId),
          ]);

          const payload = {
            id: String(created._id),
            from: senderId,
            to: message.toUserId,
            type: message.type,
            text: decryptDirectMessageContent(
              senderId,
              message.toUserId,
              encrypted.text,
            ),
            mediaUrl: decryptDirectMessageContent(
              senderId,
              message.toUserId,
              encrypted.mediaUrl,
            ),
            fileName: decryptDirectMessageContent(
              senderId,
              message.toUserId,
              encrypted.fileName,
            ),
            fileSize: decryptDirectMessageContent(
              senderId,
              message.toUserId,
              encrypted.fileSize,
            ),
            buttons: savedTemplate?.buttons || [],
            timestamp: created.createdAt,
            status: "sent",
          };
          await Promise.all([
            dispatchWebhookEvent(
              String(authResult.apiKey.adminId),
              "message.created",
              { message: payload },
            ),
            emitDirectMessageReceived(senderId, message.toUserId, payload),
          ]);

          inAppResults[index] = {
            recipient: message.recipient,
            toUserId: message.toUserId,
            status: "sent",
            messageId: String(created._id),
          };
        } catch (error: unknown) {
          console.error(
            `[api/v1/messages/bulk] Direct in-app send failed for recipient ${index} (request ${requestId}):`,
            error,
          );
          inAppResults[index] = {
            recipient: message.recipient,
            toUserId: message.toUserId,
            status: "failed",
            error: "Message could not be sent.",
          };
        }
      }
    };

    await Promise.all(
      Array.from(
        { length: Math.min(10, preparedMessages.length) },
        sendInAppBatch,
      ),
    );

    const sent = inAppResults.filter((item) => item.status === "sent").length;
    const failed = inAppResults.filter((item) => item.status === "failed").length;
    const skipped = skippedRecipients.map((item) => ({
      recipient: item.recipient,
      toUserId: item.toUserId,
      status: "skipped" as const,
      error: item.error,
    }));
    const response = NextResponse.json({
      success: failed === 0 && skipped.length === 0,
      deliveryChannel: "in-app",
      status:
        failed === 0 && skipped.length === 0
          ? "completed"
          : sent > 0
            ? "partial"
            : "failed",
      total: recipients.length,
      sent,
      failed,
      skipped: skipped.length,
      queued: 0,
      recipients: [...inAppResults, ...skipped],
      template: savedTemplateName,
    });
    applyApiRateLimitHeaders(response.headers, rateLimit);
    return response;
  } catch (error: unknown) {
    if (error instanceof RateLimitStoreUnavailableError) {
      return NextResponse.json(
        { success: false, error: "API rate limiting is temporarily unavailable" },
        { status: 503 },
      );
    }
    console.error(
      `[api/v1/messages/bulk] Failed to send messages (request ${requestId}):`,
      error,
    );
    return NextResponse.json(
      {
        success: false,
        error: `Failed to send bulk messages (reference: ${requestId})`,
        requestId,
      },
      { status: 500 },
    );
  }
}
