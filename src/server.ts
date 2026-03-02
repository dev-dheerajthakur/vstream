import express from "express";
import path from "path";
import { initDirs, getAllVideos, getMeta } from "./storage";
import uploadRouter from "./upload";
import streamRouter from "./stream";

const app = express();
app.use(express.json());

// Init storage directories
initDirs();

// ── Frontend ──
app.get("/", (req, res) => {
  res.sendFile(path.join(process.cwd(), "index.html"));
});

// ── Upload ──
app.use("/api/upload", uploadRouter);

// ── Video metadata ──
app.get("/api/videos", (req, res) => {
  const videos = getAllVideos().sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  res.json(videos);
});

app.get("/api/videos/:id", (req, res) => {
  const meta = getMeta(req.params.id);
  if (!meta) return res.status(404).json({ error: "Not found" });
  res.json(meta);
});

// ── HLS segments ──
app.use("/hls", streamRouter);

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`
  ┌─────────────────────────────────────┐
  │  Video Streaming Server             │
  │  http://localhost:${PORT}               │
  │                                     │
  │  Upload videos via the web UI       │
  │  DASH segments served at /dash/     │
  └─────────────────────────────────────┘
  `);
});