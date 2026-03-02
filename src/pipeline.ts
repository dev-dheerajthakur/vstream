import { spawn, exec } from "child_process";
import fs from "fs";
import path from "path";
import { VideoMeta, saveMeta, getVideoDir } from "./storage";

const queue: Array<{ meta: VideoMeta; rawPath: string }> = [];
let processing = false;

export function enqueue(meta: VideoMeta, rawPath: string) {
  queue.push({ meta, rawPath });
  processNext();
}

function processNext() {
  if (processing || queue.length === 0) return;
  processing = true;
  const job = queue.shift()!;
  runPipeline(job.meta, job.rawPath).finally(() => {
    processing = false;
    if (fs.existsSync(job.rawPath)) {
      try { fs.unlinkSync(job.rawPath); } catch {}
    }
    processNext();
  });
}

// ── Helpers ──

function ffprobe(filePath: string): Promise<any> {
  return new Promise((resolve, reject) => {
    exec(
      `ffprobe -v quiet -print_format json -show_streams -show_format "${filePath}"`,
      (err, stdout) => {
        if (err) return reject(err);
        try { resolve(JSON.parse(stdout)); }
        catch (e) { reject(e); }
      }
    );
  });
}

function runFFmpeg(
  args: string[],
  onProgress?: (pct: number) => void,
  totalDuration?: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    console.log("ffmpeg", args.join(" "));
    const ff = spawn("ffmpeg", args);
    let duration = totalDuration || 0;

    ff.stderr.on("data", (data: Buffer) => {
      const line = data.toString();

      if (duration === 0) {
        const m = line.match(/Duration:\s+(\d+):(\d+):([\d.]+)/);
        if (m) {
          duration =
            parseInt(m[1]) * 3600 +
            parseInt(m[2]) * 60 +
            parseFloat(m[3]);
        }
      }

      if (onProgress && duration > 0) {
        const m = line.match(/time=(\d+):(\d+):([\d.]+)/);
        if (m) {
          const cur =
            parseInt(m[1]) * 3600 +
            parseInt(m[2]) * 60 +
            parseFloat(m[3]);
          onProgress(Math.min((cur / duration) * 100, 99));
        }
      }
    });

    ff.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}`));
    });

    ff.on("error", (err) => reject(new Error(`ffmpeg not found: ${err.message}`)));
  });
}

function update(meta: VideoMeta, patch: Partial<VideoMeta>) {
  Object.assign(meta, patch);
  saveMeta(meta);
}

// ── Pipeline ──

async function runPipeline(meta: VideoMeta, rawPath: string) {
  const outDir = getVideoDir(meta.id);

  try {
    // Step 1 — probe
    update(meta, { status: "processing", stage: "Analysing...", progress: 2 });
    const probe = await ffprobe(rawPath);
    const videoStream = probe.streams.find((s: any) => s.codec_type === "video");
    const duration = parseFloat(probe.format.duration || "0");
    const sourceHeight: number = videoStream?.height || 1080;
    const sourceWidth: number = videoStream?.width || 1920;

    update(meta, { duration, stage: "Analysis done" });
    console.log(`Source: ${sourceWidth}x${sourceHeight}, duration: ${duration}s`);

    // Step 2 — faststart raw file (lossless, fast)
    update(meta, { stage: "Applying faststart...", progress: 5 });
    const faststartPath = rawPath + ".fs.mp4";
    await runFFmpeg([
      "-i", rawPath,
      "-movflags", "faststart",
      "-c", "copy",
      "-y", faststartPath,
    ], undefined, duration);

    // Step 3 — decide qualities (don't upscale)
    const allQualities = [
      { name: "360p",  height: 360,  vbitrate: "800k",  abitrate: "96k"  },
      { name: "720p",  height: 720,  vbitrate: "2800k", abitrate: "128k" },
      { name: "1080p", height: 1080, vbitrate: "5000k", abitrate: "192k" },
    ].filter(q => q.height <= sourceHeight);

    const doneQualities: string[] = [];

    // Step 4 — encode + segment each quality in ONE ffmpeg command
    for (let i = 0; i < allQualities.length; i++) {
      const q = allQualities[i];
      const qDir = path.join(outDir, q.name);
      fs.mkdirSync(qDir, { recursive: true });

      const progressBase = 10 + i * (75 / allQualities.length);
      update(meta, {
        stage: `Encoding ${q.name} (${i + 1}/${allQualities.length})...`,
        progress: progressBase,
      });

      // Single ffmpeg command: encode → HLS segments directly
      // HLS is simpler and more compatible than DASH for local use
      await runFFmpeg([
        "-i", faststartPath,
        "-c:v", "libx264",
        "-c:a", "aac",
        "-vf", `scale=-2:${q.height}`,   // scale keeping aspect ratio
        "-b:v", q.vbitrate,
        "-b:a", q.abitrate,
        "-preset", "fast",
        "-profile:v", "baseline",         // max compatibility (mobile)
        "-level", "3.1",
        "-start_number", "0",
        "-hls_time", "6",                 // 6 second segments
        "-hls_list_size", "0",            // keep all segments
        "-hls_segment_filename", path.join(qDir, "seg%04d.ts"),
        "-hls_flags", "independent_segments",
        "-f", "hls",
        path.join(qDir, "index.m3u8"),
        "-y",
      ], (pct) => {
        update(meta, { progress: progressBase + pct * (70 / allQualities.length / 100) });
      }, duration);

      doneQualities.push(q.name);
      update(meta, { qualities: [...doneQualities] });
      console.log(`✓ ${q.name} done — segments in ${qDir}`);
    }

    // Step 5 — generate master HLS playlist
    update(meta, { stage: "Writing master playlist...", progress: 92 });
    generateMasterPlaylist(meta, outDir, allQualities.filter(q => doneQualities.includes(q.name)));

    // Cleanup
    if (fs.existsSync(faststartPath)) fs.unlinkSync(faststartPath);

    update(meta, {
      status: "done",
      stage: "Ready",
      progress: 100,
      qualities: doneQualities,
    });

    console.log(`✓ Pipeline complete: ${meta.title} [${doneQualities.join(", ")}]`);

  } catch (err: any) {
    console.error(`✗ Pipeline failed: ${err.message}`);
    update(meta, { status: "error", stage: "Failed", error: err.message });
  }
}

function generateMasterPlaylist(
  meta: VideoMeta,
  outDir: string,
  qualities: Array<{ name: string; height: number; vbitrate: string }>
) {
  const lines = ["#EXTM3U", "#EXT-X-VERSION:3", ""];

  // Highest quality first (player picks first by default)
  const sorted = [...qualities].reverse();

  sorted.forEach(q => {
    const bandwidth = parseInt(q.vbitrate) * 1000;
    const resolution = q.height === 360 ? "640x360"
                     : q.height === 720 ? "1280x720"
                     : "1920x1080";
    lines.push(`#EXT-X-STREAM-INF:BANDWIDTH=${bandwidth},RESOLUTION=${resolution},NAME="${q.name}"`);
    lines.push(`${q.name}/index.m3u8`);
    lines.push("");
  });

  fs.writeFileSync(path.join(outDir, "master.m3u8"), lines.join("\n"));
  console.log(`✓ Master playlist written`);
}