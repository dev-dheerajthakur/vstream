import { Router, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { getVideoDir, getMeta } from "./storage";

const router = Router();

router.get("/:videoId/*", (req: Request, res: Response) => {
  const { videoId } = req.params;
  const meta = getMeta(videoId);

  if (!meta) return res.status(404).json({ error: "Video not found" });

  const relativePath = (req.params as any)[0];
  const filePath = path.join(getVideoDir(videoId), relativePath);

  // Security: prevent path traversal
  const videoDir = getVideoDir(videoId);
  if (!filePath.startsWith(videoDir)) {
    return res.status(403).send("Forbidden");
  }

  if (!fs.existsSync(filePath)) {
    console.error("Segment not found:", filePath);
    return res.status(404).send("Segment not found");
  }

  const ext = path.extname(filePath);
  const stat = fs.statSync(filePath);

  // CORS — needed for mobile on local network
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Range");
  res.setHeader("Access-Control-Expose-Headers", "Content-Range, Content-Length");

  if (ext === ".m3u8") {
    res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
    res.setHeader("Cache-Control", "no-cache, no-store");
    return fs.createReadStream(filePath).pipe(res);
  }

  if (ext === ".ts") {
    res.setHeader("Content-Type", "video/mp2t");
    res.setHeader("Cache-Control", "public, max-age=31536000"); // segments never change

    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${stat.size}`,
        "Accept-Ranges": "bytes",
        "Content-Length": end - start + 1,
      });
      return fs.createReadStream(filePath, { start, end, highWaterMark: 64 * 1024 }).pipe(res);
    }

    res.setHeader("Content-Length", stat.size);
    return fs.createReadStream(filePath, { highWaterMark: 64 * 1024 }).pipe(res);
  }

  res.status(415).send("Unsupported file type");
});

export default router;