require("dotenv").config();
const http = require("http");
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const authRoutes = require("./routes/auth");
const workspaceRoutes = require("./routes/workspace");
const { attachCollabServer } = require("./realtime/collabServer");

const app = express();

app.use(express.json());
app.use(cors());

app.use("/api/auth", authRoutes);
app.use("/api/workspace", workspaceRoutes);

const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/syncora";

mongoose
  .connect(MONGO_URI)
  .then(async () => {
    console.log("MongoDB Connected Successfully");
    const server = http.createServer(app);
    await attachCollabServer(server);
    server.listen(PORT, () => {
      console.log(`Syncora backend running on port ${PORT} (REST + Yjs WebSocket)`);
    });
  })
  .catch((err) => {
    console.error("Server Startup Error:", err.message);
    process.exit(1);
  });