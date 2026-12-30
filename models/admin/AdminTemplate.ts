import mongoose, { Document, Schema } from "mongoose";
import type { TemplateActionButton } from "@/lib/templateActionButtons";
import type { TemplateContentBlock } from "@/lib/templateContentBlocks";

export interface IAdminTemplate extends Document {
  adminId: string;
  name: string;
  body: string;
  subject?: string;
  header: string;
  footer: string;
  defaultLanguage: string;
  folder: string;
  translations: Record<string, string>;
  buttons: TemplateActionButton[];
  contentBlocks: TemplateContentBlock[];
  isApproved: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const AdminTemplateSchema = new Schema<IAdminTemplate>(
  {
    adminId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true },
    subject: { type: String, default: "", trim: true, maxlength: 2000 },
    header: { type: String, default: "", trim: true, maxlength: 2000 },
    footer: { type: String, default: "", trim: true, maxlength: 2000 },
    defaultLanguage: {
      type: String,
      default: "en",
      match: /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i,
    },
    folder: { type: String, default: "General", trim: true, maxlength: 80 },
    translations: {
      type: Map,
      of: { type: String, maxlength: 2000 },
      default: {},
    },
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
    contentBlocks: {
      type: [
        new Schema(
          {
            id: { type: String, required: true },
            type: {
              type: String,
              enum: ["heading", "paragraph", "input", "button"],
              required: true,
            },
            text: { type: String },
            label: { type: String },
            variable: { type: String },
            placeholder: { type: String },
            button: { type: Schema.Types.Mixed },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    // Templates must be explicitly approved by the owning admin before the
    // messaging API will send them. New templates start unapproved.
    isApproved: { type: Boolean, default: false },
  },
  { timestamps: true },
);

AdminTemplateSchema.index({ adminId: 1, updatedAt: -1 });

export default mongoose.models.AdminTemplate ||
  mongoose.model<IAdminTemplate>("AdminTemplate", AdminTemplateSchema);
