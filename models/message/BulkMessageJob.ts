import mongoose, { Schema, type Document } from "mongoose";

export type BulkMessageRecipientStatus =
  | "pending"
  | "processing"
  | "sent"
  | "failed"
  | "skipped";

export interface IBulkMessageJob extends Document {
  apiKeyId: string;
  senderId: string;
  deliveryChannel: "in-app" | "sms";
  payload?: string;
  templateName?: string;
  status: "queued" | "processing" | "completed" | "partial" | "failed";
  leaseUntil?: Date;
  completedAt?: Date;
  recipients: Array<{
    recipient: string;
    toUserId: string;
    status: BulkMessageRecipientStatus;
    attempts: number;
    nextAttemptAt?: Date;
    error?: string;
    messageId?: string;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const RecipientSchema = new Schema(
  {
    recipient: { type: String, required: true },
    toUserId: { type: String, required: true },
    status: {
      type: String,
      enum: ["pending", "processing", "sent", "failed", "skipped"],
      default: "pending",
    },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date },
    error: { type: String },
    messageId: { type: String },
  },
  { _id: false },
);

const BulkMessageJobSchema = new Schema<IBulkMessageJob>(
  {
    apiKeyId: { type: String, required: true, index: true },
    senderId: { type: String, default: "" },
    deliveryChannel: {
      type: String,
      enum: ["in-app", "sms"],
      default: "in-app",
    },
    payload: { type: String, required: true },
    templateName: { type: String },
    status: {
      type: String,
      enum: ["queued", "processing", "completed", "partial", "failed"],
      default: "queued",
      index: true,
    },
    leaseUntil: { type: Date, index: true },
    completedAt: { type: Date },
    recipients: { type: [RecipientSchema], required: true },
  },
  { timestamps: true },
);

BulkMessageJobSchema.index({ status: 1, createdAt: 1 });

/*
 * Retention: bulk job records (status + per-recipient results) are removed
 * automatically after a fixed window so the collection cannot grow without
 * bound. The window is configurable through BULK_JOB_RETENTION_DAYS and
 * defaults to 14 days. MongoDB's TTL monitor deletes each document roughly
 * `expireAfterSeconds` after its createdAt. Chat messages are never touched.
 */
const parsedRetentionDays = Number(process.env.BULK_JOB_RETENTION_DAYS);
const retentionDays =
  Number.isFinite(parsedRetentionDays) && parsedRetentionDays > 0
    ? parsedRetentionDays
    : 14;
BulkMessageJobSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: retentionDays * 24 * 60 * 60 },
);

export default mongoose.models.BulkMessageJob ||
  mongoose.model<IBulkMessageJob>("BulkMessageJob", BulkMessageJobSchema);
