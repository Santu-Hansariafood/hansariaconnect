import { NextRequest, NextResponse } from "next/server";
import { buildOtpEmailTemplate } from "@/lib/emailTemplates";
import { connectDB } from "@/lib/db/db";
import { mailFrom, sendMail } from "@/lib/mailer";
import Admin from "@/models/admin/Admin";
import { signAdminOtpSession, getAuthOtpCookieOptions } from "@/lib/sessionAuth";
import {
  createOtpChallenge,
  invalidateOtpChallenge,
} from "@/lib/auth/otpChallenge";
import {
  consumeOtpSendCooldown,
  consumeAuthRateLimits,
  getAuthRateLimitScopes,
} from "@/lib/auth/authRateLimit";

export const runtime = "nodejs";

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const body = await req.json();
    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (
      !email ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return NextResponse.json(
        { success: false, error: "Enter a valid admin email address." },
        { status: 400 },
      );
    }

    const scopes = getAuthRateLimitScopes(req, email);
    const rateLimit = await consumeAuthRateLimits("admin-otp", [
      { scope: scopes.target, limit: 5, windowSeconds: 15 * 60 },
      { scope: scopes.ip, limit: 15, windowSeconds: 15 * 60 },
    ]);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many verification code requests. Try again later." },
        { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter) } },
      );
    }

    await connectDB();
    const admin = await Admin.findOne({ email }).select(
      "userId email isSuperAdmin",
    );
    const isSuperPortal = /^super\./i.test(req.headers.get("host") || "");
    const canSignIn =
      Boolean(admin) && (!isSuperPortal || admin?.isSuperAdmin === true);

    const cooldown = await consumeOtpSendCooldown(req, email);
    if (!cooldown.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: "A verification code was requested recently. Please wait before trying again.",
        },
        { status: 429, headers: { "Retry-After": String(cooldown.retryAfter) } },
      );
    }

    const { challengeId, otp } = await createOtpChallenge(email, "admin");
    if (canSignIn && admin) {
      const template = buildOtpEmailTemplate(
        admin.userId || "Administrator",
        otp,
        "admin",
      );
      try {
        await sendMail({
          from: mailFrom(),
          to: email,
          subject: template.subject,
          text: template.text,
          html: template.html,
        });
      } catch (error) {
        console.error(
          "[admin/request-otp] OTP email could not be sent:",
          error instanceof Error ? error.message : error,
        );
        await invalidateOtpChallenge(challengeId);
        return NextResponse.json(
          {
            success: false,
            error: "We couldn't send your sign-in code right now. Please try again.",
          },
          { status: 503 },
        );
      }
    }

    const response = NextResponse.json({
      success: true,
      message:
        "If an eligible admin account is registered with this email, a sign-in code has been sent.",
    });
    response.cookies.set(
      "admin_otp_session",
      await signAdminOtpSession({
        challengeId,
        exp: Date.now() + 5 * 60 * 1000,
      }),
      getAuthOtpCookieOptions(req),
    );
    return response;
  } catch (e: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: e instanceof Error ? e.message : "Server error",
      },
      { status: 500 },
    );
  }
}
