import { VirtualBgMode } from '../types';

export interface VirtualBgPreset {
  id: VirtualBgMode;
  label: string;
  description: string;
  previewGradient: string;
}

export const VIRTUAL_BG_PRESETS: VirtualBgPreset[] = [
  {
    id: 'none',
    label: 'Original Camera',
    description: 'No background effect',
    previewGradient: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)'
  },
  {
    id: 'blur',
    label: 'Soft Blur',
    description: 'Smooth background blur',
    previewGradient: 'radial-gradient(circle at 50% 45%, #334155 0%, #0f172a 75%)'
  },
  {
    id: 'deep-space',
    label: 'Deep Space Grid',
    description: 'Dark navy orbital backdrop',
    previewGradient: 'linear-gradient(135deg, #020617 0%, #1e1b4b 55%, #0f172a 100%)'
  },
  {
    id: 'executive-studio',
    label: 'Executive Studio',
    description: 'Architectural warm-slate studio',
    previewGradient: 'linear-gradient(135deg, #0f172a 0%, #1e293b 60%, #312e81 100%)'
  },
  {
    id: 'aurora-horizon',
    label: 'Aurora Horizon',
    description: 'Subtle emerald-indigo glow',
    previewGradient: 'linear-gradient(135deg, #020617 0%, #064e3b 50%, #312e81 100%)'
  },
  {
    id: 'frosted-minimal',
    label: 'Minimal Command',
    description: 'Clean slate geometric frame',
    previewGradient: 'linear-gradient(135deg, #090d16 0%, #1e293b 100%)'
  }
];

/**
 * Checks whether native browser track backgroundBlur constraint is supported.
 */
export function supportsNativeBackgroundBlur(track?: MediaStreamTrack | null): boolean {
  if (!track || typeof track.getCapabilities !== 'function') return false;
  try {
    const caps = track.getCapabilities() as Record<string, unknown>;
    return 'backgroundBlur' in caps;
  } catch {
    return false;
  }
}

/**
 * Real-time Canvas2D virtual background & soft-blur pipeline.
 * Works across all modern browsers without external CDN assets or WASM fetches.
 */
export class VirtualBackgroundProcessor {
  private sourceVideo: HTMLVideoElement;
  private outputCanvas: HTMLCanvasElement;
  private outputCtx: CanvasRenderingContext2D;
  private blurCanvas: HTMLCanvasElement;
  private blurCtx: CanvasRenderingContext2D;
  private bgCanvas: HTMLCanvasElement;
  private bgCtx: CanvasRenderingContext2D;
  private maskCanvas: HTMLCanvasElement;
  private maskCtx: CanvasRenderingContext2D;
  private referenceCanvas: HTMLCanvasElement;
  private referenceCtx: CanvasRenderingContext2D;
  private sampleCanvas: HTMLCanvasElement;
  private sampleCtx: CanvasRenderingContext2D;

  private mode: VirtualBgMode = 'none';
  private hasCalibration = false;
  private rafId: number | null = null;
  private outputStream: MediaStream | null = null;
  private width = 640;
  private height = 360;
  private destroyed = false;

