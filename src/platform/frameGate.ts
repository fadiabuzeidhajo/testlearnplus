/**
 * Smart FrameGate matching Plan §10:
 * - Compares 64x36 grayscale thumbnails to detect meaningful screen changes
 * - Waits 700ms settle window before firing a change frame
 * - Enforces minIntervalSeconds cap
 * - Supports one-shot full-res Snip & Ask region capture
 */
export class FrameGate {
  private lastGray: Float32Array | null = null;
  private lastSentAt = 0;
  private pendingSince = 0;
  private lastCandidateGray: Float32Array | null = null;
  private readonly thumbW = 64;
  private readonly thumbH = 36;
  private readonly thumbCanvas: HTMLCanvasElement;
  private readonly thumbCtx: CanvasRenderingContext2D | null;
  private readonly exportCanvas: HTMLCanvasElement;
  private readonly exportCtx: CanvasRenderingContext2D | null;

  constructor() {
    this.thumbCanvas = document.createElement('canvas');
    this.thumbCanvas.width = this.thumbW;
    this.thumbCanvas.height = this.thumbH;
    this.thumbCtx = this.thumbCanvas.getContext('2d', { willReadFrequently: true });

    this.exportCanvas = document.createElement('canvas');
    this.exportCtx = this.exportCanvas.getContext('2d');
  }

  reset(): void {
    this.lastGray = null;
    this.lastCandidateGray = null;
    this.lastSentAt = 0;
    this.pendingSince = 0;
  }

  private sampleGrayscale(video: HTMLVideoElement): Float32Array | null {
    if (!this.thumbCtx || video.videoWidth === 0 || video.videoHeight === 0) return null;
    this.thumbCtx.drawImage(video, 0, 0, this.thumbW, this.thumbH);
    const data = this.thumbCtx.getImageData(0, 0, this.thumbW, this.thumbH).data;
    const gray = new Float32Array(this.thumbW * this.thumbH);
    for (let i = 0; i < gray.length; i++) {
      const idx = i * 4;
      gray[i] = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
    }
    return gray;
  }

  private diff(a: Float32Array, b: Float32Array): number {
    if (a.length !== b.length) return 1;
    let total = 0;
    for (let i = 0; i < a.length; i++) {
      total += Math.abs(a[i] - b[i]);
    }
    return total / a.length;
  }

  exportFrame(video: HTMLVideoElement, maxWidth: number, quality = 0.78): string | null {
    if (!this.exportCtx || video.videoWidth === 0 || video.videoHeight === 0) return null;
    const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
    const w = Math.max(1, Math.round(video.videoWidth * scale));
    const h = Math.max(1, Math.round(video.videoHeight * scale));
    this.exportCanvas.width = w;
    this.exportCanvas.height = h;
    this.exportCtx.drawImage(video, 0, 0, w, h);
    return this.exportCanvas.toDataURL('image/jpeg', quality);
  }

  cropRegion(
    video: HTMLVideoElement,
    rect: { x: number; y: number; w: number; h: number }
  ): string | null {
    if (!this.exportCtx || video.videoWidth === 0 || video.videoHeight === 0) return null;
    const sx = Math.max(0, Math.round(rect.x * video.videoWidth));
    const sy = Math.max(0, Math.round(rect.y * video.videoHeight));
    const sw = Math.max(16, Math.round(rect.w * video.videoWidth));
    const sh = Math.max(16, Math.round(rect.h * video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(sw, video.videoWidth - sx);
    canvas.height = Math.min(sh, video.videoHeight - sy);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, sx, sy, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.9);
  }

  evaluate(
    video: HTMLVideoElement,
    config: { mode: 'smart' | 'interval'; minIntervalSeconds: number; changeThreshold: number; maxWidth: number },
    forceOnSpeech = false
  ): string | null {
    const now = Date.now();
    const minMs = Math.max(1000, config.minIntervalSeconds * 1000);
    if (!forceOnSpeech && now - this.lastSentAt < minMs) {
      return null;
    }

    const gray = this.sampleGrayscale(video);
    if (!gray) return null;

    if (config.mode === 'interval' || !this.lastGray) {
      this.lastGray = gray;
      this.lastSentAt = now;
      this.pendingSince = 0;
      return this.exportFrame(video, config.maxWidth);
    }

    const deltaFromSent = this.diff(gray, this.lastGray);

    if (forceOnSpeech && deltaFromSent > config.changeThreshold * 0.45) {
      this.lastGray = gray;
      this.lastSentAt = now;
      this.pendingSince = 0;
      return this.exportFrame(video, config.maxWidth);
    }

    if (deltaFromSent >= config.changeThreshold) {
      const candidateStable = this.lastCandidateGray ? this.diff(gray, this.lastCandidateGray) < 0.03 : false;
      if (!candidateStable) {
        this.lastCandidateGray = gray;
        this.pendingSince = now;
        return null;
      }
      if (now - this.pendingSince >= 700) {
        this.lastGray = gray;
        this.lastCandidateGray = null;
        this.pendingSince = 0;
        this.lastSentAt = now;
        return this.exportFrame(video, config.maxWidth);
      }
    } else {
      this.lastCandidateGray = null;
      this.pendingSince = 0;
    }

    return null;
  }
}

/**
 * Check shared track label / browser title against PrivacyGuard blocked lists.
 */
export function checkPrivacyBlock(
  label: string,
  blockedApps: string[],
  blockedTitles: string[]
): string | null {
  const hay = label.toLowerCase();
  for (const app of blockedApps) {
    const clean = app.trim().toLowerCase().replace(/\.exe$/i, '');
    if (clean && hay.includes(clean)) return app;
  }
  for (const term of blockedTitles) {
    const clean = term.trim().toLowerCase();
    if (clean && hay.includes(clean)) return term;
  }
  return null;
}
