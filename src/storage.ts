import fs from "fs";
import path from "path";
import { v4 as uuidv4 } from "uuid";

export const VIDEOS_DIR = path.join(process.cwd(), "videos");
export const RAW_DIR = path.join(VIDEOS_DIR, "raw");
export const PROCESSED_DIR = path.join(VIDEOS_DIR, "processed");

export type VideoStatus =
  | "uploading"
  | "queued"
  | "processing"
  | "done"
  | "error";

export interface VideoMeta {
  id: string;
  title: string;
  originalName: string;
  status: VideoStatus;
  progress: number; // 0-100
  stage: string; // current processing stage description
  duration: number; // seconds
  qualities: string[]; // ["360p", "720p", "1080p"]
  createdAt: string;
  error?: string;
}

// Ensure all directories exist
export function initDirs() {
  [VIDEOS_DIR, RAW_DIR, PROCESSED_DIR].forEach((d) => {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
  });
}

export function createVideo(originalName: string): VideoMeta {
  const id = uuidv4();
  const meta: VideoMeta = {
    id,
    title: originalName.replace(/\.[^/.]+$/, ""), // strip extension
    originalName,
    status: "queued",
    progress: 0,
    stage: "Queued for processing",
    duration: 0,
    qualities: [],
    createdAt: new Date().toISOString(),
  };

  const dir = path.join(PROCESSED_DIR, id);
  fs.mkdirSync(dir, { recursive: true });
  saveMeta(meta);
  return meta;
}

export function saveMeta(meta: VideoMeta) {
  const metaPath = path.join(PROCESSED_DIR, meta.id, "meta.json");
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
}

export function getMeta(id: string): VideoMeta | null {
  const metaPath = path.join(PROCESSED_DIR, id, "meta.json");
  if (!fs.existsSync(metaPath)) return null;
  return JSON.parse(fs.readFileSync(metaPath, "utf-8"));
}

export function getAllVideos(): VideoMeta[] {
  if (!fs.existsSync(PROCESSED_DIR)) return [];
  return fs
    .readdirSync(PROCESSED_DIR)
    .map((id) => getMeta(id))
    .filter(Boolean) as VideoMeta[];
}

export function getVideoDir(id: string) {
  return path.join(PROCESSED_DIR, id);
}

export function getRawPath(id: string, ext: string) {
  return path.join(RAW_DIR, `${id}${ext}`);
}