import { NextRequest } from "next/server";
import { readJsonRequestBody } from "@/lib/apiRequestBody";
import { POST as sendBulkMessages } from "./bulk/route";
import { POST as sendSingleMessage } from "./send/route";

export async function POST(request: NextRequest) {
  const parsedBody = await readJsonRequestBody(request.clone());
  if (!parsedBody.success) {
    return sendSingleMessage(request);
  }

  const body = parsedBody.body;
  const hasRecipients =
    typeof body === "object" &&
    body !== null &&
    !Array.isArray(body) &&
    Object.hasOwn(body, "recipients");

  return hasRecipients
    ? sendBulkMessages(request)
    : sendSingleMessage(request);
}
