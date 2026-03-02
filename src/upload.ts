import { Router } from "express";
import multer from "multer";
import path from "path";
import { createVideo, getRawPath, RAW_DIR } from "./storage";
import { enqueue } from "./pipeline";

const router = Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, RAW_DIR),
  filename: (req, file, cb) => {
    // Temp name — will be renamed after we have the videoId
    cb(null, `tmp_${Date.now()}${path.extname(file.originalname)}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 * 1024 }, // 10GB max
  fileFilter: (req, file, cb) => {
    const allowed = ["video/mp4", "video/x-matroska", "video/webm", "video/quicktime"];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error("Only video files allowed"));
  },
});

router.post("/", upload.single("video"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });

  const ext = path.extname(req.file.originalname);
  const meta = createVideo(req.file.originalname);

  // Rename temp file to use videoId
  const finalRawPath = getRawPath(meta.id, ext);
  const fs = require("fs");
  fs.renameSync(req.file.path, finalRawPath);

  // Kick off pipeline (non-blocking)
  enqueue(meta, finalRawPath);

  res.json({
    id: meta.id,
    title: meta.title,
    statusUrl: `/api/videos/${meta.id}`,
  });
});

export default router;