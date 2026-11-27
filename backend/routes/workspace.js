const express = require("express");
const Workspace = require("../models/Workspace");
const auth = require("../middleware/auth");

const router = express.Router();

router.get("/", auth, async (req, res) => {
  try {
    const workspace = await Workspace.findOne({ userId: req.userId }).sort({ updatedAt: -1 });
    res.json({ workspace });
  } catch (err) {
    res.status(500).json({ message: "Failed to load workspace" });
  }
});

router.put("/", auth, async (req, res) => {
  try {
    const { title, html, css, javascript, layout } = req.body;
    const workspace = await Workspace.findOneAndUpdate(
      { userId: req.userId },
      { userId: req.userId, title, html, css, javascript, layout },
      { new: true, upsert: true, runValidators: true }
    );
    res.json({ workspace });
  } catch (err) {
    res.status(500).json({ message: "Failed to save workspace" });
  }
 }
);

module.exports = router;