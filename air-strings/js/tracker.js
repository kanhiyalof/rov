// Camera and hand tracking. The video never leaves the browser: MediaPipe runs
// the hand model on this computer. Only the library and model are downloaded.
(function (root) {
  const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

  // Without a graphics card the browser fakes one in software, and then the
  // tracker's plain CPU mode is several times faster than its GPU mode.
  function hasRealGpu() {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|software|basic render/i.test(name);
  }

  class Tracker {
    constructor(video) {
      this.video = video;
      this.lastFrame = -1;
      this.fps = 0;
      this.ms = 0;
    }

    async start(maxHands) {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('This page needs https:// or localhost to use the camera.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60, min: 15 } },
      });
      try {
        this.video.srcObject = stream;
        await this.video.play();
        await this.load(maxHands);
      } catch (e) {
        stream.getTracks().forEach((t) => t.stop());
        this.video.srcObject = null;
        throw e;
      }
    }

    async load(maxHands) {
      let vision, files;
      try {
        vision = await import(LIB + '/vision_bundle.mjs');
        files = await vision.FilesetResolver.forVisionTasks(LIB + '/wasm');
      } catch (e) {
        throw new Error('Could not download the hand tracker. Check your internet connection.', { cause: e });
      }
      const make = (delegate) => vision.HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: 'VIDEO',
        numHands: maxHands,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      try {
        this.model = await make(hasRealGpu() ? 'GPU' : 'CPU');
      } catch (e) {
        this.model = await make('CPU');
      }
    }

    setMaxHands(numHands) { return this.model?.setOptions({ numHands }); }

    // Landmarks for a new camera frame, or null if there is no new frame yet.
    read(now) {
      const { video } = this;
      if (!this.model || video.readyState < 2 || video.currentTime === this.lastFrame) return null;
      this.lastFrame = video.currentTime;
      const t0 = performance.now();
      const { landmarks } = this.model.detectForVideo(video, now);
      this.ms += (performance.now() - t0 - this.ms) * 0.1;
      if (this.readAt) this.fps += (1000 / Math.max(1, now - this.readAt) - this.fps) * 0.1;
      this.readAt = now;
      return landmarks;
    }
  }
  root.Tracker = Tracker;
})(this);
