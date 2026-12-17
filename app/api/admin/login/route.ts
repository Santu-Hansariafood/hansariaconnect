import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      success: false,
      error: "Password sign-in is disabled. Request a sign-in code by email.",
    },
    { status: 410 },
  );
}
