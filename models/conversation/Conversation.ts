import { Schema, models, model } from "mongoose";

const ConversationSchema = new Schema(
  {
    userA: { type: Schema.Types.ObjectId, ref: "User", required: true },
    userB: { type: Schema.Types.ObjectId, ref: "User", required: true },
    archivedBy: [{ type: Schema.Types.ObjectId, ref: "User" }],
    lastMessageAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

ConversationSchema.index({ userA: 1, userB: 1 }, { unique: true });
ConversationSchema.index({ userA: 1, lastMessageAt: -1 });
ConversationSchema.index({ userB: 1, lastMessageAt: -1 });

const Conversation =
  models.Conversation || model("Conversation", ConversationSchema);
export default Conversation;