  constructor(sourceStream: MediaStream, initialMode: VirtualBgMode = 'none') {
    this.mode = initialMode;

    const track = sourceStream.getVideoTracks()[0];
    const settings = track?.getSettings();
    if (settings?.width && settings?.height) {
      // Cap processing resolution at 720p for smooth 30fps performance
      const scale = Math.min(1, 960 / settings.width);
      this.width = Math.max(320, Math.round(settings.width * scale));
      this.height = Math.max(240, Math.round(settings.height * scale));
    }

    this.sourceVideo = document.createElement('video');
    this.sourceVideo.muted = true;
    this.sourceVideo.playsInline = true;
    this.sourceVideo.srcObject = sourceStream;
    this.sourceVideo.play().catch(() => {});

    this.outputCanvas = document.createElement('canvas');
    this.outputCanvas.width = this.width;
    this.outputCanvas.height = this.height;
    this.outputCtx = this.outputCanvas.getContext('2d', { alpha: false })!;

    this.blurCanvas = document.createElement('canvas');
    this.blurCanvas.width = this.width;
    this.blurCanvas.height = this.height;
    this.blurCtx = this.blurCanvas.getContext('2d', { alpha: false })!;

    this.bgCanvas = document.createElement('canvas');
    this.bgCanvas.width = this.width;
    this.bgCanvas.height = this.height;
    this.bgCtx = this.bgCanvas.getContext('2d', { alpha: false })!;

    this.maskCanvas = document.createElement('canvas');
    this.maskCanvas.width = this.width;
    this.maskCanvas.height = this.height;
    this.maskCtx = this.maskCanvas.getContext('2d')!;

    // Low-res canvas for fast background-difference matte when calibrated
    this.sampleCanvas = document.createElement('canvas');
    this.sampleCanvas.width = 160;
    this.sampleCanvas.height = 90;
    this.sampleCtx = this.sampleCanvas.getContext('2d', { willReadFrequently: true })!;

    this.referenceCanvas = document.createElement('canvas');
    this.referenceCanvas.width = 160;
    this.referenceCanvas.height = 90;
    this.referenceCtx = this.referenceCanvas.getContext('2d', { willReadFrequently: true })!;

    this.renderBackdrop(this.mode);
  }

  public setMode(mode: VirtualBgMode) {
    this.mode = mode;
    this.renderBackdrop(mode);
  }

  public getHasCalibration(): boolean {
    return this.hasCalibration;
  }

  public calibrateEmptyBackground(): boolean {
    if (this.sourceVideo.readyState < 2) return false;
    this.referenceCtx.drawImage(this.sourceVideo, 0, 0, 160, 90);
    this.hasCalibration = true;
    return true;
  }

  public clearCalibration() {
    this.hasCalibration = false;
  }

  public start(): MediaStream {
    if (!this.outputStream) {
      const captured = this.outputCanvas.captureStream(30);
      this.outputStream = captured;
    }
    if (this.rafId === null && !this.destroyed) {
      this.tick();
    }
    return this.outputStream;
  }

  private renderBackdrop(mode: VirtualBgMode) {
    const ctx = this.bgCtx;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);

