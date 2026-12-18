const mongoose = require("mongoose");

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
  },
  { timestamps: true },
);

userSchema.index({ role: 1, isActive: 1 });

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
