import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
import { connectDB } from "@/lib/db/db";
import Admin from "@/models/admin/Admin";
import {
  verifyAdminOtpSession,
  signAdminSession,
  getAdminSessionCookieOptions,
} from "@/lib/sessionAuth";
import { consumeOtpChallenge } from "@/lib/auth/otpChallenge";
import {
  consumeAuthRateLimits,
  getAuthRateLimitScopes,
} from "@/lib/auth/authRateLimit";

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const body = await req.json();
    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const code = String(body?.code || "").trim();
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
    if (!/^\d{6}$/.test(code)) {
      return NextResponse.json(
        { success: false, error: "Invalid code" },
        { status: 400 },
      );
    }
    const scopes = getAuthRateLimitScopes(req, email);
    const rateLimit = await consumeAuthRateLimits("admin-verify-otp", [
      { scope: scopes.target, limit: 10, windowSeconds: 15 * 60 },
      { scope: scopes.ip, limit: 30, windowSeconds: 15 * 60 },
    ]);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many verification attempts. Try again later." },
        { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter) } },
      );
    }

    const sessionCookie = req.cookies.get("admin_otp_session")?.value;
    const payload = await verifyAdminOtpSession(sessionCookie);
    if (!payload) {
      const res = NextResponse.json(
        { success: false, error: "Invalid or expired admin session" },
        { status: 403 },
      );
      res.cookies.delete("admin_otp_session");
      return res;
    }
    await connectDB();
    const admin = await Admin.findOne({ email });
    const isSuperPortal = /^super\./i.test(req.headers.get("host") || "");
    if (!admin || (isSuperPortal && !admin.isSuperAdmin)) {
      return NextResponse.json(
        { success: false, error: "Incorrect or expired sign-in code." },
        { status: 401 },
      );
    }

    const validCode = await consumeOtpChallenge(
      payload.challengeId,
      email,
      ["admin"],
      code,
    );
    if (!validCode) {
      return NextResponse.json(
        { success: false, error: "Incorrect or expired sign-in code." },
        { status: 401 },
      );
    }

    const response = NextResponse.json({ success: true });
    response.cookies.delete("admin_otp_session");
    response.cookies.set(
      "admin_session",
      await signAdminSession({
        adminId: admin._id.toString(),
        userId: admin.userId,
        email: admin.email,
        isSuperAdmin: admin.isSuperAdmin,
        authMethod: "email-otp",
      }),
      getAdminSessionCookieOptions(req),
    );
    return response;
  } catch (error: unknown) {
    console.error("[admin/verify-otp] Verification failed:", error);
    return NextResponse.json(
      { success: false, error: "Server error" },
      { status: 500 },
    );
  }
}
