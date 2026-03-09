import * as THREE from "three";
import { clamp } from "./utils.js";

const AUDIO_FILES = {
  "ambient": "/audio/A_low-frequency.mp3",
  "whisper": "/audio/whisper-stalker.mp3",
  "breath": "/audio/breathing-stalker.mp3",
  "murmur": "/audio/murmur-stalker.mp3",
  "sting": "/audio/horror-sting.mp3",
  "heartbeat": "/audio/thump-thump.mp3",
  "shriek": "/audio/disorted-scream.mp3",
  "knock": "/audio/thump-wood.mp3",
  "stone drag": "/audio/stone-dragging.mp3",
  "footstep": "/audio/footstep_trimmed.mp3",
  "metal scrape": "/audio/metal-dragging.mp3"
};

export class ProceduralAudioEngine {
  constructor(camera) {
    this.camera = camera;
    this.listener = new THREE.AudioListener();
    this.camera.add(this.listener);
    this.context = null;
    this.masterGain = null;
    this.enabled = false;
    this.lastEventAt = 0;
    this.buffers = new Map();
    this.loading = false;
    this.ambientSource = null;
    this.ambientGain = null;
    this.ambientFilter = null;
  }

  async loadAssets() {
    if (this.loading) return;
    this.loading = true;
    const loader = new THREE.AudioLoader();
    const loadPromise = (url) => new Promise((resolve) => loader.load(url, resolve, undefined, () => resolve(null)));

    for (const [key, url] of Object.entries(AUDIO_FILES)) {
      const buffer = await loadPromise(url);
      if (buffer) {
        this.buffers.set(key, buffer);
      }
    }
  }

  start() {
    if (this.enabled) return;
    this.context = this.listener.context;
    this.masterGain = this.context.createGain();
    this.masterGain.gain.value = 1.0;
    this.masterGain.connect(this.context.destination);
    this.enabled = true;

    if (this.context.state === "suspended") {
      this.context.resume();
    }

    this.loadAssets().then(() => {
      this.playAmbientBuzz();
    });
  }

  playAmbientBuzz() {
    if (!this.enabled || !this.buffers.has("ambient")) return;

    this.ambientSource = this.context.createBufferSource();
    this.ambientSource.buffer = this.buffers.get("ambient");
    this.ambientSource.loop = true;

    this.ambientGain = this.context.createGain();
    this.ambientGain.gain.value = 0.4;

    this.ambientFilter = this.context.createBiquadFilter();
    this.ambientFilter.type = "lowpass";
    this.ambientFilter.frequency.value = 1000;

    this.ambientSource.connect(this.ambientFilter);
    this.ambientFilter.connect(this.ambientGain);
    this.ambientGain.connect(this.masterGain);

    this.ambientSource.start();
  }

  setTension(tension, anomalyId = "none") {
    if (!this.enabled || !this.ambientSource) return;
    const targetGain = 0.4 + tension * 0.3 + (anomalyId === "light-flicker" ? 0.2 : 0);
    const targetFrequency = 1000 + tension * 1000;
    const targetRate = 1.0 + tension * 0.2;

    this.ambientGain.gain.linearRampToValueAtTime(targetGain, this.context.currentTime + 0.12);
    this.ambientFilter.frequency.linearRampToValueAtTime(targetFrequency, this.context.currentTime + 0.12);
    this.ambientSource.playbackRate.linearRampToValueAtTime(targetRate, this.context.currentTime + 0.12);
  }

  spatialGain(position) {
    const cameraWorldPos = new THREE.Vector3();
    this.camera.getWorldPosition(cameraWorldPos);
    const local = position.clone().sub(cameraWorldPos);
    const quaternion = new THREE.Quaternion();
    this.camera.getWorldQuaternion(quaternion);
    local.applyQuaternion(quaternion.invert());
    const distance = local.length();
    const pan = clamp(local.x / Math.max(distance, 1.0), -1, 1);
    const volume = clamp(1 - distance / 24, 0.05, 1);
    return { pan, volume };
  }

  trigger(type, position, now = performance.now() * 0.001) {
    if (!this.enabled || now - this.lastEventAt < 0.18) return;
    this.lastEventAt = now;

    const { pan, volume } = this.spatialGain(position);

    if (type === "buzz" || (!this.buffers.has(type) && type !== "buzz")) {
      return this.triggerProcedural(type, pan, volume);
    }

    const buffer = this.buffers.get(type);
    if (!buffer) return;

    const source = this.context.createBufferSource();
    source.buffer = buffer;

    const panner = this.context.createStereoPanner();
    panner.pan.value = pan;

    const gain = this.context.createGain();

    let typeVolume = 1.0;
    if (type === "footstep") typeVolume = 1.5;
    if (type === "whisper") typeVolume = 1.8;
    if (type === "shriek") typeVolume = 1.5;
    if (type === "sting") typeVolume = 1.2;
    if (type === "breath") typeVolume = 1.2;

    gain.gain.value = volume * typeVolume;

    source.playbackRate.value = 0.95 + Math.random() * 0.1;

    source.connect(panner);
    panner.connect(gain);
    gain.connect(this.masterGain);

    source.start();
  }

  triggerProcedural(type, pan, volume) {
    const panner = this.context.createStereoPanner();
    const gain = this.context.createGain();
    panner.pan.value = pan;
    gain.gain.value = volume * 0.15;
    panner.connect(gain);
    gain.connect(this.masterGain);

    if (type === "buzz") {
      const osc = this.context.createOscillator();
      osc.type = "square";
      osc.frequency.setValueAtTime(128, this.context.currentTime);
      osc.frequency.exponentialRampToValueAtTime(70, this.context.currentTime + 0.2);
      osc.connect(panner);
      osc.start();
      osc.stop(this.context.currentTime + 0.24);
    }
  }
}
