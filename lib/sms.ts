import twilio from "twilio";

interface SmsConfig {
  accountSid: string;
  authToken: string;
  from: string;
}

const readSmsConfig = (): SmsConfig | null => {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_PHONE_NUMBER?.trim();
  if (!accountSid || !authToken || !from) return null;
  return { accountSid, authToken, from };
};

export const isSmsConfigured = (): boolean => readSmsConfig() !== null;

export class SmsNotConfiguredError extends Error {
  constructor() {
    super(
      "SMS is not configured on the server. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_PHONE_NUMBER.",
    );
    this.name = "SmsNotConfiguredError";
  }
}

export interface SentSms {
  sid: string;
  status: string;
  from: string;
  to: string;
}

export const sendSmsMessage = async ({
  to,
  body,
}: {
  to: string;
  body: string;
}): Promise<SentSms> => {
  const config = readSmsConfig();
  if (!config) throw new SmsNotConfiguredError();

  const client = twilio(config.accountSid, config.authToken);
  const message = await client.messages.create({
    to,
    from: config.from,
    body,
  });

  return {
    sid: message.sid,
    status: message.status,
    from: config.from,
    to,
  };
};
