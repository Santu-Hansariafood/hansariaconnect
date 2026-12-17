import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      success: false,
      error: "Admin sign-in now requires a code sent to the registered email.",
    },
    { status: 410 },
  );
}
