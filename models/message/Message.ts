import mongoose, { Schema, Document } from "mongoose";
import type { TemplateActionButton } from "@/lib/templateActionButtons";

export interface IMessage extends Document {
  from: mongoose.Types.ObjectId | string;
  to: mongoose.Types.ObjectId | string;
  apiKeyId?: string;
  apiTemplateName?: string;
  bulkJobId?: mongoose.Types.ObjectId;
  bulkRecipientIndex?: number;
  clientMessageId?: string;
  hiddenFor?: mongoose.Types.ObjectId[];
  deletedForEveryone?: boolean;
  viewOnce?: boolean;
  viewedBy?: mongoose.Types.ObjectId[];
  type: "text" | "image" | "video" | "voice" | "pdf" | "excel" | "link";
  text?: string;
  mediaUrl?: string;
  fileName?: string;
  fileSize?: string;
  linkTitle?: string;
  linkDescription?: string;
  buttons?: TemplateActionButton[];
  duration?: number;
  reactions?: Map<string, number>;
  status?: "sent" | "delivered" | "seen";
  createdAt: Date;
  updatedAt: Date;
}

const MessageSchema = new Schema<IMessage>(
  {
    from: { type: Schema.Types.ObjectId, ref: "User", required: true },
    to: { type: Schema.Types.ObjectId, ref: "User", required: true },
    apiKeyId: { type: String, index: true },
    apiTemplateName: { type: String },
    bulkJobId: { type: Schema.Types.ObjectId },
    bulkRecipientIndex: { type: Number },
    clientMessageId: { type: String, maxlength: 100 },
    hiddenFor: [{ type: Schema.Types.ObjectId, ref: "User" }],
    deletedForEveryone: { type: Boolean, default: false },
    viewOnce: { type: Boolean, default: false },
    viewedBy: [{ type: Schema.Types.ObjectId, ref: "User" }],
    type: { type: String, required: true },
    text: { type: String },
    mediaUrl: { type: String },
    fileName: { type: String },
    fileSize: { type: String },
    linkTitle: { type: String },
    linkDescription: { type: String },
    buttons: {
      type: [
        new Schema(
          {
            type: {
              type: String,
              enum: ["call", "reply", "confirm"],
              required: true,
            },
            label: { type: String, required: true, trim: true, maxlength: 30 },
            phoneNumber: { type: String, trim: true },
            replyText: { type: String, maxlength: 500 },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    duration: { type: Number },
    reactions: { type: Map, of: Number, default: {} },
    status: { type: String, default: "sent" },
  },
  { timestamps: true },
);

// Add indexes for faster querying
MessageSchema.index({ from: 1, to: 1, createdAt: -1 });
MessageSchema.index({ to: 1, createdAt: -1 });
MessageSchema.index({ apiKeyId: 1, createdAt: -1 });
MessageSchema.index(
  { from: 1, to: 1, clientMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageId: { $type: "string" } },
  },
);
MessageSchema.index(
  { bulkJobId: 1, bulkRecipientIndex: 1 },
  {
    unique: true,
    partialFilterExpression: {
      bulkJobId: { $type: "objectId" },
      bulkRecipientIndex: { $type: "number" },
    },
  },
);

export default mongoose.models.Message ||
  mongoose.model<IMessage>("Message", MessageSchema);
