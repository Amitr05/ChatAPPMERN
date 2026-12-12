import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
  {
    room: { type: String, required: true, default: "general", index: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    username: { type: String, required: true },
    text: { type: String, required: true, maxlength: 2000 },
    edited: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// Fast history queries: newest messages of a room first
messageSchema.index({ room: 1, createdAt: -1 });

messageSchema.methods.toPublic = function () {
  return {
    id: this._id.toString(),
    room: this.room,
    username: this.username,
    text: this.text,
    edited: Boolean(this.edited),
    createdAt: this.createdAt.toISOString(),
  };
};

export default mongoose.model("Message", messageSchema);