    if (mode === 'deep-space') {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#020617');
      grad.addColorStop(0.55, '#1e1b4b');
      grad.addColorStop(1, '#090d1f');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle architectural grid
      ctx.strokeStyle = 'rgba(99, 102, 241, 0.14)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Glowing horizon orb
      const rad = ctx.createRadialGradient(w * 0.8, h * 0.25, 10, w * 0.8, h * 0.25, w * 0.45);
      rad.addColorStop(0, 'rgba(99, 102, 241, 0.28)');
      rad.addColorStop(1, 'rgba(2, 6, 23, 0)');
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, w, h);
    } else if (mode === 'executive-studio') {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(0.6, '#1e293b');
      grad.addColorStop(1, '#1e1b4b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Architectural panel slats
      ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
      for (let x = 24; x < w; x += 56) {
        ctx.fillRect(x, 0, 14, h);
      }

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.15, 20, w * 0.5, h * 0.15, w * 0.6);
      glow.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
      glow.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
    } else if (mode === 'aurora-horizon') {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#020617');
      grad.addColorStop(0.6, '#0b192c');
      grad.addColorStop(1, '#090d16');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const aurora1 = ctx.createRadialGradient(w * 0.25, h * 0.35, 10, w * 0.25, h * 0.35, w * 0.55);
      aurora1.addColorStop(0, 'rgba(16, 185, 129, 0.32)');
      aurora1.addColorStop(1, 'rgba(2, 6, 23, 0)');
      ctx.fillStyle = aurora1;
      ctx.fillRect(0, 0, w, h);

      const aurora2 = ctx.createRadialGradient(w * 0.75, h * 0.3, 10, w * 0.75, h * 0.3, w * 0.5);
      aurora2.addColorStop(0, 'rgba(99, 102, 241, 0.3)');
      aurora2.addColorStop(1, 'rgba(2, 6, 23, 0)');
      ctx.fillStyle = aurora2;
      ctx.fillRect(0, 0, w, h);
    } else {
      // frosted-minimal
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#090d16');
      grad.addColorStop(1, '#1e293b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 2;
      ctx.strokeRect(20, 20, w - 40, h - 40);
    }
  }

  private buildPortraitForegroundMask() {
    const w = this.width;
    const h = this.height;
    const mCtx = this.maskCtx;

    mCtx.clearRect(0, 0, w, h);

    if (this.hasCalibration) {
      // Calibrated background subtraction matte at 160x90
      this.sampleCtx.drawImage(this.sourceVideo, 0, 0, 160, 90);
      const cur = this.sampleCtx.getImageData(0, 0, 160, 90);
      const ref = this.referenceCtx.getImageData(0, 0, 160, 90);
      const out = this.sampleCtx.createImageData(160, 90);

      for (let i = 0; i < cur.data.length; i += 4) {
        const dr = Math.abs(cur.data[i] - ref.data[i]);
        const dg = Math.abs(cur.data[i + 1] - ref.data[i + 1]);
        const db = Math.abs(cur.data[i + 2] - ref.data[i + 2]);
        const diff = (dr + dg + db) / 3;
        const alpha = diff > 28 ? 255 : diff > 16 ? Math.round(((diff - 16) / 12) * 255) : 0;
        out.data[i] = 255;
        out.data[i + 1] = 255;
        out.data[i + 2] = 255;
        out.data[i + 3] = alpha;
      }
      this.sampleCtx.putImageData(out, 0, 0);
      mCtx.save();
      mCtx.filter = 'blur(4px)';
      mCtx.drawImage(this.sampleCanvas, 0, 0, w, h);
      mCtx.restore();
    } else {
      // Smooth portrait silhouette feather centered on speaker head + shoulders
      const centerGrad = mCtx.createRadialGradient(
        w * 0.5,
        h * 0.56,
        Math.min(w, h) * 0.2,
        w * 0.5,
        h * 0.58,
        Math.max(w, h) * 0.44
      );
      centerGrad.addColorStop(0, 'rgba(255,255,255,1)');
      centerGrad.addColorStop(0.68, 'rgba(255,255,255,0.96)');
      centerGrad.addColorStop(0.88, 'rgba(255,255,255,0.35)');
      centerGrad.addColorStop(1, 'rgba(255,255,255,0)');
      mCtx.fillStyle = centerGrad;
      mCtx.fillRect(0, 0, w, h);
    }

    // Composite sharp foreground onto mask using source-in
    mCtx.globalCompositeOperation = 'source-in';
    mCtx.drawImage(this.sourceVideo, 0, 0, w, h);
    mCtx.globalCompositeOperation = 'source-over';
  }

  private tick = () => {
    if (this.destroyed) return;

    if (this.sourceVideo.readyState >= 2) {
      const w = this.width;
      const h = this.height;

      if (this.mode === 'none') {
        this.outputCtx.drawImage(this.sourceVideo, 0, 0, w, h);
      } else if (this.mode === 'blur') {
        // Draw blurred background
        this.blurCtx.save();
        this.blurCtx.filter = 'blur(14px)';
        this.blurCtx.drawImage(this.sourceVideo, -12, -12, w + 24, h + 24);
        this.blurCtx.restore();

        this.buildPortraitForegroundMask();

        this.outputCtx.drawImage(this.blurCanvas, 0, 0, w, h);
        this.outputCtx.drawImage(this.maskCanvas, 0, 0, w, h);
      } else {
        this.buildPortraitForegroundMask();
        this.outputCtx.drawImage(this.bgCanvas, 0, 0, w, h);
        this.outputCtx.drawImage(this.maskCanvas, 0, 0, w, h);
      }
    }

    this.rafId = window.requestAnimationFrame(this.tick);
  };

  public destroy() {
    this.destroyed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.outputStream) {
      this.outputStream.getTracks().forEach(t => t.stop());
      this.outputStream = null;
    }
    this.sourceVideo.srcObject = null;
  }
}
