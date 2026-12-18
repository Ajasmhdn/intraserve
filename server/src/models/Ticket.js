const mongoose = require("mongoose");

const CATEGORIES = [
  "IT Support",
  "Human Resources",
  "Administration",
  "Infrastructure and Maintenance",
  "Finance",
  "General Requests",
];

const STATUSES = ["Open", "Assigned", "In Progress", "Resolved", "Closed"];

const historyActorSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    at: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const statusHistorySchema = new mongoose.Schema(
  {
    from: { type: String, enum: [null, ...STATUSES], default: null },
    to: { type: String, enum: STATUSES, required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    at: { type: Date, required: true, default: Date.now },
    reason: { type: String, trim: true, maxlength: 1000, default: null },
  },
  { _id: false },
);

const assignmentHistorySchema = new mongoose.Schema(
  {
    from: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    to: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    at: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const ticketSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 160 },
    description: { type: String, required: true, trim: true, minlength: 3, maxlength: 5000 },
    category: { type: String, required: true, enum: CATEGORIES },
    status: { type: String, required: true, enum: STATUSES, default: "Open" },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    assignee: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    statusHistory: { type: [statusHistorySchema], default: [] },
    assignmentHistory: { type: [assignmentHistorySchema], default: [] },
  },
  { timestamps: true },
);

ticketSchema.index({ owner: 1, updatedAt: -1 });
ticketSchema.index({ assignee: 1, status: 1, updatedAt: -1 });
ticketSchema.index({ status: 1, updatedAt: -1 });
ticketSchema.index({ category: 1, status: 1, updatedAt: -1 });
ticketSchema.index({ title: "text", description: "text" });

module.exports =
  mongoose.models.Ticket ||
  mongoose.model("Ticket", ticketSchema);
module.exports.CATEGORIES = CATEGORIES;
module.exports.STATUSES = STATUSES;
