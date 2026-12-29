import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { validateMessageApiKey } from "@/lib/apiKeyAuth";
import { getApiCorsOrigin } from "@/lib/apiCors";
import { connectDB } from "@/lib/db/db";
import { normalizeIndianMobile } from "@/lib/auth/normalizeIndianMobile";
import Admin from "@/models/admin/Admin";
import AdminTemplate from "@/models/admin/AdminTemplate";
import User from "@/models/user/User";

const CHECK_ORDER = [
  "apiKey",
  "request",
  "sender",
  "adminWorkspace",
  "template",
] as const;

type CheckName = (typeof CHECK_ORDER)[number];
type CheckState = "ok" | "failed" | "skipped";

type CheckReport = Record<CheckName, CheckState>;

const createCheckReport = (): CheckReport =>
  CHECK_ORDER.reduce((report, name) => {
    report[name] = "skipped";
    return report;
  }, {} as CheckReport);

export async function GET(req: NextRequest) {
  const checks = createCheckReport();
  const diagnostics = {
    requestOrigin: req.headers.get("origin"),
    allowedOrigin: getApiCorsOrigin(req.headers.get("origin")),
    checkedAt: new Date().toISOString(),
  };
  const failure = (
    failedAt: CheckName,
    status: number,
    error: string,
  ): NextResponse => {
    checks[failedAt] = "failed";
    return NextResponse.json(
      { success: false, error, failedAt, checks, diagnostics },
      { status },
    );
  };

  const authResult = await validateMessageApiKey(req, "sendMessage");
  if ("error" in authResult) {
    return failure("apiKey", authResult.status ?? 401, authResult.error);
  }
  checks.apiKey = "ok";
  const expectedApiKeyId =
    req.nextUrl.searchParams.get("expectedApiKeyId")?.trim() || "";
  if (
    expectedApiKeyId &&
    String(authResult.apiKey._id) !== expectedApiKeyId
  ) {
    return failure(
      "apiKey",
      403,
      "The checked API key does not match the selected workspace key.",
    );
  }

  /*
   * Everything past the API key is optional, so the simplest possible
   * connection check is a single request that carries only the key:
   *
   *   curl -H "Authorization: Bearer $HANSARIA_API_KEY" <test url>
   *
   * Add `templateName` to confirm the template resolves as well — the name is
   * what the admin UI shows, so an integration never has to copy an internal
   * ID. `templateId`, `adminId`, `senderUserId`, and `senderPhoneNumber` are
   * accepted for deeper checks; anything not supplied is reported as `skipped`
   * instead of failing, so a valid key alone returns `success: true`.
   */
  const templateId = req.nextUrl.searchParams.get("templateId")?.trim() || "";
  const templateName =
    req.nextUrl.searchParams.get("templateName")?.trim() || "";
  const adminId = req.nextUrl.searchParams.get("adminId")?.trim() || "";
  const requestedSenderUserId =
    req.nextUrl.searchParams.get("senderUserId")?.trim() || "";
  const requestedSenderPhoneNumber =
    req.nextUrl.searchParams.get("senderPhoneNumber")?.trim() || "";
  if (requestedSenderUserId && requestedSenderPhoneNumber) {
    return failure(
      "request",
      400,
      "Provide senderUserId or senderPhoneNumber, not both",
    );
  }
  if (templateId && templateName) {
    return failure(
      "request",
      400,
      "Provide templateName or templateId, not both",
    );
  }
  if (
    (templateId && !Types.ObjectId.isValid(templateId)) ||
    (adminId && !Types.ObjectId.isValid(adminId))
  ) {
    return failure(
      "request",
      400,
      "adminId and templateId must be valid IDs when provided",
    );
  }
  if (templateName.length > 100) {
    return failure(
      "request",
      400,
      "templateName must be 100 characters or fewer",
    );
  }
  checks.request = "ok";

  await connectDB();

  const keyOwner = await Admin.findById(String(authResult.apiKey.adminId))
    .select("isSuperAdmin")
    .lean();
  const senderPhoneNumber =
    requestedSenderPhoneNumber ||
    (requestedSenderUserId && !Types.ObjectId.isValid(requestedSenderUserId)
      ? requestedSenderUserId
      : "");
  let resolvedSenderUserId = Types.ObjectId.isValid(requestedSenderUserId)
    ? requestedSenderUserId
    : "";
  if (senderPhoneNumber) {
    const normalizedSenderPhone = normalizeIndianMobile(senderPhoneNumber);
    if (!normalizedSenderPhone) {
      return failure(
        "sender",
        400,
        "senderPhoneNumber must be a valid Indian mobile number",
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
      return failure(
        "sender",
        404,
        "No registered sender chat account was found for this phone number in the API key's workspace.",
      );
    }
    resolvedSenderUserId = String(senderAccount._id);
  }

  if (
    authResult.apiKey.senderUserId &&
    resolvedSenderUserId &&
    String(authResult.apiKey.senderUserId) !== resolvedSenderUserId
  ) {
    return failure(
      "sender",
      403,
      "The supplied sender must match the sender bound to this API key",
    );
  }
  const senderId = String(
    authResult.apiKey.senderUserId || resolvedSenderUserId,
  );
  if (senderId) {
    if (!Types.ObjectId.isValid(senderId)) {
      return failure(
        "sender",
        400,
        "Provide senderPhoneNumber or a chat-account ID in senderUserId, or bind a sender to this API key.",
      );
    }

    const sender = await User.exists({ _id: senderId });
    if (!sender) {
      return failure(
        "sender",
        404,
        "The sender account bound to this API key no longer exists. Update the sender in Admin > API Keys.",
      );
    }
    checks.sender = "ok";
  }

  if (adminId || templateId || templateName) {
    if (adminId) {
      if (
        !keyOwner?.isSuperAdmin &&
        adminId !== String(authResult.apiKey.adminId)
      ) {
        return failure(
          "adminWorkspace",
          403,
          "This API key cannot access that admin workspace",
        );
      }
      if (keyOwner?.isSuperAdmin && !(await Admin.exists({ _id: adminId }))) {
        return failure("adminWorkspace", 404, "Admin workspace not found");
      }
      checks.adminWorkspace = "ok";
    }

    /*
     * Resolve by name first: the name is what the admin UI displays, so it is
     * the one credential an integrator can copy without opening the database.
     * Either way the lookup is scoped to the key's own workspace unless an
     * explicit adminId was supplied, which is what every non-super-admin key
     * already uses.
     */
    if (templateId || templateName) {
      const templateScope = adminId || String(authResult.apiKey.adminId);
      const matches = await AdminTemplate.find(
        templateName
          ? { name: templateName, adminId: templateScope }
          : { _id: templateId, adminId: templateScope },
      )
        .select("_id name")
        .limit(templateName ? 2 : 1)
        .lean();
      /*
       * A name that matches more than one template cannot be sent with, so the
       * check must not report it as ready either.
       */
      if (matches.length > 1) {
        return failure(
          "template",
          409,
          `The name "${templateName}" matches more than one template. Pass templateId instead.`,
        );
      }
      if (!matches.length) {
        return failure(
          "template",
          404,
          templateName
            ? `No template named "${templateName}" in this workspace. Check the name in My templates, or pass templateId instead.`
            : "Template not found for this API key. Use a template from the key owner’s workspace.",
        );
      }
      checks.template = "ok";
    }
  }

  const verified = Object.entries(checks)
    .filter(([, state]) => state === "ok")
    .map(([name]) => name);
  const skipped = Object.entries(checks)
    .filter(([, state]) => state === "skipped")
    .map(([name]) => name);

  return NextResponse.json({
    success: true,
    message:
      skipped.length === 0
        ? "Connection successful. The API key, admin workspace, sender, and template are ready."
        : `Connection successful. Verified: ${verified.join(", ")}. Skipped (not supplied): ${skipped.join(", ")}.`,
    checks,
    diagnostics,
  });
}
