import mongoose, { Schema, Document } from "mongoose";
import { randomBytesHex, pbkdf2Hex, digestHex } from "@/lib/crypto";

export interface IApiKey extends Document {
  adminId: string;
  keySlot?: number;
  senderUserId?: string;
  isPrimary: boolean;
  key: string;
  keyLookup?: string;
  name: string;
  permissions: {
    sendMessage: boolean;
    readMessages: boolean;
    manageContacts: boolean;
    manageTemplates: boolean;
  };
  lastUsed?: Date;
  expiresAt?: Date;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  generateHash(): Promise<string>;
}

const ApiKeySchema = new Schema<IApiKey>(
  {
    adminId: { type: String, required: true },
    keySlot: { type: Number },
    senderUserId: { type: String },
    isPrimary: { type: Boolean, default: false },
    key: { type: String, required: true, unique: true },
    keyLookup: { type: String },
    name: { type: String, required: true },
    permissions: {
      sendMessage: { type: Boolean, default: true },
      readMessages: { type: Boolean, default: false },
      manageContacts: { type: Boolean, default: false },
      manageTemplates: { type: Boolean, default: false },
    },
    lastUsed: { type: Date },
    expiresAt: { type: Date },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

ApiKeySchema.index(
  { adminId: 1, keySlot: 1 },
  {
    unique: true,
    partialFilterExpression: { keySlot: { $type: "number" } },
  },
);
ApiKeySchema.index(
  { adminId: 1, isPrimary: 1 },
  {
    unique: true,
    partialFilterExpression: { isPrimary: true },
  },
);
ApiKeySchema.index(
  { keyLookup: 1 },
  {
    unique: true,
    partialFilterExpression: { keyLookup: { $type: "string" } },
  },
);

ApiKeySchema.methods.generateHash = async function (): Promise<string> {
  const rawKey = await randomBytesHex(32);
  const salt = await randomBytesHex(16);
  const hash = await pbkdf2Hex(rawKey, salt, 100000, 64, "SHA-512");

  this.key = `${salt}.${hash}`;
  this.keyLookup = digestHex("SHA-256", rawKey);
  return rawKey;
};

export default mongoose.models.ApiKey ||
  mongoose.model<IApiKey>("ApiKey", ApiKeySchema);
