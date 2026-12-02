const mongoose = require("mongoose");

const workspaceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    publicAccess: {
      type: String,
      enum: ["edit", "view"],
      default: "edit",
    },
    title: {
      type: String,
      default: "Untitled Project",
      trim: true,
      maxlength: 80,
    },
    html: {
      type: String,
      default: "",
    },
    css: {
      type: String,
      default: "",
    },
    javascript: {
      type: String,
      default: "",
    },
    yjsState: {
      type: Buffer,
      default: null,
    },
    layout: {
      type: String,
      enum: ["stack-left", "row-top", "grid-2x2", "full-preview"],
      default: "stack-left",
    },
    isPublic: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Workspace", workspaceSchema);