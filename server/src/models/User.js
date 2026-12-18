const mongoose = require("mongoose");

const accountHistorySchema = new mongoose.Schema(
  {
    action: { type: String, enum: ["created", "deactivated", "reactivated"], required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    at: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      required: true,
      enum: ["employee", "support", "admin"],
    },
    isActive: { type: Boolean, required: true, default: true },
    deactivatedAt: { type: Date, default: null },
    sessionVersion: { type: Number, required: true, default: 0 },
    assignmentRevision: { type: Number, required: true, default: 0 },
    accountHistory: { type: [accountHistorySchema], default: [] },
  },
  { timestamps: true },
);

userSchema.index({ role: 1, isActive: 1 });

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
