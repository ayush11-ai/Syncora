const express = require("express");
const mongoose = require("mongoose");
const Workspace = require("../models/Workspace");
const auth = require("../middleware/auth");

const router = express.Router();

// List all projects belonging to the logged-in user
router.get("/", auth, async (req, res) => {
  try {
    const workspaces = await Workspace.find({ userId: req.userId })
      .select("title layout isPublic createdAt updatedAt")
      .sort({ updatedAt: -1 });
    res.json({ workspaces });
  } catch {
    res.status(500).json({ message: "Failed to load projects" });
  }
});

// Create a new project
router.post("/", auth, async (req, res) => {
  try {
    const { title, html, css, javascript, layout, isPublic } = req.body;
    const workspace = await Workspace.create({
      userId: req.userId,
      title: title?.trim() || "Untitled Project",
      html: html ?? "",
      css: css ?? "",
      javascript: javascript ?? "",
      layout: layout || "stack-left",
      isPublic: Boolean(isPublic),
    });
    res.status(201).json({ workspace });
  } catch {
    res.status(500).json({ message: "Failed to create project" });
  }
});

// Load a single project (owner OR public)
router.get("/:id", auth, async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ message: "Invalid project ID" });
  }

  try {
    const workspace = await Workspace.findById(req.params.id);
    if (!workspace) {
      return res.status(404).json({ message: "Project not found" });
    }

    const isOwner = workspace.userId.toString() === req.userId;
    if (!isOwner && !workspace.isPublic) {
      return res.status(403).json({ message: "Access denied: Private project" });
    }

    res.json({ workspace, isOwner });
  } catch {
    res.status(500).json({ message: "Failed to load project" });
  }
});

// Update project code, title, layout, or visibility (owner only)
router.put("/:id", auth, async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ message: "Invalid project ID" });
  }

  try {
    const updates = {};
    const { title, html, css, javascript, layout, isPublic } = req.body;
    if (title !== undefined) updates.title = title.trim() || "Untitled Project";
    if (html !== undefined) updates.html = html;
    if (css !== undefined) updates.css = css;
    if (javascript !== undefined) updates.javascript = javascript;
    if (layout !== undefined) updates.layout = layout;
    if (typeof isPublic === "boolean") updates.isPublic = isPublic;

    const workspace = await Workspace.findOneAndUpdate(
      { _id: req.params.id, userId: req.userId },
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!workspace) {
      return res.status(404).json({ message: "Project not found or unauthorized" });
    }

    res.json({ workspace });
  } catch {
    res.status(500).json({ message: "Failed to save project" });
  }
});

// Delete a project (owner only)
router.delete("/:id", auth, async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ message: "Invalid project ID" });
  }

  try {
    const deleted = await Workspace.findOneAndDelete({
      _id: req.params.id,
      userId: req.userId,
    });

    if (!deleted) {
      return res.status(404).json({ message: "Project not found or unauthorized" });
    }

    res.json({ message: "Project deleted" });
  } catch {
    res.status(500).json({ message: "Failed to delete project" });
  }
});

module.exports = router;