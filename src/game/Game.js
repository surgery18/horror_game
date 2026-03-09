import * as THREE from "three";
import { VRButton } from "three/addons/webxr/VRButton.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { SSAOPass } from "three/addons/postprocessing/SSAOPass.js";
import { FilmPass } from "three/addons/postprocessing/FilmPass.js";
import { BehaviorAnalyzer, EntityGenerator, FearModel, HorrorDirector, MemorySystem, TrustPatternSystem } from "./AdaptiveSystems.js";
import { ANOMALY_LIBRARY, FEAR_TAGS, PHASE_CONFIG } from "./constants.js";
import { PropLibrary } from "./PropLibrary.js";
import { ProceduralAudioEngine } from "./ProceduralAudio.js";
import { angleDelta, clamp, createSeededRandom } from "./utils.js";

const FIXED_DT = 1 / 60;
const MAX_PITCH = Math.PI * 0.38;
const MAX_CONSECUTIVE_NORMAL_LOOPS = 2;
const MAX_CONSECUTIVE_ANOMALY_LOOPS = 3;
const PROFILE_SAVE_KEY = "adaptive-corridor-profile-v6";
const DIFFICULTY_PRESETS = {
  focused: {
    label: "Focused",
    density: 0.34,
    sections: 4,
    corridorLength: 20,
    observationAnomalyChance: 0.45,
    adaptiveAnomalyChance: 0.58,
    description: "Shorter hall, fewer props, and more breathing room for memory.",
  },
  balanced: {
    label: "Balanced",
    density: 0.58,
    sections: 5,
    corridorLength: 24,
    observationAnomalyChance: 0.55,
    adaptiveAnomalyChance: 0.68,
    description: "Medium hall length with moderate clutter and more uncertainty.",
  },
  dense: {
    label: "Dense",
    density: 0.88,
    sections: 6,
    corridorLength: 29,
    observationAnomalyChance: 0.64,
    adaptiveAnomalyChance: 0.79,
    description: "Longer hall, heavier prop density, and more anomaly pressure.",
  },
};

function formatTag(tag) {
  return tag
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (value) => value.toUpperCase());
}

function randomFromArray(array, rng) {
  return array[Math.floor(rng() * array.length)];
}

function createSurfaceTexture(kind = "wall") {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  if (kind === "wall") {
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, "#ded3c4");
    gradient.addColorStop(0.48, "#c7b9a8");
    gradient.addColorStop(1, "#a89a8d");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < 30; i += 1) {
      const x = (i / 30) * canvas.width;
      ctx.fillStyle = `rgba(76, 56, 42, ${i % 2 === 0 ? 0.045 : 0.025})`;
      ctx.fillRect(x, 0, 6, canvas.height);
    }
    for (let i = 0; i < 180; i += 1) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.035})`;
      ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 2 + Math.random() * 4, 8 + Math.random() * 14);
    }
  } else if (kind === "floor") {
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, "#5e4638");
    gradient.addColorStop(1, "#32241d");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < 12; i += 1) {
      const y = (i / 12) * canvas.height;
      ctx.fillStyle = i % 2 === 0 ? "rgba(34,20,14,0.28)" : "rgba(110,82,64,0.16)";
      ctx.fillRect(0, y, canvas.width, 28);
      ctx.strokeStyle = "rgba(20, 12, 9, 0.22)";
      ctx.beginPath();
      ctx.moveTo(0, y + 28);
      ctx.lineTo(canvas.width, y + 28);
      ctx.stroke();
    }
    for (let i = 0; i < 140; i += 1) {
      ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`;
      ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 12 + Math.random() * 40, 1 + Math.random() * 3);
    }
  } else if (kind === "ceiling") {
    ctx.fillStyle = "#75706a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "rgba(26,26,28,0.22)";
    ctx.lineWidth = 2;
    for (let y = 0; y < canvas.height; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
    for (let x = 0; x < canvas.width; x += 96) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
  } else if (kind === "door") {
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, "#694b3c");
    gradient.addColorStop(1, "#3a271f");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "rgba(25,15,10,0.34)";
    ctx.lineWidth = 6;
    ctx.strokeRect(42, 36, canvas.width - 84, canvas.height - 72);
    ctx.strokeRect(68, 64, canvas.width - 136, canvas.height * 0.34);
    ctx.strokeRect(68, canvas.height * 0.48, canvas.width - 136, canvas.height * 0.34);
    for (let i = 0; i < 180; i += 1) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`;
      ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 2, 18 + Math.random() * 30);
    }
  } else if (kind === "trim") {
    ctx.fillStyle = "#3e322c";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < 50; i += 1) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`;
      ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 2 + Math.random() * 5, 10 + Math.random() * 28);
    }
  } else {
    ctx.fillStyle = "#8c7e72";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

function createGrungeMap(kind = "wall") {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  // Base roughness level (lower is shinier)
  ctx.fillStyle = kind === "floor" ? "rgb(180, 180, 180)" : "rgb(220, 220, 220)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Add noise (scratches, dirt, wear)
  for (let i = 0; i < 4000; i += 1) {
    const value = Math.floor(Math.random() * 255);
    ctx.fillStyle = `rgba(${value}, ${value}, ${value}, ${Math.random() * 0.15})`;
    ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }

  // Add larger smudges
  for (let i = 0; i < 40; i += 1) {
    const value = kind === "floor" ? Math.floor(Math.random() * 100) : 255; // Floor has dark (shiny) puddles, walls have light (dry) dust
    ctx.fillStyle = `rgba(${value}, ${value}, ${value}, ${Math.random() * 0.1})`;
    ctx.beginPath();
    ctx.arc(Math.random() * canvas.width, Math.random() * canvas.height, 10 + Math.random() * 50, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

function createWallMaterial(color, kind = "wall", repeat = { x: 1, y: 1 }) {
  const map = createSurfaceTexture(kind);
  map.repeat.set(repeat.x, repeat.y);

  const grungeMap = createGrungeMap(kind);
  grungeMap.repeat.set(repeat.x, repeat.y);

  return new THREE.MeshStandardMaterial({
    color,
    map,
    roughnessMap: grungeMap,
    roughness: 1.0, // Multiplier for the map
    bumpMap: grungeMap,
    bumpScale: kind === "floor" ? 0.005 : 0.015,
    metalness: kind === "door" ? 0.15 : 0.02,
  });
}

function corridorText(value) {
  return Number(value).toFixed(2);
}

function setBaseTransform(object) {
  object.userData.basePosition = object.position.clone();
  object.userData.baseScale = object.scale.clone();
}

function makeDecisionSignTexture(label, accent = "#8aa9aa") {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#12171b";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  ctx.fillStyle = "#eff4f1";
  ctx.font = "bold 42px Georgia";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function createMirrorReflectionBundle() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return { canvas, ctx, texture };
}

function createSessionSeed() {
  if (globalThis.crypto?.getRandomValues) {
    const values = new Uint32Array(1);
    globalThis.crypto.getRandomValues(values);
    return values[0] >>> 0;
  }
  return ((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

export class CorridorGame {
  constructor(root) {
    this.root = root;
    this.sessionSeed = createSessionSeed();
    this.random = createSeededRandom(this.sessionSeed);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#090d12");
    this.scene.fog = new THREE.FogExp2("#0a0d12", 0.035);
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 120);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.35;
    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType("local");
    const vrButton = VRButton.createButton(this.renderer);
    vrButton.style.bottom = "120px";
    vrButton.style.opacity = "0.7";
    vrButton.addEventListener("mouseenter", () => vrButton.style.opacity = "1");
    vrButton.addEventListener("mouseleave", () => vrButton.style.opacity = "0.7");
    document.body.appendChild(vrButton);

    this.playerGroup = new THREE.Group();
    this.scene.add(this.playerGroup);
    this.playerGroup.add(this.camera);

    this.controllers = [];
    this.raycaster = new THREE.Raycaster();

    for (let i = 0; i < 2; i++) {
      const controller = this.renderer.xr.getController(i);
      this.playerGroup.add(controller);

      const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -5)]);
      const material = new THREE.LineBasicMaterial({ color: 0xff0000, transparent: true, opacity: 0.5 });
      const line = new THREE.Line(geometry, material);
      line.name = "laser";
      controller.add(line);

      controller.addEventListener("selectstart", (e) => this.onSelectStart(e.target));
      controller.addEventListener("selectend", (e) => this.onSelectEnd(e.target));
      this.controllers.push(controller);
    }

    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.ssaoPass = new SSAOPass(this.scene, this.camera, window.innerWidth, window.innerHeight);
    this.ssaoPass.kernelRadius = 24;
    this.ssaoPass.minDistance = 0.005;
    this.ssaoPass.maxDistance = 0.1;
    this.composer.addPass(this.ssaoPass);

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.8, 0.4, 0.85);
    this.composer.addPass(this.bloomPass);

    this.filmPass = new FilmPass(0.85, false);
    this.composer.addPass(this.filmPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.root.className = "game-shell";
    this.root.appendChild(this.renderer.domElement);
    this.renderer.domElement.tabIndex = 0;

    this.behaviorAnalyzer = new BehaviorAnalyzer();
    this.fearModel = new FearModel();
    this.memorySystem = new MemorySystem();
    this.trustPatternSystem = new TrustPatternSystem();
    this.horrorDirector = new HorrorDirector(this.fearModel, this.memorySystem, this.trustPatternSystem);
    this.entityGenerator = new EntityGenerator();
    this.propLibrary = new PropLibrary();
    this.audio = new ProceduralAudioEngine(this.camera);
    this.profileSaveMeta = this.readSavedProfileMeta();

    this.state = {
      mode: "menu",
      phase: "observation",
      loop: 1,
      successfulLoops: 0,
      trainingProgress: 0,
      trainingDuration: 3.6,
      trainingEpoch: 0,
      trainingLoss: null,
      anomaly: null,
      supportAnomalies: [],
      anomalyPresent: false,
      anomalyVisible: false,
      consecutiveNormalLoops: 0,
      consecutiveAnomalyLoops: 0,
      failedAttemptsOnLoop: 0,
      lastOutcome: "none",
      attemptSerial: 0,
      debugReveal: false,
      freezeTimer: 0,
      jumpscareTimer: 0,
      jumpscareMode: "none",
      loopTime: 0,
      lastFrameTime: 0,
      hudFlash: 0,
      goalText: "Inspect the corridor. Go through the far exit if it feels normal, or turn around and return through the entrance if you spot an anomaly.",
      directorLine: "System: Build a memory for the ordinary corridor.",
      fearSummary: [],
      finalFearSummary: [],
      difficulty: "focused",
      recentAnomalyIds: [],
      trustDirective: null,
      completedRun: false,
      useLearnedStart: false,
      debugDoorsOpen: false,
    };

    this.keys = new Set();
    this.player = {
      position: new THREE.Vector3(0, 1.66, 8.5),
      velocity: new THREE.Vector3(),
      yaw: 0,
      pitch: 0,
      previousYaw: 0,
      lastForwardVelocity: 0,
    };
    this.input = {
      pointerLocked: false,
      mouseSensitivity: 0.0022,
      pointerLockStatus: "Click the corridor to lock the cursor for mouse look.",
    };

    this.corridor = {
      length: 20,
      width: 4.4,
      height: 3.2,
      baseSeed: this.sessionSeed,
      sections: 4,
      playerStartZ: 7.8,
      startDecisionZ: 10.1,
      props: [],
      anomalies: [],
      currentEntity: null,
      watcherPortrait: null,
      audioHaunt: null,
      propState: new Map(),
      changedProps: new Set(),
      lightRig: [],
      ambientLight: null,
      mirrors: [],
      posters: [],
      clocks: [],
      doors: [],
      entryDoor: null,
      exitDoor: null,
      corridorShell: {},
      propDefinitions: [],
      extraDoor: null,
      animatedDoor: null,
      dynamicEvents: [],
      mirrorHaunt: null,
      reflectionHistory: [],
      soundAnchor: null,
      floorGroup: null,
      wallGroup: null,
      ceilingGroup: null,
      activeAnomalyTarget: null,
      debugHelper: null,
      flashlight: null,
      flashlightFill: null,
      flashlightTarget: null,
    };

    this.ui = this.createUI();
    this.vrHud = this.createVRHUD();
    this.vrMenu = this.createVRMenu();
    this.vrEnding = this.createVREndingMenu();
    this.vrEnding.visible = false;
    this.vrTraining = this.createVRTrainingMenu();
    this.vrTraining.visible = false;
    this.refreshSaveUI();
    this.syncDifficultyUI();
    this.applyDifficultySettings();
    this.buildScene();
    this.generateBaseLayout();
    this.resetPlayer();
    this.applyLoopConfiguration({ anomalyPresent: false, anomaly: null, trustDirective: null });
    this.attachEvents();
    this.render();
  }

  onSelectStart(controller) {
    if (this.state.mode !== "menu" && this.state.mode !== "ending") return;

    controller.updateMatrixWorld(true);
    this.raycaster.setFromXRController(controller);

    if (this.state.mode === "menu" && this.vrMenu) {
      const intersects = this.raycaster.intersectObject(this.vrMenu, true);
      if (intersects.length > 0) {
        if (intersects[0].object.name === "start_button") this.handleNewGameClick();
        else if (intersects[0].object.name === "continue_button") this.handleContinueClick();
      }
    } else if (this.state.mode === "ending" && this.vrEnding) {
      const intersects = this.raycaster.intersectObject(this.vrEnding, true);
      if (intersects.length > 0) {
        if (intersects[0].object.name === "start_button") this.handleNewGameClick();
        else if (intersects[0].object.name === "menu_button") this.returnToMenu();
      }
    }
  }

  onSelectEnd(controller) { }

  createVRHUD() {
    const vrHud = new THREE.Group();
    vrHud.position.set(0, 0, -1.3);
    this.camera.add(vrHud);

    const makeTextPlane = (width, height) => {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 128;
      const texture = new THREE.CanvasTexture(canvas);
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.8, height * 1.8), material);
      plane.renderOrder = 999;
      return { canvas, texture, plane };
    };

    const loopText = makeTextPlane(0.2, 0.05);
    loopText.plane.position.set(-0.6, 0.4, 0);
    vrHud.add(loopText.plane);

    const phaseText = makeTextPlane(0.3, 0.05);
    phaseText.plane.position.set(0.6, 0.4, 0);
    vrHud.add(phaseText.plane);

    const centerText = makeTextPlane(0.5, 0.05);
    centerText.plane.position.set(0, -0.4, 0);
    vrHud.add(centerText.plane);

    return { loopText, phaseText, centerText, group: vrHud };
  }

  createVRMenu() {
    const vrMenu = new THREE.Group();
    vrMenu.position.set(0, 1.6, 6); // In front of playerStartZ (7.8)
    vrMenu.rotation.y = Math.PI; // Face the player
    this.scene.add(vrMenu);

    const makeButton = (text, yPos, name) => {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 128;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#222222";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "#8aa9aa";
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 48px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, canvas.width / 2, canvas.height / 2);

      const texture = new THREE.CanvasTexture(canvas);
      const material = new THREE.MeshBasicMaterial({ map: texture });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3), material);
      plane.position.set(0, yPos, 0);
      plane.name = name;
      vrMenu.add(plane);
      return plane;
    };

    makeButton("New Game", 0, "start_button");
    makeButton("Continue Profile", 0.4, "continue_button");

    const titleCanvas = document.createElement("canvas");
    titleCanvas.width = 1024;
    titleCanvas.height = 256;
    const ctx = titleCanvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 86px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ADAPTIVE CORRIDOR", titleCanvas.width / 2, titleCanvas.height / 2 - 20);
    ctx.font = "42px sans-serif";
    ctx.fillStyle = "#aaaaaa";
    ctx.fillText("Point laser and pull trigger to select", titleCanvas.width / 2, titleCanvas.height / 2 + 50);

    const titleTex = new THREE.CanvasTexture(titleCanvas);
    const titleMat = new THREE.MeshBasicMaterial({ map: titleTex, transparent: true });
    const titlePlane = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.75), titleMat);
    titlePlane.position.set(0, 1.2, 0);
    vrMenu.add(titlePlane);

    return vrMenu;
  }

  createVREndingMenu() {
    const vrEnding = new THREE.Group();
    vrEnding.position.set(0, 1.6, 6); // In front of playerStartZ (7.8)
    vrEnding.rotation.y = Math.PI; // Face the player
    this.scene.add(vrEnding);

    const titleCanvas = document.createElement("canvas");
    titleCanvas.width = 1024;
    titleCanvas.height = 256;
    const ctx = titleCanvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 72px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("FINAL CORRIDOR SURVIVED", titleCanvas.width / 2, titleCanvas.height / 2);

    const titleTex = new THREE.CanvasTexture(titleCanvas);
    const titleMat = new THREE.MeshBasicMaterial({ map: titleTex, transparent: true });
    const titlePlane = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.75), titleMat);
    titlePlane.position.set(0, 1.2, 0);
    vrEnding.add(titlePlane);

    const makeButton = (text, yPos, name) => {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 128;
      const btx = canvas.getContext("2d");
      btx.fillStyle = "#222222";
      btx.fillRect(0, 0, canvas.width, canvas.height);
      btx.strokeStyle = "#8aa9aa";
      btx.lineWidth = 8;
      btx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
      btx.fillStyle = "#ffffff";
      btx.font = "bold 48px sans-serif";
      btx.textAlign = "center";
      btx.textBaseline = "middle";
      btx.fillText(text, canvas.width / 2, canvas.height / 2);

      const tex = new THREE.CanvasTexture(canvas);
      const mat = new THREE.MeshBasicMaterial({ map: tex });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3), mat);
      plane.position.set(0, yPos, 0);
      plane.name = name;
      vrEnding.add(plane);
    };

    makeButton("New Game", 0.4, "start_button");
    makeButton("Back to Menu", 0, "menu_button");

    return vrEnding;
  }

  createVRTrainingMenu() {
    const vrTraining = new THREE.Group();
    vrTraining.position.set(0, 1.6, 6); // In front of playerStartZ (7.8)
    vrTraining.rotation.y = Math.PI; // Face the player
    this.scene.add(vrTraining);

    const titleCanvas = document.createElement("canvas");
    titleCanvas.width = 1024;
    titleCanvas.height = 256;
    const ctx = titleCanvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 60px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ANALYZING PLAYER BEHAVIOR...", titleCanvas.width / 2, titleCanvas.height / 2 - 20);
    ctx.font = "36px sans-serif";
    ctx.fillStyle = "#888888";
    ctx.fillText("Observing fear responses. Please proceed through the corridor.", titleCanvas.width / 2, titleCanvas.height / 2 + 40);

    const titleTex = new THREE.CanvasTexture(titleCanvas);
    const titleMat = new THREE.MeshBasicMaterial({ map: titleTex, transparent: true });
    const titlePlane = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.75), titleMat);
    titlePlane.position.set(0, 1.2, 0);
    vrTraining.add(titlePlane);

    this.vrTrainingProgressCanv = document.createElement("canvas");
    this.vrTrainingProgressCanv.width = 512;
    this.vrTrainingProgressCanv.height = 32;
    const ptx = this.vrTrainingProgressCanv.getContext("2d");
    ptx.fillStyle = "#222222";
    ptx.fillRect(0, 0, 512, 32);

    this.vrTrainingProgressTex = new THREE.CanvasTexture(this.vrTrainingProgressCanv);
    const progMat = new THREE.MeshBasicMaterial({ map: this.vrTrainingProgressTex });
    this.vrTrainingProgressMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.1), progMat);
    this.vrTrainingProgressMesh.position.set(0, 0.6, 0);
    vrTraining.add(this.vrTrainingProgressMesh);

    return vrTraining;
  }

  createUI() {
    const menu = document.createElement("div");
    menu.className = "menu";
    menu.innerHTML = `
      <div class="menu-card">
        <p class="eyebrow">Adaptive Corridor</p>
        <h1>AI-Directed Psychological Horror</h1>
        <p class="lead">A prop-dense looping corridor observes how you move, what you avoid, and what you stare at. It starts as an anomaly-spotting test, then turns into a corridor that learns how to unsettle you.</p>
        <div class="controls">
          <div class="control-card"><span class="control-label">Move</span>WASD or up/down</div>
          <div class="control-card"><span class="control-label">Look</span>Mouse or left/right</div>
          <div class="control-card"><span class="control-label">Decision</span>Far exit if clear, entrance if anomaly</div>
        </div>
        <div class="difficulty-block">
          <span class="control-label">Memory Load</span>
          <div class="difficulty-options">
            <button type="button" class="difficulty-btn" data-difficulty="focused">Focused</button>
            <button type="button" class="difficulty-btn" data-difficulty="balanced">Balanced</button>
            <button type="button" class="difficulty-btn" data-difficulty="dense">Dense</button>
          </div>
          <p class="lead difficulty-copy" data-difficulty-copy>Roughly half density. Easier to build object memory.</p>
        </div>
        <div class="controls">
          <button id="continue-btn" type="button">Continue Learned Profile</button>
          <button id="start-btn" type="button">New Game</button>
        </div>
        <p class="lead difficulty-copy" data-save-copy>No saved fear model yet. Finish training once to unlock continue.</p>
      </div>
    `;

    const training = document.createElement("div");
    training.className = "training hidden";
    training.innerHTML = `
      <div class="training-card">
        <p class="eyebrow">Phase Shift</p>
        <h2>Analyzing Player Behavior</h2>
        <div class="training-lines">
          <div>Building fear profile</div>
          <div>Training local neural net</div>
          <div>Reassembling anomaly weights</div>
        </div>
        <div class="meter"><div class="meter-fill" data-training-fill></div></div>
      </div>
    `;

    const hud = document.createElement("aside");
    hud.className = "hud hidden";
    hud.innerHTML = `
      <p class="eyebrow">Loop Monitor</p>
      <div class="hud-grid">
        <div class="status-row"><span class="control-label">Loop</span><strong data-loop>1</strong></div>
        <div class="status-row"><span class="control-label">Phase</span><strong data-phase>Observation</strong></div>
        <div class="status-row"><span class="control-label">Decision</span><strong data-outcome>Awaiting</strong></div>
        <div class="status-row"><span class="control-label">Anomaly logic</span><strong data-presence>Unknown</strong></div>
      </div>
    `;

    const fearPanel = document.createElement("aside");
    fearPanel.className = "fear-panel hidden";
    fearPanel.innerHTML = `
      <p class="eyebrow">Fear Profile</p>
      <div class="fear-grid" data-fear-grid></div>
    `;

    const hintBar = document.createElement("div");
    hintBar.className = "hint-bar hidden";
    hintBar.innerHTML = `
      <div><strong data-goal>Inspect the corridor.</strong></div>
      <div data-context>Props remember their position. Subtle changes matter.</div>
    `;

    const jumpscareOverlay = document.createElement("div");
    jumpscareOverlay.className = "jumpscare-overlay hidden";

    const blinkOverlay = document.createElement("div");
    blinkOverlay.className = "blink-overlay hidden";

    const atmosphereOverlay = document.createElement("div");
    atmosphereOverlay.className = "atmosphere-overlay";

    const subliminalFlash = document.createElement("div");
    subliminalFlash.id = "subliminal-flash";
    subliminalFlash.className = "hidden";

    const fakeCrash = document.createElement("div");
    fakeCrash.id = "fake-crash";
    fakeCrash.className = "hidden";
    fakeCrash.innerHTML = `
      <div style="font-family: monospace; color: white; padding: 20px;">
        <h1 style="color: white; font-size: 24px;">Aw, Snap!</h1>
        <p>Something went wrong while displaying this webpage.</p>
        <p>Error code: RESULT_CODE_HUNG</p>
      </div>
    `;

    const ending = document.createElement("div");
    ending.className = "training hidden";
    ending.innerHTML = `
      <div class="training-card">
        <p class="eyebrow">Fear Profile Generated</p>
        <h2 data-ending-title>Final corridor survived</h2>
        <div class="training-lines" data-ending-lines></div>
        <div class="controls">
          <button id="ending-new-game" type="button">New Game</button>
          <button id="ending-menu" type="button">Back to Menu</button>
        </div>
      </div>
    `;

    const newGameChoice = document.createElement("div");
    newGameChoice.className = "training hidden";
    newGameChoice.innerHTML = `
      <div class="training-card">
        <p class="eyebrow">New Run</p>
        <h2>Keep the learned model?</h2>
        <div class="training-lines">
          <div>With learned model: start over, but keep the trained fear profile</div>
          <div>Fresh start: erase the learned profile and retrain from zero</div>
        </div>
        <div class="controls">
          <button id="new-game-learned" type="button">With Learned Model</button>
          <button id="new-game-fresh" type="button">Fresh Start</button>
        </div>
      </div>
    `;

    this.root.append(
      menu,
      training,
      hud,
      fearPanel,
      hintBar,
      atmosphereOverlay,
      jumpscareOverlay,
      blinkOverlay,
      subliminalFlash,
      fakeCrash,
      ending,
      newGameChoice
    );

    menu.querySelector("#start-btn").addEventListener("click", () => this.handleNewGameClick());
    menu.querySelector("#continue-btn").addEventListener("click", () => this.continueFromSavedProfile());
    menu.querySelectorAll("[data-difficulty]").forEach((button) => {
      button.addEventListener("click", () => this.setDifficulty(button.dataset.difficulty));
    });
    ending.querySelector("#ending-new-game").addEventListener("click", () => this.beginNewGame());
    ending.querySelector("#ending-menu").addEventListener("click", () => this.returnToMenu());
    newGameChoice.querySelector("#new-game-learned").addEventListener("click", () => this.beginNewGame({ preserveLearned: true }));
    newGameChoice.querySelector("#new-game-fresh").addEventListener("click", () => this.beginNewGame({ preserveLearned: false }));

    return {
      menu,
      training,
      hud,
      fearPanel,
      hintBar,
      ending,
      newGameChoice,
      loop: hud.querySelector("[data-loop]"),
      phase: hud.querySelector("[data-phase]"),
      outcome: hud.querySelector("[data-outcome]"),
      presence: hud.querySelector("[data-presence]"),
      trainingFill: training.querySelector("[data-training-fill]"),
      fearGrid: fearPanel.querySelector("[data-fear-grid]"),
      goal: hintBar.querySelector("[data-goal]"),
      context: hintBar.querySelector("[data-context]"),
      atmosphereOverlay,
      difficultyCopy: menu.querySelector("[data-difficulty-copy]"),
      difficultyButtons: [...menu.querySelectorAll("[data-difficulty]")],
      continueButton: menu.querySelector("#continue-btn"),
      saveCopy: menu.querySelector("[data-save-copy]"),
      jumpscareOverlay,
      blinkOverlay,
      subliminalFlash,
      fakeCrash,
      endingTitle: ending.querySelector("[data-ending-title]"),
      endingLines: ending.querySelector("[data-ending-lines]"),
    };
  }

  readSavedProfileMeta() {
    try {
      const raw = window.localStorage.getItem(PROFILE_SAVE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  refreshSaveUI() {
    const hasSavedProfile = Boolean(this.profileSaveMeta?.trained);
    this.ui.continueButton.disabled = !hasSavedProfile;
    this.ui.continueButton.hidden = !hasSavedProfile;
    this.ui.saveCopy.textContent = hasSavedProfile
      ? `Saved learned profile available from ${new Date(this.profileSaveMeta.savedAt).toLocaleString()}.`
      : "No saved fear model yet. Finish training once to unlock continue.";
  }

  handleNewGameClick() {
    if (this.profileSaveMeta?.trained) {
      this.ui.newGameChoice.classList.remove("hidden");
      return;
    }
    void this.beginNewGame({ preserveLearned: false });
  }

  async beginNewGame({ preserveLearned = false } = {}) {
    this.ui.newGameChoice.classList.add("hidden");
    if (preserveLearned) {
      const save = this.readSavedProfileMeta();
      if (save?.trained) {
        this.profileSaveMeta = save;
        this.behaviorAnalyzer.restoreDataset(save.dataset);
        this.memorySystem.restore(save.memories);
        await this.fearModel.importState(save.fearModel);
      } else {
        preserveLearned = false;
      }
    }
    if (!preserveLearned) {
      await this.clearLearnedProfile();
      this.behaviorAnalyzer.reset();
      this.memorySystem.reset();
      this.fearModel.reset();
    }
    this.state.loop = 1;
    this.state.successfulLoops = 0;
    this.state.attemptSerial = 0;
    this.state.consecutiveNormalLoops = 0;
    this.state.consecutiveAnomalyLoops = 0;
    this.state.failedAttemptsOnLoop = 0;
    this.state.trustDirective = null;
    this.state.completedRun = false;
    this.state.useLearnedStart = preserveLearned && this.fearModel.trained;
    this.state.fearSummary = preserveLearned ? this.fearModel.summarize() : [];
    this.state.finalFearSummary = [];
    this.state.debugReveal = false;
    this.sessionSeed = createSessionSeed();
    this.random = createSeededRandom(this.sessionSeed);
    this.corridor.baseSeed = this.sessionSeed;
    this.generateBaseLayout();
    this.resetPlayer();
    this.applyLoopConfiguration({ anomalyPresent: false, anomaly: null, trustDirective: null });
    this.startGame();
  }

  async continueFromSavedProfile() {
    const save = this.readSavedProfileMeta();
    if (!save?.trained) return;
    this.ui.newGameChoice.classList.add("hidden");
    this.profileSaveMeta = save;
    this.behaviorAnalyzer.restoreDataset(save.dataset);
    this.memorySystem.restore(save.memories);
    await this.fearModel.importState(save.fearModel);
    this.state.loop = Math.max(PHASE_CONFIG.observationLoops + 1, save.loop ?? PHASE_CONFIG.observationLoops + 1);
    this.state.successfulLoops = Math.max(PHASE_CONFIG.observationLoops, save.successfulLoops ?? PHASE_CONFIG.observationLoops);
    this.state.attemptSerial = 0;
    this.state.consecutiveNormalLoops = 0;
    this.state.consecutiveAnomalyLoops = 0;
    this.state.failedAttemptsOnLoop = 0;
    this.state.trustDirective = null;
    this.state.completedRun = false;
    this.state.useLearnedStart = false;
    this.state.fearSummary = this.fearModel.summarize();
    this.state.finalFearSummary = [];
    if (save.difficulty && DIFFICULTY_PRESETS[save.difficulty]) {
      this.state.difficulty = save.difficulty;
      this.applyDifficultySettings();
      this.syncDifficultyUI();
      this.generateBaseLayout();
    }
    this.resetPlayer();
    this.applyLoopConfiguration({ anomalyPresent: false, anomaly: null });
    this.startGame();
  }

  async saveLearnedProfile() {
    if (!this.fearModel.trained) return;
    await this.fearModel.waitForIdle();
    await this.fearModel.savePersistedModel();
    const payload = {
      trained: true,
      savedAt: Date.now(),
      loop: this.state.loop,
      successfulLoops: this.state.successfulLoops,
      difficulty: this.state.difficulty,
      dataset: this.behaviorAnalyzer.dataset,
      memories: this.memorySystem.memories,
      fearModel: this.fearModel.exportState(),
    };
    try {
      window.localStorage.setItem(PROFILE_SAVE_KEY, JSON.stringify(payload));
      this.profileSaveMeta = payload;
      this.refreshSaveUI();
    } catch { }
  }

  async clearLearnedProfile() {
    try {
      window.localStorage.removeItem(PROFILE_SAVE_KEY);
    } catch { }
    await this.fearModel.clearPersistedModel();
    this.profileSaveMeta = null;
    this.refreshSaveUI();
  }

  setDifficulty(nextDifficulty) {
    if (!DIFFICULTY_PRESETS[nextDifficulty]) return;
    this.state.difficulty = nextDifficulty;
    this.applyDifficultySettings();
    this.syncDifficultyUI();
    this.generateBaseLayout();
    this.applyLoopConfiguration({ anomalyPresent: false, anomaly: null });
    this.render();
  }

  applyDifficultySettings() {
    const preset = DIFFICULTY_PRESETS[this.state.difficulty];
    this.corridor.length = preset.corridorLength;
    this.corridor.sections = preset.sections;
    this.corridor.playerStartZ = 7 + (preset.sections - 4) * 0.55;
    this.corridor.startDecisionZ = this.corridor.playerStartZ + 2.2;
    this.updateSceneBounds();
  }

  syncDifficultyUI() {
    this.ui.difficultyButtons.forEach((button) => {
      button.classList.toggle("is-active", button.dataset.difficulty === this.state.difficulty);
    });
    this.ui.difficultyCopy.textContent = DIFFICULTY_PRESETS[this.state.difficulty].description;
  }

  composeDirectorLine(phase, directive = null) {
    if (phase === "observation") {
      const lines = {
        baseline: "System: Learn what ordinary feels like.",
        teaching: "System: Small changes matter. Keep watching.",
        "escalating-observation": "System: The corridor is checking what you ignore.",
        "entity-learning": "System: Something alive is being tested on you now.",
        "calm-baseline": "System: This one should feel safe. Should.",
        "late-observation-escalation": "System: Something else has started using the hall.",
        "observation-mixed": "System: Trust your memory, not your nerves.",
      };
      return lines[directive?.note] ?? "System: Learn the baseline before it starts learning you.";
    }
    if (phase === "adaptive") {
      const lines = {
        "trust-reset": "System: Breathe. Not every corridor is hostile.",
        "rule-teaching": "System: The obvious clue may still be the right clue.",
        betrayal: "System: The last safe rule is gone now.",
        "pressure-entity": "System: Do not stop when something is watching.",
        "recovery-breather": "System: Recover. It remembers panic.",
        "cooldown-after-pressure": "System: Quiet does not mean mercy.",
      };
      return lines[directive?.note] ?? "System: The corridor is choosing what to try on you next.";
    }
    if (phase === "finale") {
      return "System: This corridor was built from what frightened you most.";
    }
    return "System: Hold still while the fear profile settles.";
  }

  attachEvents() {
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("keydown", (event) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "KeyW", "KeyA", "KeyS", "KeyD"].includes(event.code)) {
        event.preventDefault();
      }
      this.keys.add(event.code);
      if (event.code === "KeyF") this.toggleFullscreen();
      if (event.code === "KeyK" && this.state.mode === "playing") this.toggleDebugReveal();
      if (event.code === "Escape") {
        if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock?.();
        if (document.fullscreenElement) document.exitFullscreen();
      }
    });
    window.addEventListener("keyup", (event) => {
      this.keys.delete(event.code);
    });
    this.renderer.domElement.addEventListener("click", () => {
      if (this.state.mode === "playing") this.requestPointerLock();
    });
    document.addEventListener("pointerlockchange", () => {
      this.input.pointerLocked = document.pointerLockElement === this.renderer.domElement;
      if (this.input.pointerLocked) {
        this.input.pointerLockStatus = "Mouse look active. Press Esc to release the cursor.";
        this.renderer.domElement.focus();
      } else {
        this.input.pointerLockStatus = "Mouse look unlocked. Click the corridor to lock the cursor again.";
      }
      this.updateUI();
    });
    window.addEventListener("mousemove", (event) => {
      if (!this.input.pointerLocked) return;
      if (this.state.mode !== "playing" && this.state.mode !== "crashed") return;
      this.player.previousYaw = this.player.yaw;
      this.player.yaw -= event.movementX * this.input.mouseSensitivity;
      this.player.pitch = clamp(this.player.pitch - event.movementY * this.input.mouseSensitivity, -MAX_PITCH, MAX_PITCH);
    });
  }

  requestPointerLock() {
    if (document.pointerLockElement === this.renderer.domElement) return;
    try {
      const request = this.renderer.domElement.requestPointerLock?.();
      if (request && typeof request.catch === "function") {
        request.catch(() => {
          this.input.pointerLockStatus = "Pointer lock was blocked. Click the corridor again or use left/right to look.";
          this.updateUI();
        });
      }
    } catch {
      this.input.pointerLockStatus = "Pointer lock was blocked. Click the corridor again or use left/right to look.";
      this.updateUI();
    }
  }

  toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      this.root.requestFullscreen?.();
    }
  }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.render();
  }

  startGame() {
    this.audio.start();
    this.state.mode = "playing";
    this.state.completedRun = false;
    this.ui.menu.classList.add("hidden");
    this.ui.ending.classList.add("hidden");
    this.ui.newGameChoice.classList.add("hidden");
    this.ui.hud.classList.remove("hidden");
    this.ui.fearPanel.classList.toggle("hidden", !this.fearModel.trained);
    this.ui.hintBar.classList.remove("hidden");
    this.ui.hintBar.classList.remove("hidden");
    if (this.vrMenu) this.vrMenu.visible = false;
    if (this.vrEnding) this.vrEnding.visible = false;
    if (this.vrTraining) this.vrTraining.visible = false;
    this.startLoop();
    this.renderer.domElement.focus();
    this.lastAnimationTime = performance.now();
    this.animate(this.lastAnimationTime);
  }

  animate(timestamp) {
    if (this.state.mode === "menu") return;
    const delta = Math.min(0.05, (timestamp - this.lastAnimationTime) / 1000 || FIXED_DT);
    this.lastAnimationTime = timestamp;
    this.update(delta);
    this.render();
    if (this.state.mode !== "menu") this.renderer.setAnimationLoop((time) => this.animate(time));
  }

  returnToMenu() {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.state.mode = "menu";
    this.state.completedRun = false;
    this.ui.ending.classList.add("hidden");
    this.ui.newGameChoice.classList.add("hidden");
    this.ui.menu.classList.remove("hidden");
    this.ui.hud.classList.add("hidden");
    this.ui.hintBar.classList.add("hidden");
    this.ui.training.classList.add("hidden");
    this.ui.jumpscareOverlay.classList.add("hidden");
    if (this.vrMenu) this.vrMenu.visible = true;
    if (this.vrEnding) this.vrEnding.visible = false;
    if (this.vrTraining) this.vrTraining.visible = false;
    this.refreshSaveUI();
    this.render();
  }

  buildScene() {
    const ambient = new THREE.HemisphereLight("#b9d0da", "#1d1816", 1.0);
    this.scene.add(ambient);
    this.corridor.ambientLight = ambient;

    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.2, 64),
      createWallMaterial("#7d6959", "floor", { x: 2.4, y: 8 }),
    );
    floor.position.set(0, -0.1, -6);
    floor.receiveShadow = true;
    this.scene.add(floor);

    const ceiling = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.18, 64),
      createWallMaterial("#c0b7ac", "ceiling", { x: 2, y: 7 }),
    );
    ceiling.position.set(0, this.corridor.height, -6);
    this.scene.add(ceiling);

    const leftWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, this.corridor.height, 64),
      createWallMaterial("#bda995", "wall", { x: 1, y: 7 }),
    );
    leftWall.position.set(-this.corridor.width / 2, this.corridor.height / 2, -6);
    this.scene.add(leftWall);

    const rightWall = leftWall.clone();
    rightWall.position.x = this.corridor.width / 2;
    this.scene.add(rightWall);

    const skirtingMaterial = createWallMaterial("#2a201b", "trim", { x: 1, y: 12 });
    const leftSkirting = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.35, 64), skirtingMaterial);
    leftSkirting.position.set(-this.corridor.width / 2 + 0.12, 0.16, -6);
    const rightSkirting = leftSkirting.clone();
    rightSkirting.position.x = this.corridor.width / 2 - 0.12;
    this.scene.add(leftSkirting, rightSkirting);

    // Top moulding
    const topSkirtingMaterial = createWallMaterial("#2a201b", "trim", { x: 1, y: 12 });
    const leftTopMoulding = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 64), topSkirtingMaterial);
    leftTopMoulding.position.set(-this.corridor.width / 2 + 0.12, this.corridor.height - 0.1, -6);
    const rightTopMoulding = leftTopMoulding.clone();
    rightTopMoulding.position.x = this.corridor.width / 2 - 0.12;
    this.scene.add(leftTopMoulding, rightTopMoulding);

    [floor, ceiling, leftWall, rightWall, leftSkirting, rightSkirting, leftTopMoulding, rightTopMoulding].forEach(setBaseTransform);
    this.corridor.corridorShell.floor = floor;
    this.corridor.corridorShell.ceiling = ceiling;
    this.corridor.corridorShell.leftWall = leftWall;
    this.corridor.corridorShell.rightWall = rightWall;
    this.corridor.corridorShell.leftSkirting = leftSkirting;
    this.corridor.corridorShell.rightSkirting = rightSkirting;
    this.corridor.corridorShell.leftTopMoulding = leftTopMoulding;
    this.corridor.corridorShell.rightTopMoulding = rightTopMoulding;

    const doorFrameMaterial = createWallMaterial("#221814", "trim", { x: 1, y: 2 });

    const backDoor = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 2.75, 0.18),
      createWallMaterial("#8a6550", "door", { x: 1, y: 1 }),
    );
    backDoor.position.set(0, 1.375, -this.corridor.length + 1.25);
    this.scene.add(backDoor);
    setBaseTransform(backDoor);
    this.corridor.exitDoor = backDoor;

    // Exit Door Frame
    const exitFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.8, 0.25), doorFrameMaterial);
    exitFrameL.position.set(-1.125, 1.4, -this.corridor.length + 1.25);
    const exitFrameR = exitFrameL.clone();
    exitFrameR.position.x = 1.125;
    const exitFrameT = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.15, 0.25), doorFrameMaterial);
    exitFrameT.position.set(0, 2.875, -this.corridor.length + 1.25);
    this.scene.add(exitFrameL, exitFrameR, exitFrameT);
    this.corridor.corridorShell.exitFrames = [exitFrameL, exitFrameR, exitFrameT];

    const exitWall = new THREE.Mesh(
      new THREE.BoxGeometry(this.corridor.width - 0.16, this.corridor.height, 0.18),
      createWallMaterial("#af9d8d", "wall", { x: 1, y: 1 }),
    );
    exitWall.position.set(0, this.corridor.height / 2, -this.corridor.length + 1.02);
    this.scene.add(exitWall);
    setBaseTransform(exitWall);
    this.corridor.corridorShell.exitWall = exitWall;

    const entryDoor = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 2.75, 0.18),
      createWallMaterial("#8a6550", "door", { x: 1, y: 1 }),
    );
    entryDoor.position.set(0, 1.375, this.corridor.startDecisionZ);
    this.scene.add(entryDoor);
    setBaseTransform(entryDoor);
    this.corridor.entryDoor = entryDoor;

    // Entry Door Frame
    const entryFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.8, 0.25), doorFrameMaterial);
    entryFrameL.position.set(-1.125, 1.4, this.corridor.startDecisionZ);
    const entryFrameR = entryFrameL.clone();
    entryFrameR.position.x = 1.125;
    const entryFrameT = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.15, 0.25), doorFrameMaterial);
    entryFrameT.position.set(0, 2.875, this.corridor.startDecisionZ);
    this.scene.add(entryFrameL, entryFrameR, entryFrameT);
    this.corridor.corridorShell.entryFrames = [entryFrameL, entryFrameR, entryFrameT];

    const entryWall = new THREE.Mesh(
      new THREE.BoxGeometry(this.corridor.width - 0.16, this.corridor.height, 0.18),
      createWallMaterial("#af9d8d", "wall", { x: 1, y: 1 }),
    );
    entryWall.position.set(0, this.corridor.height / 2, this.corridor.startDecisionZ + 0.18);
    this.scene.add(entryWall);
    setBaseTransform(entryWall);
    this.corridor.corridorShell.entryWall = entryWall;

    const exitSign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.35, 0.58),
      new THREE.MeshStandardMaterial({
        map: makeDecisionSignTexture("NO ANOMALY", "#88a8a9"),
        roughness: 0.9,
        metalness: 0.05,
        emissive: "#203136",
        emissiveIntensity: 0.22,
      }),
    );
    exitSign.position.set(0, 2.96, -this.corridor.length + 1.39);
    this.scene.add(exitSign);
    setBaseTransform(exitSign);
    this.corridor.corridorShell.exitSign = exitSign;

    const entrySign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.58),
      new THREE.MeshStandardMaterial({
        map: makeDecisionSignTexture("ANOMALY", "#c76f38"),
        roughness: 0.9,
        metalness: 0.05,
        emissive: "#3a1f15",
        emissiveIntensity: 0.24,
      }),
    );
    entrySign.rotation.y = Math.PI;
    entrySign.position.set(0, 2.78, this.corridor.startDecisionZ - 0.17);
    this.scene.add(entrySign);
    setBaseTransform(entrySign);
    this.corridor.corridorShell.entrySign = entrySign;

    for (let i = 0; i < 5; i += 1) {
      const light = new THREE.PointLight("#f5dcb2", 0.95, 18, 2);
      light.position.set(0, this.corridor.height - 0.22, 5 - i * 6.2);
      light.castShadow = true;
      light.shadow.mapSize.set(512, 512);
      light.shadow.bias = 0.0001;
      light.intensity = 1.2;
      setBaseTransform(light);
      this.corridor.lightRig.push(light);
      this.scene.add(light);
    }

    const endGlow = new THREE.PointLight("#88a3bf", 0.18, 12);
    endGlow.position.set(0, 1.8, -this.corridor.length + 2);
    this.scene.add(endGlow);
    setBaseTransform(endGlow);
    this.corridor.endGlow = endGlow;

    const flashlightTarget = new THREE.Object3D();
    flashlightTarget.position.set(0, -0.12, -6);
    this.camera.add(flashlightTarget);
    const flashlight = new THREE.SpotLight("#f7f0d8", 0, 24, Math.PI / 5.8, 0.36, 1.15);
    flashlight.position.set(0, -0.03, 0.12);
    flashlight.castShadow = false;
    flashlight.target = flashlightTarget;
    this.camera.add(flashlight);
    const flashlightFill = new THREE.PointLight("#b8cbe8", 0, 5.5, 2.4);
    flashlightFill.position.set(0, 0.02, -0.18);
    this.camera.add(flashlightFill);
    this.corridor.flashlight = flashlight;
    this.corridor.flashlightFill = flashlightFill;
    this.corridor.flashlightTarget = flashlightTarget;

    this.updateSceneBounds();
  }

  updateSceneBounds() {
    if (!this.corridor.lightRig.length) return;
    const lightSpacing = Math.max(4.4, (this.corridor.length - 6) / Math.max(1, this.corridor.lightRig.length - 1));
    this.corridor.lightRig.forEach((light, index) => {
      light.position.z = 5 - index * lightSpacing;
      light.userData.basePosition = light.position.clone();
    });
    if (this.corridor.exitDoor) {
      this.corridor.exitDoor.position.z = -this.corridor.length + 1.25;
      this.corridor.exitDoor.userData.basePosition = this.corridor.exitDoor.position.clone();
    }
    if (this.corridor.corridorShell.exitFrames) {
      this.corridor.corridorShell.exitFrames[0].position.z = -this.corridor.length + 1.25;
      this.corridor.corridorShell.exitFrames[1].position.z = -this.corridor.length + 1.25;
      this.corridor.corridorShell.exitFrames[2].position.z = -this.corridor.length + 1.25;
      this.corridor.corridorShell.exitFrames.forEach(f => f.userData.basePosition = f.position.clone());
    }
    if (this.corridor.corridorShell.exitWall) {
      this.corridor.corridorShell.exitWall.position.z = -this.corridor.length + 1.02;
      this.corridor.corridorShell.exitWall.userData.basePosition = this.corridor.corridorShell.exitWall.position.clone();
    }
    if (this.corridor.corridorShell.exitSign) {
      this.corridor.corridorShell.exitSign.position.z = -this.corridor.length + 1.39;
      this.corridor.corridorShell.exitSign.position.y = 2.96;
      this.corridor.corridorShell.exitSign.userData.basePosition = this.corridor.corridorShell.exitSign.position.clone();
    }
    if (this.corridor.entryDoor) {
      this.corridor.entryDoor.position.z = this.corridor.startDecisionZ;
      this.corridor.entryDoor.userData.basePosition = this.corridor.entryDoor.position.clone();
    }
    if (this.corridor.corridorShell.entryFrames) {
      this.corridor.corridorShell.entryFrames[0].position.z = this.corridor.startDecisionZ;
      this.corridor.corridorShell.entryFrames[1].position.z = this.corridor.startDecisionZ;
      this.corridor.corridorShell.entryFrames[2].position.z = this.corridor.startDecisionZ;
      this.corridor.corridorShell.entryFrames.forEach(f => f.userData.basePosition = f.position.clone());
    }
    if (this.corridor.corridorShell.entryWall) {
      this.corridor.corridorShell.entryWall.position.z = this.corridor.startDecisionZ + 0.18;
      this.corridor.corridorShell.entryWall.userData.basePosition = this.corridor.corridorShell.entryWall.position.clone();
    }
    if (this.corridor.corridorShell.entrySign) {
      this.corridor.corridorShell.entrySign.position.z = this.corridor.startDecisionZ - 0.17;
      this.corridor.corridorShell.entrySign.userData.basePosition = this.corridor.corridorShell.entrySign.position.clone();
    }
    if (this.corridor.endGlow) {
      this.corridor.endGlow.position.z = -this.corridor.length + 2;
      this.corridor.endGlow.userData.basePosition = this.corridor.endGlow.position.clone();
    }
  }

  setCorridorVisualLengthFactor(factor = 1) {
    const anchorZ = this.corridor.playerStartZ - 0.6;
    const warpObject = (object, scaleZ = false) => {
      if (!object?.userData?.basePosition) return;
      const basePosition = object.userData.basePosition;
      const deltaFromAnchor = basePosition.z - anchorZ;
      object.position.z = anchorZ + deltaFromAnchor * factor;
      if (scaleZ && object.userData.baseScale) {
        object.scale.z = object.userData.baseScale.z * factor;
        object.position.z = anchorZ + (basePosition.z - anchorZ) * factor - ((64 * (factor - 1)) / 2);
      }
    };

    [
      this.corridor.corridorShell.floor,
      this.corridor.corridorShell.ceiling,
      this.corridor.corridorShell.leftWall,
      this.corridor.corridorShell.rightWall,
      this.corridor.corridorShell.leftSkirting,
      this.corridor.corridorShell.rightSkirting,
      this.corridor.corridorShell.leftTopMoulding,
      this.corridor.corridorShell.rightTopMoulding,
    ].forEach((object) => warpObject(object, true));

    this.corridor.props.forEach((prop) => {
      const state = this.corridor.propState.get(prop.userData.id);
      if (!state) return;
      prop.position.z = state.position.z < anchorZ ? anchorZ + (state.position.z - anchorZ) * factor : state.position.z;
    });

    this.corridor.lightRig.forEach((light) => warpObject(light, false));
    warpObject(this.corridor.exitDoor, false);
    warpObject(this.corridor.corridorShell.exitWall, false);
    warpObject(this.corridor.corridorShell.exitSign, false);
    warpObject(this.corridor.endGlow, false);
  }

  generateBaseLayout() {
    this.corridor.propDefinitions = [];
    {
      const rng = createSeededRandom(this.corridor.baseSeed);
      const propDefinitions = [];
      const sectionSpacing = this.corridor.length / Math.max(1, this.corridor.sections);
      const startZ = this.corridor.playerStartZ - 2.8;
      const addProp = (type, x, y, z, rotationY = 0, scale = 1, zone = "floor") => {
        const id = `${type}-${propDefinitions.length}`;
        propDefinitions.push({
          id,
          type,
          x,
          y,
          z,
          rotationY,
          scale,
          zone,
          variationSeed: Math.floor(rng() * 100000),
        });
      };

      for (let section = 0; section < this.corridor.sections; section += 1) {
        const zCenter = startZ - section * sectionSpacing;
        const leftDoorZ = zCenter - 0.9;
        const rightDoorZ = zCenter + 0.9;
        addProp("door", -this.corridor.width / 2 + 0.02, 0, leftDoorZ, Math.PI / 2, 1, "door");
        addProp("door", this.corridor.width / 2 - 0.02, 0, rightDoorZ, -Math.PI / 2, 1, "door");
        addProp("mat", -this.corridor.width / 2 + 0.7, 0.01, leftDoorZ, Math.PI / 2, 1, "floor");
        addProp("mat", this.corridor.width / 2 - 0.7, 0.01, rightDoorZ, -Math.PI / 2, 1, "floor");

        addProp(section % 2 === 0 ? "poster" : "painting", -this.corridor.width / 2 + 0.04, 1.5, zCenter + 0.55, Math.PI / 2, 1, "wall");
        addProp(section % 2 === 0 ? "bulletinBoard" : "mirror", this.corridor.width / 2 - 0.04, 1.4, zCenter - 0.55, -Math.PI / 2, 1, "wall");
        if (section % 3 === 2 || (this.state.difficulty !== "focused" && section === this.corridor.sections - 1)) {
          const windowOnLeftWall = section % 2 === 0;
          addProp(
            "window",
            windowOnLeftWall ? -this.corridor.width / 2 + 0.04 : this.corridor.width / 2 - 0.04,
            1.42,
            zCenter + 1.72,
            windowOnLeftWall ? Math.PI / 2 : -Math.PI / 2,
            1,
            "wall",
          );
        }
        if (
          (this.state.difficulty === "focused" && section === 1) ||
          (this.state.difficulty === "balanced" && section % 2 === 1) ||
          (this.state.difficulty === "dense" && section % 2 === 0)
        ) {
          addProp("clock", -this.corridor.width / 2 + 0.08, 2.32, zCenter + 1.28, Math.PI / 2, 1, "wall");
        }
        const cameraOnLeftWall = section % 2 === 0;
        const cameraX = cameraOnLeftWall ? -this.corridor.width / 2 + 0.08 : this.corridor.width / 2 - 0.08;
        const cameraZ = cameraOnLeftWall ? zCenter + 0.3 : zCenter - 0.3;
        const cameraRotation = cameraOnLeftWall ? Math.PI / 2 : -Math.PI / 2;
        addProp("camera", cameraX, 2.72, cameraZ, cameraRotation, 1, "wall");

        addProp("vent", 0, this.corridor.height - 0.06, zCenter - 0.15, 0, 1, "ceiling");
        addProp("light", 0, this.corridor.height - 0.01, zCenter + 1.55, 0, 1, "ceiling");

        addProp("stain", rng() < 0.5 ? -1.5 : 1.5, 0.02, zCenter + 0.18, 0, 1, "floor");
        const seatingType = section % 2 === 0 ? "chair" : "bench";
        const seatOnRightWall = section % 3 === 1;
        const seatX = seatOnRightWall ? this.corridor.width / 2 - 0.72 : -this.corridor.width / 2 + 0.72;
        const seatZ = seatOnRightWall ? zCenter - 0.55 : zCenter + 0.55;
        const seatRotation = seatOnRightWall ? -Math.PI / 2 : Math.PI / 2;
        addProp(seatingType, seatX, 0, seatZ, seatRotation, 1, "floor");
        const cornerOnRightWall = !seatOnRightWall;
        const cornerX = cornerOnRightWall ? this.corridor.width / 2 - 0.72 : -this.corridor.width / 2 + 0.72;
        const cornerZ = cornerOnRightWall ? zCenter + 0.22 : zCenter - 0.22;
        addProp(section % 2 === 0 ? "plant" : "trashCan", cornerX, 0, cornerZ, 0, 1, "corner");
        addProp(section % 3 === 0 ? "cleaningCart" : "boxStack", this.corridor.width / 2 - 0.82, 0, zCenter + 1.72, Math.PI / 2, 1, "floor");
        addProp(section % 3 === 0 ? "mailbox" : "elevatorPanel", -this.corridor.width / 2 + 0.08, 1.18, zCenter + 1.88, Math.PI / 2, 1, "wall");
        addProp("extinguisher", -this.corridor.width / 2 + 0.08, 0.48, zCenter + 1.45, Math.PI / 2, 1, "wall");
        addProp("alarmBox", this.corridor.width / 2 - 0.08, 1.26, zCenter - 1.55, -Math.PI / 2, 1, "wall");
        if (section % 2 === 0) {
          addProp("coatRack", this.corridor.width / 2 - 0.68, 0, zCenter + 0.96, -Math.PI / 2, 1, "floor");
        } else {
          addProp("shoeRack", -this.corridor.width / 2 + 0.68, 0, zCenter - 0.96, Math.PI / 2, 1, "floor");
        }
        if (section === Math.floor(this.corridor.sections / 2) || (this.state.difficulty === "dense" && section % 2 === 0)) {
          addProp("vendingMachine", this.corridor.width / 2 - 0.64, 0, zCenter - 2.05, -Math.PI / 2, 1, "floor");
        }
      }
      this.corridor.propDefinitions = propDefinitions;
    }

    this.clearCorridorProps();
    const optionalTypes = new Set([
      "extinguisher",
      "alarmBox",
      "vent",
      "stain",
      "plant",
      "trashCan",
      "cleaningCart",
      "boxStack",
      "mailbox",
      "elevatorPanel",
      "camera",
      "alarmBox",
      "coatRack",
      "shoeRack",
      "vendingMachine",
    ]);
    const preset = DIFFICULTY_PRESETS[this.state.difficulty];
    const keepSeed = createSeededRandom(this.corridor.baseSeed + this.state.difficulty.length * 101);
    const activeDefinitions = this.corridor.propDefinitions.filter((definition, index) => {
      if (!optionalTypes.has(definition.type)) return true;
      const localRandom = createSeededRandom(definition.variationSeed + index * 17 + Math.floor(keepSeed() * 1000));
      return localRandom() < preset.density;
    });

    activeDefinitions.forEach((definition) => {
      const prop = this.propLibrary.createProp(definition);
      prop.position.set(definition.x, definition.y, definition.z);
      prop.rotation.y = definition.rotationY;
      this.applyMountOffset(prop, definition);
      prop.scale.setScalar(definition.scale);
      if (definition.type === "door" && prop.userData.doorNodes && prop.userData.doorDefault) {
        const knobSide = definition.rotationY < 0 ? -1 : 1;
        prop.userData.doorNodes.knob.position.x = 0.36 * knobSide;
        prop.userData.doorDefault.knobPosition = prop.userData.doorNodes.knob.position.clone();
      }
      prop.traverse((node) => {
        if (node.isMesh) {
          node.castShadow = definition.zone !== "ceiling";
          node.receiveShadow = definition.zone !== "ceiling";
        }
      });
      prop.userData.id = definition.id;
      prop.userData.definition = definition;
      this.corridor.props.push(prop);
      this.corridor.propState.set(definition.id, {
        type: definition.type,
        position: prop.position.clone(),
        rotation: prop.rotation.clone(),
        rotationY: prop.rotation.y,
        scale: definition.scale,
        materialState: "normal",
        lightState: "normal",
      });
      if (definition.type === "poster" || definition.type === "painting") this.corridor.posters.push(prop);
      if (definition.type === "mirror") {
        this.corridor.mirrors.push(prop);
        this.ensureMirrorReflection(prop);
      }
      if (definition.type === "clock") this.corridor.clocks.push(prop);
      if (definition.type === "door") {
        this.corridor.doors.push(prop);
        this.attachDoorVoid(prop);
      }
      this.scene.add(prop);
    });
  }

  applyMountOffset(prop, definition) {
    const mountedOffsets = {
      poster: 0.11,
      painting: 0.11,
      bulletinBoard: 0.12,
      mirror: 0.11,
      sign: 0.08,
      alarmBox: 0.08,
      elevatorPanel: 0.08,
      mailbox: 0.12,
      window: 0.1,
      extinguisher: 0.09,
      camera: 0.09,
      clock: 0.08,
      door: 0.11,
    };
    const offset = mountedOffsets[definition.type];
    if (!offset) return;
    const normal = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), definition.rotationY);
    prop.position.addScaledVector(normal, offset);
  }

  clearCorridorProps() {
    this.corridor.props.forEach((prop) => this.scene.remove(prop));
    this.corridor.props = [];
    this.corridor.propState.clear();
    this.corridor.changedProps.clear();
    this.corridor.posters = [];
    this.corridor.mirrors = [];
    this.corridor.clocks = [];
    this.corridor.doors = [];
  }

  resetPlayer() {
    this.player.position.set(0, 1.66, this.corridor.playerStartZ);
    this.player.velocity.set(0, 0, 0);
    this.player.yaw = 0;
    this.player.pitch = 0;
    this.player.previousYaw = this.player.yaw;
  }

  getCurrentPhase() {
    if (this.state.useLearnedStart && this.fearModel.trained) {
      if (this.state.loop <= PHASE_CONFIG.finalLoop) return "adaptive";
      return "finale";
    }
    if (this.state.loop <= PHASE_CONFIG.observationLoops) return "observation";
    if (!this.fearModel.trained) return "training";
    if (this.state.loop <= PHASE_CONFIG.finalLoop) return "adaptive";
    return "finale";
  }

  startLoop() {
    this.state.phase = this.getCurrentPhase();
    this.state.loopTime = 0;
    const preset = DIFFICULTY_PRESETS[this.state.difficulty];
    this.state.goalText =
      this.state.phase === "adaptive"
        ? "Go through the far exit if the hall is clear. If something is wrong, turn around and go back through the entrance."
        : "Go through the far exit if the hall is normal, or turn around and return to the entrance if you find an anomaly.";
    if (this.state.phase === "training") {
      this.state.directorLine = this.composeDirectorLine("training");
      this.beginTraining();
      return;
    }
    if (this.state.phase === "finale") {
      this.state.goalText = "Final profile corridor. The strongest triggers now overlap.";
    }

    const loopRng = createSeededRandom(this.corridor.baseSeed + this.state.loop * 91 + this.state.attemptSerial * 131);
    const trustDirective = this.trustPatternSystem.planLoop(this.state.loop, this.state.phase, loopRng, {
      consecutiveNormalLoops: this.state.consecutiveNormalLoops,
      consecutiveAnomalyLoops: this.state.consecutiveAnomalyLoops,
      failedAttemptsOnLoop: this.state.failedAttemptsOnLoop,
    });
    let anomalyPresent =
      this.state.phase === "finale"
        ? true
        : this.state.loop === 1
          ? false
          : this.state.loop <= PHASE_CONFIG.observationLoops
            ? loopRng() < preset.observationAnomalyChance
            : loopRng() < preset.adaptiveAnomalyChance;
    if (trustDirective.forceAnomaly === true) {
      anomalyPresent = true;
    }
    if (trustDirective.forceAnomaly === false) {
      anomalyPresent = false;
    }
    if (!anomalyPresent && this.state.consecutiveNormalLoops >= MAX_CONSECUTIVE_NORMAL_LOOPS) {
      anomalyPresent = true;
    }
    if (this.state.phase !== "finale" && anomalyPresent && this.state.consecutiveAnomalyLoops >= MAX_CONSECUTIVE_ANOMALY_LOOPS) {
      anomalyPresent = false;
    }
    let anomaly = null;
    let supportAnomalies = [];
    if (anomalyPresent) {
      if (this.state.phase === "observation") {
        const pool = ANOMALY_LIBRARY.filter((candidate) => {
          if (candidate.id === this.state.anomaly?.id || this.state.recentAnomalyIds.includes(candidate.id)) return false;
          if (trustDirective.preferredIds?.length && !trustDirective.preferredIds.includes(candidate.id)) return false;
          if (trustDirective.preferredFamilies?.length && !trustDirective.preferredFamilies.includes(candidate.family)) return false;
          return true;
        });
        const readablePool = (pool.length ? pool : ANOMALY_LIBRARY).filter(
          (candidate) => !trustDirective.readableOnly || candidate.family !== "entity",
        );
        const observationPool = readablePool.length ? readablePool : pool.length ? pool : ANOMALY_LIBRARY;
        anomaly = {
          ...observationPool[Math.floor(loopRng() * observationPool.length)],
          visibility: trustDirective.readableOnly
            ? "readable"
            : loopRng() < 0.28
              ? "subtle"
              : this.state.loop >= 14
                ? "aggressive"
                : "readable",
          hidden: Boolean(trustDirective.hidden),
          decoy: Boolean(trustDirective.useDecoy),
          escalationLevel: 0,
          jumpscare: this.state.loop > 10 && loopRng() < 0.12,
          freezeOnReveal: this.state.loop > 12 && loopRng() < 0.08,
        };
        if (trustDirective.note === "entity-learning" && anomaly.family === "entity") {
          const supportId =
            anomaly.id === "angel-statue"
              ? "light-flicker"
              : anomaly.id === "turnaround-apparition"
                ? "whisper-behind"
                : anomaly.id === "ceiling-crawler"
                  ? "light-flicker"
                  : "footsteps-behind";
          const supportCandidate = ANOMALY_LIBRARY.find((candidate) => candidate.id === supportId);
          if (supportCandidate) {
            supportAnomalies = [
              {
                ...supportCandidate,
                visibility: anomaly.visibility === "aggressive" ? "aggressive" : "subtle",
                hidden: false,
                decoy: false,
                support: true,
              },
            ];
          }
        }
      } else {
        const plan = this.horrorDirector.composeLoopPlan(this.state.loop, loopRng, trustDirective);
        anomaly = plan.primary;
        supportAnomalies = plan.support;
      }
    }
    this.state.consecutiveNormalLoops = anomalyPresent ? 0 : this.state.consecutiveNormalLoops + 1;
    this.state.consecutiveAnomalyLoops = anomalyPresent ? this.state.consecutiveAnomalyLoops + 1 : 0;
    this.state.trustDirective = trustDirective;
    this.state.directorLine = this.composeDirectorLine(this.state.phase, trustDirective);
    if (anomaly) {
      this.state.recentAnomalyIds.push(anomaly.id);
      this.state.recentAnomalyIds = this.state.recentAnomalyIds.slice(-4);
    }

    this.applyLoopConfiguration({ anomalyPresent, anomaly, supportAnomalies, trustDirective });
    const analyzedAnomaly = anomaly
      ? {
        ...anomaly,
        tags: [...new Set([...(anomaly.tags ?? []), ...supportAnomalies.flatMap((entry) => entry.tags ?? [])])],
        label: supportAnomalies.length ? `${anomaly.label} + support pressure` : anomaly.label,
      }
      : null;
    this.behaviorAnalyzer.startLoop(this.state.loop, analyzedAnomaly);
    this.updateUI();
  }

  beginTraining() {
    this.state.mode = "training";
    this.state.trainingProgress = 0;
    this.state.trainingEpoch = 0;
    this.state.trainingLoss = null;
    this.ui.training.classList.remove("hidden");
    this.ui.goal.textContent = "Analyzing your reactions and training a local neural fear model.";
    if (!this.trainingTask) {
      this.trainingTask = this.fearModel
        .train(this.behaviorAnalyzer.dataset, ({ progress, epoch, loss }) => {
          this.state.trainingProgress = progress;
          this.state.trainingEpoch = epoch;
          this.state.trainingLoss = loss;
          this.ui.trainingFill.style.transform = `scaleX(${progress})`;
        })
        .then(() => this.finishTraining())
        .catch((error) => {
          console.error("Neural fear model training failed", error);
          this.finishTraining();
        });
    }
    this.updateUI();
  }

  finishTraining() {
    this.state.trainingProgress = 1;
    this.state.fearSummary = this.fearModel.summarize();
    this.ui.training.classList.add("hidden");
    this.ui.fearPanel.classList.remove("hidden");
    this.state.mode = "playing";
    this.state.phase = "adaptive";
    this.trainingTask = null;
    void this.saveLearnedProfile();
    this.startLoop();
  }

  applyLoopConfiguration({ anomalyPresent, anomaly, supportAnomalies = [], trustDirective = null }) {
    this.state.anomaly = anomaly;
    this.state.supportAnomalies = supportAnomalies;
    this.state.anomalyPresent = anomalyPresent;
    this.state.anomalyVisible = anomalyPresent && !anomaly?.hidden;
    this.state.trustDirective = trustDirective;
    this.state.lastOutcome = "Awaiting";
    this.restoreBaseCorridor();
    if (anomalyPresent && anomaly) {
      if (anomaly.decoy) this.applyDecoy();
      supportAnomalies.forEach((supportAnomaly) => this.applyAnomaly(supportAnomaly));
      this.applyAnomaly(anomaly);

      if (anomaly.id === "dont-look-entity") {
        this.state.goalText = "LOOK DOWN. DO NOT LOOK UP.";
        this.ui.goal.style.color = "#ff4444";
        this.ui.goal.style.animation = "pulse 1s infinite alternate";
      } else {
        this.ui.goal.style.color = "";
        this.ui.goal.style.animation = "";
      }
    } else if (this.state.phase === "adaptive" && trustDirective?.useDecoy) {
      this.applyDecoy();
      this.ui.goal.style.color = "";
      this.ui.goal.style.animation = "";
    } else {
      this.ui.goal.style.color = "";
      this.ui.goal.style.animation = "";
    }

    if (this.state.phase === "finale") {
      this.applyFinaleBlend();
    }
  }

  restoreBaseCorridor() {
    this.corridor.changedProps.clear();
    this.clearActiveAnomalyTarget();
    this.corridor.watcherPortrait = null;
    this.corridor.animatedDoor = null;
    this.clearDynamicEvents();
    this.corridor.reflectionHistory = [];
    if (this.corridor.audioHaunt?.anchor) {
      this.scene.remove(this.corridor.audioHaunt.anchor);
    }
    this.corridor.audioHaunt = null;
    if (this.corridor.mirrorHaunt?.overlay) {
      this.corridor.mirrorHaunt.target?.remove?.(this.corridor.mirrorHaunt.overlay);
    }
    this.corridor.mirrorHaunt = null;
    this.corridor.props.forEach((prop) => {
      const state = this.corridor.propState.get(prop.userData.id);
      prop.position.copy(state.position);
      prop.rotation.set(state.rotation?.x ?? 0, state.rotationY, state.rotation?.z ?? 0);
      prop.scale.setScalar(state.scale);
      prop.visible = true;
      if (prop.userData.watcherNodes) {
        prop.userData.watcherNodes.forEach((node) => prop.remove(node));
        prop.userData.watcherNodes = null;
      }
      prop.traverse((node) => {
        if (node.isMesh && node.material?.map && (prop.userData.definition.type === "poster" || prop.userData.definition.type === "painting")) {
          node.material.map = this.propLibrary.getPosterTexture(prop.userData.definition.variationSeed, "neutral");
          node.material.needsUpdate = true;
        }
        if (node.isMesh && prop.userData.definition.type === "mirror") {
          node.material.color?.set?.("#8fb0ba");
          node.material.emissive?.set?.("#172329");
          node.material.emissiveIntensity = 0.14;
          node.material.map = null;
          node.material.needsUpdate = true;
        }
      });
      if (prop.userData.definition.type === "window") {
        this.applyWindowState(prop, "normal");
      }
      if (prop.userData.definition.type === "bulletinBoard") {
        this.applyBulletinState(prop, "normal");
      }
      if (prop.userData.definition.type === "clock" && prop.userData.clockNodes && prop.userData.clockDefault) {
        const { face, hourPivot, minutePivot, center } = prop.userData.clockNodes;
        const defaults = prop.userData.clockDefault;
        hourPivot.rotation.z = defaults.hourRotationZ;
        minutePivot.rotation.z = defaults.minuteRotationZ;
        face.material.color.set(defaults.faceColor);
        face.material.emissive.set(defaults.faceEmissive);
        face.material.emissiveIntensity = defaults.faceEmissiveIntensity;
        center.material.color.set(defaults.centerColor);
      }
      if (prop.userData.definition.type === "door" && prop.userData.doorNodes && prop.userData.doorDefault) {
        prop.userData.doorNodes.knob.position.copy(prop.userData.doorDefault.knobPosition);
      }
      if (prop.userData.definition.type === "mirror" && prop.userData.mirrorNodes) {
        const { glass } = prop.userData.mirrorNodes;
        this.ensureMirrorReflection(prop);
        glass.material.needsUpdate = true;
      }
      if (prop.userData.definition.type === "door" && prop.userData.doorVoid) {
        prop.userData.doorVoid.position.copy(state.position);
        prop.userData.doorVoid.rotation.y = state.rotationY;
        prop.userData.doorVoid.visible = false;
      }
    });
    this.state.debugDoorsOpen = false;
    this.corridor.lightRig.forEach((light, index) => {
      light.intensity = index === 0 ? 1.25 : 1.1;
      light.color.set("#f5dcb2");
      light.position.z = 5 - index * 6.2;
    });
    [
      this.corridor.corridorShell.floor,
      this.corridor.corridorShell.ceiling,
      this.corridor.corridorShell.leftWall,
      this.corridor.corridorShell.rightWall,
      this.corridor.corridorShell.leftSkirting,
      this.corridor.corridorShell.rightSkirting,
      this.corridor.exitDoor,
      this.corridor.entryDoor,
      this.corridor.corridorShell.exitWall,
      this.corridor.corridorShell.entryWall,
      this.corridor.corridorShell.exitSign,
      this.corridor.corridorShell.entrySign,
      this.corridor.endGlow,
      ...this.corridor.lightRig,
    ].forEach((object) => {
      if (!object?.userData?.basePosition) return;
      object.position.copy(object.userData.basePosition);
      if (object.userData.baseScale) object.scale.copy(object.userData.baseScale);
    });
    if (this.corridor.ambientLight) {
      this.corridor.ambientLight.intensity = 1.0;
      this.corridor.ambientLight.color.set("#b9d0da");
      this.corridor.ambientLight.groundColor.set("#1d1816");
    }
    this.renderer.toneMappingExposure = 1.35;
    if (this.corridor.extraDoor) {
      this.scene.remove(this.corridor.extraDoor);
      this.corridor.extraDoor = null;
    }

    if (this.corridor.currentEntity) {
      this.scene.remove(this.corridor.currentEntity.group);
      this.corridor.currentEntity = null;
    }
    this.state.freezeTimer = 0;
    this.state.jumpscareTimer = 0;
    this.ui.jumpscareOverlay.classList.add("hidden");
    this.corridorLengthFactor = 1;
    this.setCorridorVisualLengthFactor(1);
    this.scene.fog.density = 0.035;

    this.corridor.halfwayTriggered = false;
    this.corridor.blackoutHalfwayActive = false;
    this.corridor.bloodHalfwayActive = false;
    this.corridor.shiftingPaintingTarget = null;
    this.corridor.shiftingPaintingTriggered = false;
    this.corridor.spFirstSeen = undefined;

    this.corridor.wallsCloseInActive = false;
    this.corridor.fakeExitActive = false;
    this.corridor.fakeExitTriggered = false;
    this.corridor.fakeExitFall = null;
    if (this.corridor.fakeExitClone) {
      this.scene.remove(this.corridor.fakeExitClone);
      this.corridor.fakeExitClone = null;
    }

    if (this.corridor.exitDoor) {
      const doorArt = this.corridor.exitDoor.children[1] || this.corridor.exitDoor.children[0];
      if (doorArt && doorArt.material) {
        doorArt.material.color.set("#ffffff");
        doorArt.material.needsUpdate = true;
      }
    }
  }

  toggleDebugReveal() {
    this.state.debugReveal = !this.state.debugReveal;
    this.refreshDebugHighlight();
    this.updateUI();
  }

  clearDebugHelper() {
    if (!this.corridor.debugHelper) return;
    this.scene.remove(this.corridor.debugHelper);
    this.corridor.debugHelper.geometry?.dispose?.();
    this.corridor.debugHelper.material?.dispose?.();
    this.corridor.debugHelper = null;
  }

  clearActiveAnomalyTarget() {
    this.corridor.activeAnomalyTarget = null;
    this.clearDebugHelper();
  }

  setActiveAnomalyTarget(target) {
    this.corridor.activeAnomalyTarget = target;
    this.refreshDebugHighlight();
  }

  refreshDebugHighlight() {
    this.clearDebugHelper();
    if (!this.state.debugReveal || !this.state.anomalyPresent) return;
    const target = this.corridor.activeAnomalyTarget;
    if (!target) return;
    let box = null;
    if (target.box) {
      box = target.box.clone();
    } else if (target.object3D) {
      box = new THREE.Box3().setFromObject(target.object3D);
      if (!Number.isFinite(box.min.x) || !Number.isFinite(box.max.x)) return;
      box.expandByScalar(0.05);
    }
    if (!box) return;
    const helper = new THREE.Box3Helper(box, 0x46ff7a);
    this.corridor.debugHelper = helper;
    this.scene.add(helper);
  }

  findPropByType(type) {
    return this.corridor.props.filter((prop) => prop.userData.definition.type === type);
  }

  pickPropInstance(type, rng = this.random) {
    const props = this.findPropByType(type);
    return props[Math.floor(rng() * props.length)] ?? null;
  }

  markChanged(prop) {
    if (prop) this.corridor.changedProps.add(prop.userData.id);
  }

  registerDynamicEvent(event) {
    if (!event) return;
    this.corridor.dynamicEvents.push(event);
  }

  clearDynamicEvents() {
    this.corridor.dynamicEvents.forEach((event) => {
      if (event.mesh) this.scene.remove(event.mesh);
      if (event.cleanup) event.cleanup();
    });
    this.corridor.dynamicEvents = [];
  }

  applyWindowState(target, variant = "normal") {
    const pane = target?.userData?.windowNodes?.pane;
    if (!pane) return;
    if (variant === "blackout") {
      pane.material.color.set("#040506");
      pane.material.emissive?.set?.("#010102");
      pane.material.opacity = 0.96;
    } else {
      pane.material.color.set("#556975");
      pane.material.emissive?.set?.("#000000");
      pane.material.opacity = 0.7;
    }
    pane.material.needsUpdate = true;
  }

  applyBulletinState(target, variant = "normal") {
    const board = target?.userData?.boardNodes?.board;
    if (!board) return;
    board.material.map = this.propLibrary.getBulletinTexture(target.userData.definition.variationSeed, variant);
    board.material.needsUpdate = true;
  }

  applyClockState(target, { mode = "wrong-time", rng = this.random, subtle = false } = {}) {
    const nodes = target?.userData?.clockNodes;
    if (!nodes) return;
    if (mode === "reverse") {
      nodes.face.material.color.set(subtle ? "#ddd8ca" : "#e1dad3");
      nodes.face.material.emissive.set(subtle ? "#2d2331" : "#4a103a");
      nodes.face.material.emissiveIntensity = subtle ? 0.2 : 0.34;
      nodes.center.material.color.set(subtle ? "#41363f" : "#6b284f");
      this.registerDynamicEvent({
        kind: "clock-reverse",
        target,
        speed: subtle ? 0.55 : 1.1,
      });
      return;
    }
    const wrongTimes = [
      { hour: Math.PI * 0.86, minute: Math.PI * 0.18 },
      { hour: -Math.PI * 0.55, minute: Math.PI * 0.94 },
      { hour: Math.PI * 0.48, minute: -Math.PI * 0.9 },
    ];
    const wrongTime = wrongTimes[Math.floor(rng() * wrongTimes.length)];
    nodes.hourPivot.rotation.z = wrongTime.hour + (subtle ? 0.12 : 0.24);
    nodes.minutePivot.rotation.z = wrongTime.minute - (subtle ? 0.16 : 0.34);
    nodes.face.material.color.set(subtle ? "#ddd8ca" : "#cfc7b6");
    nodes.face.material.emissive.set(subtle ? "#3a2d1e" : "#5c1618");
    nodes.face.material.emissiveIntensity = subtle ? 0.22 : 0.42;
    nodes.center.material.color.set(subtle ? "#4a231d" : "#7a0d13");
  }

  attachPropFollow(target, { aggressive = false, wallMounted = false, closeJumpscare = false } = {}) {
    if (!target) return;
    this.registerDynamicEvent({
      kind: "prop-follow",
      target,
      basePosition: target.position.clone(),
      speed: aggressive ? 2.1 : 1.25,
      range: wallMounted ? (aggressive ? 0.42 : 0.24) : aggressive ? 2.1 : 1.28,
      wallMounted,
      closeJumpscare,
      nextCueAt: this.state.loopTime + (aggressive ? 0.8 : 1.4),
    });
  }

  attachPropTilt(target, { aggressive = false } = {}) {
    if (!target) return;
    this.registerDynamicEvent({
      kind: "prop-tilt",
      target,
      baseRotationZ: target.rotation.z,
      baseRotationY: target.rotation.y,
      amplitude: aggressive ? 0.16 : 0.09,
      speed: aggressive ? 2.8 : 1.6,
    });
  }

  attachLightBuzz(aggressive = false) {
    const light = this.corridor.lightRig[Math.floor(this.random() * this.corridor.lightRig.length)];
    if (!light) return;
    this.registerDynamicEvent({
      kind: "light-buzz",
      light,
      phase: this.random() * Math.PI * 2,
      aggressive,
      nextCueAt: this.state.loopTime + 0.5,
    });
    const anchor = light.position.clone();
    const box = new THREE.Box3(
      anchor.clone().add(new THREE.Vector3(-0.6, -0.2, -0.3)),
      anchor.clone().add(new THREE.Vector3(0.6, 0.2, 0.3)),
    );
    this.setActiveAnomalyTarget({ label: "light-buzz", box });
  }

  attachDoorHandleTurn(target, aggressive = false) {
    const knob = target?.userData?.doorNodes?.knob;
    if (!target || !knob) return;
    this.registerDynamicEvent({
      kind: "door-handle-turn",
      target,
      knob,
      baseKnobPosition: knob.position.clone(),
      pulse: aggressive ? 6.4 : 4.2,
      amount: aggressive ? 0.08 : 0.045,
      nextCueAt: this.state.loopTime + 0.7,
    });
  }

  attachWindowFigure(target, aggressive = false) {
    const pane = target?.userData?.windowNodes?.pane;
    if (!target || !pane) return;
    const overlay = new THREE.Group();
    const silhouetteMaterial = new THREE.MeshStandardMaterial({
      color: "#050608",
      emissive: aggressive ? "#29090f" : "#0a0c10",
      emissiveIntensity: aggressive ? 0.4 : 0.16,
      transparent: true,
      opacity: aggressive ? 0.94 : 0.82,
    });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.42, 4, 10), silhouetteMaterial);
    torso.position.set(0, -0.06, 0.02);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 12), silhouetteMaterial);
    head.position.set(0, 0.26, 0.02);
    overlay.add(torso, head);
    overlay.position.set(0, 0, 0.035);
    target.add(overlay);
    this.registerDynamicEvent({
      kind: "window-figure",
      target,
      overlay,
      aggressive,
      nextCueAt: this.state.loopTime + (aggressive ? 0.9 : 1.5),
      cleanup: () => target.remove(overlay),
    });
  }

  attachDoorVoid(door) {
    if (!door || door.userData.doorVoid) return;
    const material = new THREE.MeshStandardMaterial({
      color: "#040506",
      emissive: "#020203",
      emissiveIntensity: 0.08,
      roughness: 1,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    const voidGroup = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 2.28), material);
    voidGroup.visible = false;
    this.scene.add(voidGroup);
    door.userData.doorVoid = voidGroup;
    this.updateDoorVoid(door, 0);
  }

  updateDoorVoid(door, swingAngle = 0) {
    const state = this.corridor.propState.get(door?.userData?.id);
    const voidGroup = door?.userData?.doorVoid;
    if (!state || !voidGroup) return;
    const doorwayNormal = new THREE.Vector3(0, 0, 1)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), state.rotationY)
      .multiplyScalar(0.08);
    voidGroup.position.copy(state.position).add(doorwayNormal);
    voidGroup.position.y += 1.14;
    voidGroup.rotation.set(0, state.rotationY, 0);
    voidGroup.visible = Math.abs(swingAngle) > 0.16;
  }

  setDoorSwing(target, swingAngle = 0) {
    const state = this.corridor.propState.get(target?.userData?.id);
    if (!target || !state) return;
    const side = state.position.x < 0 ? -1 : 1;
    const hingeLocal = new THREE.Vector3(side < 0 ? -0.55 : 0.55, 0, 0);
    const baseRotation = state.rotationY;
    const newRotation = baseRotation + swingAngle;
    const baseHingeWorld = hingeLocal.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), baseRotation).add(state.position);
    const rotatedCenter = hingeLocal.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), newRotation);
    target.position.copy(baseHingeWorld.sub(rotatedCenter));
    target.rotation.y = newRotation;
    this.updateDoorVoid(target, swingAngle);
  }

  attachDoorLeak(target, aggressive = false) {
    const state = this.corridor.propState.get(target?.userData?.id);
    if (!state) return;
    const material = new THREE.MeshStandardMaterial({
      color: aggressive ? "#f0c078" : "#e6c28f",
      emissive: aggressive ? "#ffae46" : "#c78536",
      emissiveIntensity: aggressive ? 1.2 : 0.72,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      roughness: 0.2,
      metalness: 0,
    });
    const leak = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.12), material);
    leak.rotation.x = -Math.PI / 2;
    const doorwayNormal = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), state.rotationY);
    leak.position.copy(state.position).addScaledVector(doorwayNormal, 0.28);
    leak.position.y = 0.03;
    this.scene.add(leak);
    this.registerDynamicEvent({
      kind: "door-light",
      target,
      mesh: leak,
      pulseSpeed: aggressive ? 4.4 : 2.2,
      pulseStrength: aggressive ? 0.42 : 0.22,
    });
  }

  attachDoorVoice(target, aggressive = false) {
    if (!target) return;
    const anchor =
      this.corridor.audioHaunt?.anchor ??
      new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.2, 0.45), new THREE.MeshBasicMaterial({ visible: false }));
    if (!anchor.parent) {
      this.scene.add(anchor);
    }
    const side = target.position.x < 0 ? -1 : 1;
    anchor.position.copy(target.position).add(new THREE.Vector3(side * -0.34, 1.1, 0));
    this.corridor.audioHaunt = {
      anchor,
      anchorMode: "door",
      targetDoor: target,
      nextCueAt: this.state.loopTime + 0.45,
      cueInterval: aggressive ? 0.95 : 1.45,
      soundProfile: aggressive ? "murmur" : Math.random() < 0.5 ? "murmur" : "whisper",
      hauntType: "door-voice",
    };
  }

  toggleDebugDoors() {
    this.state.debugDoorsOpen = !this.state.debugDoorsOpen;
    this.corridor.doors.forEach((door) => {
      const state = this.corridor.propState.get(door.userData.id);
      const side = state?.position.x < 0 ? -1 : 1;
      this.setDoorSwing(door, this.state.debugDoorsOpen ? (side < 0 ? -0.88 : 0.88) : 0);
    });
    this.updateUI();
  }

  isPropLookedAt(prop, threshold = 0.22) {
    const direction = prop.position.clone().sub(this.player.position);
    const angle = Math.atan2(direction.x, -direction.z);
    return Math.abs(angleDelta(angle, this.player.yaw)) < threshold;
  }

  attachWatcherPortrait(target, aggressive = false) {
    const pupils = [];
    const bases = [
      new THREE.Vector3(-0.13, 0.15, 0.08),
      new THREE.Vector3(0.13, 0.15, 0.08),
    ];
    const nodes = [];
    bases.forEach((base) => {
      const pupil = new THREE.Mesh(
        new THREE.SphereGeometry(0.035, 10, 10),
        new THREE.MeshStandardMaterial({
          color: aggressive ? "#140708" : "#121417",
          emissive: aggressive ? "#8e0f1a" : "#000000",
          emissiveIntensity: aggressive ? 0.9 : 0.16,
          roughness: 0.18,
          metalness: 0.02,
        }),
      );
      pupil.position.copy(base);
      target.add(pupil);
      pupils.push(pupil);
      nodes.push(pupil);
    });
    target.userData.watcherNodes = nodes;
    this.corridor.watcherPortrait = {
      target,
      pupils,
      bases,
      aggressive,
      originPosition: target.position.clone(),
      unseenTime: 0,
      nextWhisperAt: this.state.loopTime + 1.15,
    };
  }

  attachMirrorHaunt(target, variant = "smile", aggressive = false) {
    const nodes = target.userData.mirrorNodes;
    if (!nodes?.glass) return;
    const dynamicReflectionVariants = new Set(["delayed", "frozen", "mismatch"]);
    if (dynamicReflectionVariants.has(variant)) {
      this.ensureMirrorReflection(target);
    } else {
      nodes.glass.material.map = this.propLibrary.getMirrorTexture(target.userData.definition.variationSeed, variant);
      nodes.glass.material.color.set(variant === "void" ? "#07090c" : aggressive ? "#c8d5df" : "#a9bbc5");
      nodes.glass.material.emissive.set(variant === "void" ? "#020203" : aggressive ? "#3a1221" : "#1c2832");
      nodes.glass.material.emissiveIntensity = aggressive ? 0.32 : 0.18;
      nodes.glass.material.needsUpdate = true;
    }

    let overlay = null;
    if (variant === "entity") {
      overlay = new THREE.Group();
      const silhouetteMaterial = new THREE.MeshStandardMaterial({
        color: "#07090b",
        emissive: "#16070a",
        emissiveIntensity: aggressive ? 0.34 : 0.18,
        roughness: 0.8,
        metalness: 0.02,
        transparent: true,
        opacity: 0.92,
      });
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.34, 4, 8), silhouetteMaterial);
      torso.position.set(0, -0.04, 0.075);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), silhouetteMaterial);
      head.position.set(0, 0.26, 0.075);
      overlay.add(torso, head);
    }
    if (overlay) {
      overlay.position.set(0, -0.04, 0.05);
      target.add(overlay);
    }
    this.corridor.mirrorHaunt = {
      target,
      variant,
      overlay,
      aggressive,
      driftSeed: target.userData.definition.variationSeed % 13,
      nextCueAt: this.state.loopTime + (aggressive ? 0.9 : 1.6),
      frozenPose:
        variant === "frozen"
          ? {
            position: this.player.position.clone(),
            yaw: this.player.yaw,
          }
          : null,
    };
  }

  ensureMirrorReflection(target) {
    const nodes = target.userData.mirrorNodes;
    if (!nodes?.glass) return;
    if (!target.userData.mirrorReflection) {
      target.userData.mirrorReflection = createMirrorReflectionBundle();
    }
    const { texture } = target.userData.mirrorReflection;
    nodes.glass.material.map = texture;
    nodes.glass.material.color.set("#d8e4ea");
    nodes.glass.material.emissive.set("#172c33");
    nodes.glass.material.emissiveIntensity = 0.18;
    nodes.glass.material.needsUpdate = true;
  }

  drawMirrorReflection(target, poseOverride = null, style = {}) {
    const nodes = target.userData.mirrorNodes;
    const reflection = target.userData.mirrorReflection;
    if (!nodes?.glass || !reflection) return;
    const { canvas, ctx, texture } = reflection;
    const sourcePosition = poseOverride?.position?.clone?.() ?? this.player.position.clone();
    const sourceYaw = poseOverride?.yaw ?? this.player.yaw;
    const localPlayer = target.worldToLocal(sourcePosition);
    const centerX = canvas.width / 2 + clamp(localPlayer.x * 72, -58, 58);
    const headY = 144 + clamp((localPlayer.y - 1.66) * -80, -18, 18);
    const shoulderTilt = clamp(angleDelta(sourceYaw, target.rotation.y + Math.PI / 2) * 0.28, -0.3, 0.3);
    const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
    bg.addColorStop(0, "#8da9b2");
    bg.addColorStop(0.45, "#425a64");
    bg.addColorStop(1, "#11181c");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i += 1) {
      const y = 28 + i * 42;
      ctx.beginPath();
      ctx.moveTo(18, y);
      ctx.lineTo(canvas.width - 18, y + Math.sin(this.state.loopTime * 0.8 + i) * 6);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(16, 21, 25, 0.84)";
    ctx.beginPath();
    ctx.ellipse(centerX, headY + 78, 44, 120, shoulderTilt, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = style.faceColor ?? "#d8ddd8";
    ctx.beginPath();
    ctx.ellipse(centerX, headY, 34, 48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = style.featureColor ?? "#262628";
    if (style.lookAway) {
      ctx.beginPath();
      ctx.arc(centerX + 18, headY - 8, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = style.featureColor ?? "#262628";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(centerX + 14, headY + 12);
      ctx.lineTo(centerX + 34, headY + 18);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(centerX - 12, headY - 6, 4.8, 0, Math.PI * 2);
      ctx.arc(centerX + 12, headY - 6, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = style.mouthColor ?? "#262628";
      ctx.lineWidth = style.mouthWidth ?? 4;
      ctx.beginPath();
      ctx.arc(centerX, headY + 16, 18, 0.14, Math.PI - 0.14, false);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fillRect(24, 24, 18, canvas.height - 48);
    texture.needsUpdate = true;
  }

  triggerJumpscare(mode = "entity") {
    // --- PHASE 3: Fake Crash Scare ---
    const distortionFear = this.fearModel.profile["distortion"] || 0;
    if (this.state.phase === "adaptive" && distortionFear > 0.8 && Math.random() < 0.25) {
      this.state.freezeTimer = 3.5; // Freeze game for a long time
      this.ui.fakeCrash.classList.remove("hidden");

      // Stop rendering/updating normally to simulate crash
      this.state.mode = "crashed";

      this.audio.trigger("buzz", this.camera.getWorldPosition(new THREE.Vector3()), 1.0); // Harsh noise

      setTimeout(() => {
        this.ui.fakeCrash.classList.add("hidden");
        this.state.mode = "playing";
        this.resolveDecision(false); // Force back to start, simulating a silent reset
      }, 3000);

      this.horrorDirector.noteJumpscare(this.state.loop);
      return;
    }

    this.state.jumpscareTimer = mode === "full" ? 0.6 : mode === "burst" ? 0.42 : 0.36;
    this.state.jumpscareMode = mode;
    this.state.freezeTimer = Math.max(this.state.freezeTimer, mode === "full" ? 1.1 : 0.72);
    this.ui.jumpscareOverlay.classList.remove("hidden");
    this.ui.jumpscareOverlay.dataset.mode = mode;

    if (mode === "full") {
      this.audio.trigger("shriek", this.camera.getWorldPosition(new THREE.Vector3()));
    } else if (mode === "burst" || mode === "entity") {
      this.audio.trigger("sting", this.camera.getWorldPosition(new THREE.Vector3()));
    }

    this.horrorDirector.noteJumpscare(this.state.loop);
  }

  applyAnomaly(anomaly) {
    const rng = createSeededRandom(this.corridor.baseSeed + this.state.loop * 19 + anomaly.id.length);
    switch (anomaly.id) {
      case "poster-face": {
        const target = this.pickPropInstance("poster", rng) ?? this.pickPropInstance("painting", rng);
        if (target) {
          const art = target.userData.artNodes?.art ?? target.children[1];
          art.material.map = this.propLibrary.getPosterTexture(target.userData.definition.variationSeed, "altered");
          art.material.needsUpdate = true;
          target.rotation.y += anomaly.visibility === "subtle" ? 0.02 : 0.08;
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "poster-face", object3D: target });
        }
        break;
      }
      case "painting-tilt": {
        const target = this.pickPropInstance("painting", rng) ?? this.pickPropInstance("poster", rng);
        if (target) {
          target.rotation.z += anomaly.visibility === "subtle" ? 0.08 : 0.16;
          this.attachPropTilt(target, { aggressive: anomaly.visibility === "aggressive" });
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "painting-tilt", object3D: target });
        }
        break;
      }
      case "bulletin-shift": {
        const target = this.pickPropInstance("bulletinBoard", rng);
        if (target) {
          this.applyBulletinState(target, "altered");
          this.attachPropFollow(target, {
            aggressive: anomaly.visibility === "aggressive",
            wallMounted: true,
          });
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "bulletin-shift", object3D: target });
        }
        break;
      }
      case "watcher-painting": {
        const target = this.pickPropInstance("painting", rng) ?? this.pickPropInstance("poster", rng);
        if (target) {
          const art = target.userData.artNodes?.art ?? target.children[1];
          art.material.map = this.propLibrary.getPosterTexture(target.userData.definition.variationSeed, "altered");
          art.material.needsUpdate = true;
          this.attachWatcherPortrait(target, anomaly.visibility === "aggressive" || anomaly.memoryEcho);
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "watcher-painting", object3D: target });
        }
        break;
      }
      case "decoy-trap": {
        const target = this.pickPropInstance("painting", rng) ?? this.pickPropInstance("poster", rng);
        if (target) {
          target.rotation.z += 0.15; // Obvious decoy
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "decoy-trap", object3D: target });
          this.corridor.decoyActive = true;
          this.corridor.decoyTarget = target;
        }
        break;
      }
      case "chair-rotate": {
        const target = this.pickPropInstance("chair", rng) ?? this.pickPropInstance("bench", rng);
        if (target) {
          target.rotation.y += anomaly.visibility === "subtle" ? Math.PI / 18 : Math.PI / 4;
          target.position.x += anomaly.visibility === "subtle" ? 0.08 : 0.22;
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "chair-rotate", object3D: target });
        }
        break;
      }
      case "prop-stalk": {
        const candidates = this.corridor.props.filter((prop) =>
          ["chair", "bench", "plant", "trashCan", "poster", "painting", "bulletinBoard"].includes(
            prop.userData.definition.type,
          ),
        );
        const target = candidates[Math.floor(rng() * candidates.length)];
        if (target) {
          const wallMounted = ["poster", "painting", "bulletinBoard"].includes(target.userData.definition.type);
          this.attachPropFollow(target, {
            aggressive: anomaly.visibility === "aggressive",
            wallMounted,
            closeJumpscare: anomaly.jumpscare || !wallMounted,
          });
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "prop-stalk", object3D: target });
        }
        break;
      }
      case "missing-prop": {
        const candidates = this.corridor.props.filter((prop) => ["plant", "trashCan", "boxStack", "chair"].includes(prop.userData.definition.type));
        const target = candidates[Math.floor(rng() * candidates.length)];
        if (target) {
          const box = new THREE.Box3().setFromObject(target).expandByScalar(0.08);
          target.visible = false;
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "missing-prop", box });
        }
        break;
      }
      case "extra-door": {
        const extra = this.propLibrary.createProp({
          type: "door",
          variationSeed: Math.floor(rng() * 100000),
        });
        extra.position.set(-this.corridor.width / 2 + 0.02, 0, -Math.max(8.8, this.corridor.length * 0.45));
        extra.rotation.y = Math.PI / 2;
        extra.position.addScaledVector(new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), extra.rotation.y), 0.11);
        extra.traverse((node) => {
          if (node.isMesh) {
            node.castShadow = true;
            node.receiveShadow = true;
          }
        });
        this.corridor.extraDoor = extra;
        this.scene.add(extra);
        this.setActiveAnomalyTarget({ label: "extra-door", object3D: extra });
        break;
      }
      case "door-open": {
        const target = this.pickPropInstance("door", rng);
        if (target) {
          const side = target.position.x < 0 ? -1 : 1;
          this.setDoorSwing(target, side < 0 ? -0.88 : 0.88);
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "door-open", object3D: target });
        }
        break;
      }
      case "door-ajar": {
        const target = this.pickPropInstance("door", rng);
        if (target) {
          const side = target.position.x < 0 ? -1 : 1;
          this.setDoorSwing(target, side < 0 ? -0.32 : 0.32);
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "door-ajar", object3D: target });
        }
        break;
      }
      case "door-pulse": {
        const target = this.pickPropInstance("door", rng);
        if (target) {
          const side = target.position.x < 0 ? -1 : 1;
          const state = this.corridor.propState.get(target.userData.id);
          this.corridor.animatedDoor = {
            target,
            baseRotationY: state?.rotationY ?? target.rotation.y,
            basePosition: state?.position?.clone?.() ?? target.position.clone(),
            openAngle: side < 0 ? -0.88 : 0.88,
            speed: anomaly.visibility === "aggressive" ? 4.2 : 2.4,
            nextKnockAt: this.state.loopTime + 0.8,
          };
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "door-pulse", object3D: target });
        }
        break;
      }
      case "door-handle-turn": {
        const target = this.pickPropInstance("door", rng);
        if (target) {
          this.attachDoorHandleTurn(target, anomaly.visibility === "aggressive");
          this.attachDoorVoice(target, anomaly.visibility === "aggressive");
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "door-handle-turn", object3D: target });
        }
        break;
      }
      case "door-knock": {
        const target = this.pickPropInstance("door", rng);
        if (target) {
          this.registerDynamicEvent({
            kind: "door-knock",
            target,
            swingAmount: anomaly.visibility === "aggressive" ? 0.08 : 0.04,
            phase: rng() * Math.PI * 2,
            nextCueAt: this.state.loopTime + 0.6,
          });
          this.attachDoorVoice(target, anomaly.visibility === "aggressive");
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "door-knock", object3D: target });
        }
        break;
      }
      case "under-door-light": {
        const target = this.pickPropInstance("door", rng);
        if (target) {
          this.attachDoorLeak(target, anomaly.visibility === "aggressive");
          this.attachDoorVoice(target, anomaly.visibility === "aggressive");
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "under-door-light", object3D: target });
        }
        break;
      }
      case "light-flicker": {
        this.corridor.lightRig.forEach((light, index) => {
          light.intensity = index % 2 === 0 ? 0.35 : 0.7;
          light.color.set(index % 2 === 0 ? "#90a5b5" : "#d9bc8a");
        });
        this.scene.fog.density = 0.05;
        if (this.corridor.lightRig[0]) {
          const anchor = this.corridor.lightRig[0].position.clone();
          const box = new THREE.Box3(
            anchor.clone().add(new THREE.Vector3(-0.55, -0.18, -0.25)),
            anchor.clone().add(new THREE.Vector3(0.55, 0.18, 0.25)),
          );
          this.setActiveAnomalyTarget({ label: "light-flicker", box });
        }
        break;
      }
      case "light-buzz": {
        this.attachLightBuzz(anomaly.visibility === "aggressive");
        break;
      }
      case "hall-stretch": {
        this.corridorLengthFactor = anomaly.visibility === "subtle" ? 1.12 : 1.34;
        this.setCorridorVisualLengthFactor(this.corridorLengthFactor);
        if (this.corridor.exitDoor) {
          this.setActiveAnomalyTarget({ label: "hall-stretch", object3D: this.corridor.exitDoor });
        }
        break;
      }
      case "shadow-entity":
      case "angel-statue":
      case "turnaround-apparition":
      case "door-leaner":
      case "ceiling-crawler": {
        this.spawnEntity(anomaly, rng);
        break;
      }
      case "whisper-behind": {
        const anchor = new THREE.Mesh(
          new THREE.BoxGeometry(0.45, 1.65, 0.45),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        this.scene.add(anchor);
        this.corridor.audioHaunt = {
          anchor,
          anchorMode: "player",
          nextCueAt: this.state.loopTime + 0.7,
          cueInterval: anomaly.visibility === "aggressive" ? 1.05 : 1.7,
          soundProfile: rng() < 0.5 ? "breath" : "whisper",
        };
        this.setActiveAnomalyTarget({ label: "whisper-behind", object3D: anchor });
        break;
      }
      case "footsteps-behind": {
        const anchor = new THREE.Mesh(
          new THREE.BoxGeometry(0.45, 1.2, 0.45),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        this.scene.add(anchor);
        this.corridor.audioHaunt = {
          anchor,
          nextCueAt: this.state.loopTime + 0.55,
          cueInterval: anomaly.visibility === "aggressive" ? 0.75 : 1.2,
          soundProfile: "footstep",
          hauntType: "footsteps",
        };
        this.setActiveAnomalyTarget({ label: "footsteps-behind", object3D: anchor });
        break;
      }
      case "clock-shift": {
        const target = this.pickPropInstance("clock", rng);
        if (target) {
          this.applyClockState(target, { mode: "wrong-time", rng, subtle: anomaly.visibility === "subtle" });
          target.rotation.z += anomaly.visibility === "subtle" ? 0.1 : 0.24;
          target.position.y += anomaly.visibility === "subtle" ? 0.02 : 0.05;
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "clock-shift", object3D: target });
        }
        break;
      }
      case "clock-reverse": {
        const target = this.pickPropInstance("clock", rng);
        if (target) {
          this.applyClockState(target, { mode: "reverse", subtle: anomaly.visibility === "subtle" });
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "clock-reverse", object3D: target });
        }
        break;
      }
      case "mirror-twist": {
        const target = this.pickPropInstance("mirror", rng);
        if (target) {
          target.rotation.y += anomaly.visibility === "subtle" ? -0.08 : -0.18;
          const glass = target.userData.mirrorNodes?.glass ?? target.children[1];
          glass.material.color.set("#6f8497");
          glass.material.emissive.set("#2b1d24");
          glass.material.emissiveIntensity = 0.22;
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "mirror-twist", object3D: target });
        }
        break;
      }
      case "mirror-smile": {
        const target = this.pickPropInstance("mirror", rng);
        if (target) {
          this.attachMirrorHaunt(target, "smile", anomaly.visibility === "aggressive");
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "mirror-smile", object3D: target });
        }
        break;
      }
      case "reflection-delay": {
        const target = this.pickPropInstance("mirror", rng);
        if (target) {
          this.attachMirrorHaunt(target, "delayed", anomaly.visibility === "aggressive");
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "reflection-delay", object3D: target });
        }
        break;
      }
      case "reflection-frozen": {
        const target = this.pickPropInstance("mirror", rng);
        if (target) {
          this.attachMirrorHaunt(target, "frozen", anomaly.visibility === "aggressive");
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "reflection-frozen", object3D: target });
        }
        break;
      }
      case "reflection-mismatch": {
        const target = this.pickPropInstance("mirror", rng);
        if (target) {
          this.attachMirrorHaunt(target, "mismatch", anomaly.visibility === "aggressive");
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "reflection-mismatch", object3D: target });
        }
        break;
      }
      case "mirror-void": {
        const target = this.pickPropInstance("mirror", rng);
        if (target) {
          this.attachMirrorHaunt(target, "void", anomaly.visibility === "aggressive");
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "mirror-void", object3D: target });
        }
        break;
      }
      case "mirror-look-away": {
        const target = this.pickPropInstance("mirror", rng);
        if (target) {
          this.attachMirrorHaunt(target, "away", anomaly.visibility === "aggressive");
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "mirror-look-away", object3D: target });
        }
        break;
      }
      case "mirror-entity": {
        const target = this.pickPropInstance("mirror", rng);
        if (target) {
          this.attachMirrorHaunt(target, "entity", true);
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "mirror-entity", object3D: target });
        }
        break;
      }
      case "window-blackout": {
        const target = this.pickPropInstance("window", rng);
        if (target) {
          this.applyWindowState(target, "blackout");
          this.registerDynamicEvent({
            kind: "window-blackout",
            target,
            phase: rng() * Math.PI * 2,
          });
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "window-blackout", object3D: target });
        }
        break;
      }
      case "window-figure": {
        const target = this.pickPropInstance("window", rng);
        if (target) {
          this.attachWindowFigure(target, anomaly.visibility === "aggressive" || anomaly.jumpscare);
          this.markChanged(target);
          this.setActiveAnomalyTarget({ label: "window-figure", object3D: target });
        }
        break;
      }
      case "blackout-halfway": {
        this.corridor.halfwayTriggered = false;
        this.corridor.blackoutHalfwayActive = true;
        this.setActiveAnomalyTarget({ label: "blackout-halfway", box: null });
        break;
      }
      case "blood-halfway": {
        this.corridor.halfwayTriggered = false;
        this.corridor.bloodHalfwayActive = true;
        this.setActiveAnomalyTarget({ label: "blood-halfway", box: null });
        break;
      }
      case "shifting-painting": {
        const target = this.pickPropInstance("painting", rng) ?? this.pickPropInstance("poster", rng);
        if (target) {
          this.corridor.shiftingPaintingTarget = target;
          this.corridor.shiftingPaintingTriggered = false;
          this.setActiveAnomalyTarget({ label: "shifting-painting", object3D: target });
        }
        break;
      }
      case "closer-mannequin": {
        anomaly.id = "angel-statue";
        anomaly.behaviorRule = "closer-mannequin";
        this.spawnEntity(anomaly, rng);
        break;
      }
      default:
        break;
    }
  }

  applyDecoy() {
    const rng = createSeededRandom(this.state.loop * 41);
    const target = this.pickPropInstance(randomFromArray(["poster", "clock", "chair", "mirror"], rng), rng);
    if (!target) return;
    target.rotation.y += 0.04;
    if (target.userData.definition.type === "poster") {
      const art = target.children[1];
      art.material.map = this.propLibrary.getPosterTexture(target.userData.definition.variationSeed, "altered");
      art.material.needsUpdate = true;
    }
    this.markChanged(target);
  }

  applyFinaleBlend() {
    const summary = this.fearModel.summarize();
    const strongest = summary[0]?.tag;
    const secondStrongest = summary[1]?.tag ?? strongest;
    const finaleCycle = [strongest, secondStrongest, strongest];
    const activeTag = finaleCycle[(this.state.loop - PHASE_CONFIG.finalLoop) % finaleCycle.length] ?? strongest;
    const applyMappedAnomaly = (tag) => {
      if (tag === "darkness") this.applyAnomaly({ id: "light-flicker", visibility: "aggressive" });
      if (tag === "uncannyFaces") this.applyAnomaly({ id: "watcher-painting", visibility: "aggressive" });
      if (tag === "pursuit") this.applyAnomaly({ id: "angel-statue", visibility: "aggressive", tags: ["pursuit"] });
      if (tag === "distortion" && (this.state.loop - PHASE_CONFIG.finalLoop) % 2 === 0) {
        this.applyAnomaly({ id: "hall-stretch", visibility: "aggressive" });
      }
      if (tag === "surveillance") this.applyAnomaly({ id: "watcher-painting", visibility: "aggressive" });
      if (tag === "isolation") this.applyAnomaly({ id: "turnaround-apparition", visibility: "aggressive" });
    };
    applyMappedAnomaly(activeTag);
    if (secondStrongest !== activeTag) {
      applyMappedAnomaly(secondStrongest);
    }
    this.state.finalFearSummary = summary;
  }

  spawnEntity(anomaly, rng) {
    const params = this.entityGenerator.generate(anomaly, rng);
    const group = new THREE.Group();
    const materialPresets = {
      shadow: { color: "#16181c", emissive: anomaly.visibility === "aggressive" ? "#1f1010" : "#0a0b0d", roughness: 0.6, metalness: 0.08, opacity: 1 },
      stone: { color: "#878b91", emissive: "#0d0e10", roughness: 0.96, metalness: 0.02, opacity: 1 },
      apparition: { color: "#d9dde6", emissive: "#50648b", roughness: 0.18, metalness: 0.02, opacity: 0.46 },
    };
    const materialPreset = materialPresets[params.materialStyle] ?? materialPresets.shadow;
    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: materialPreset.color,
      roughness: materialPreset.roughness,
      metalness: materialPreset.metalness,
      emissive: materialPreset.emissive,
      emissiveIntensity: params.materialStyle === "apparition" ? 0.45 : 0.18,
      transparent: materialPreset.opacity < 1,
      opacity: materialPreset.opacity,
    });
    const createHeadGeometry = () => {
      if (params.headShape === "elongated") {
        return new THREE.CapsuleGeometry(0.18, 0.32, 4, 12);
      }
      if (params.headShape === "flat") {
        return new THREE.BoxGeometry(0.34, 0.26, 0.28);
      }
      return new THREE.SphereGeometry(0.22, 14, 14);
    };
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, params.height * 0.48, 4, 12), bodyMaterial);
    torso.position.y = params.height * 0.56;
    torso.rotation.z = params.hunch * 0.35;
    const head = new THREE.Mesh(createHeadGeometry(), bodyMaterial);
    head.position.y = params.height + 0.22;
    head.position.z = 0.04 + params.hunch * 0.08;
    head.rotation.z = params.hunch * 0.6;
    group.add(torso, head);
    const armCount = 2 + (params.extraArms ?? 0);
    for (let i = 0; i < armCount; i += 1) {
      const armPairIndex = i % 2;
      const pairRow = Math.floor(i / 2);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, params.limbLength, 4, 8), bodyMaterial);
      arm.position.set((armPairIndex === 0 ? -1 : 1) * (0.3 + pairRow * 0.07), params.height * (0.62 - pairRow * 0.16), pairRow * 0.08);
      arm.rotation.z = (armPairIndex === 0 ? -1 : 1) * (0.36 + pairRow * 0.12);
      group.add(arm);
      if (i < 2 || params.entityKind === "crawler") {
        const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, params.limbLength, 4, 8), bodyMaterial);
        leg.position.set((armPairIndex === 0 ? -1 : 1) * 0.14, params.height * 0.2, pairRow * 0.06);
        leg.rotation.x = params.entityKind === "crawler" ? Math.PI / 2.8 : 0;
        group.add(leg);
      }
    }
    if (params.entityKind === "angel") {
      [-1, 1].forEach((side) => {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.82, 0.44), bodyMaterial.clone());
        wing.position.set(side * 0.3, params.height * 0.78, -0.18);
        wing.rotation.z = side * 0.34;
        group.add(wing);
      });
    }
    if (params.entityKind === "crawler") {
      group.rotation.z = Math.PI;
      group.position.y = this.corridor.height - 0.3;
    }
    if (params.eyeGlow) {
      [-1, 1].forEach((side) => {
        const eye = new THREE.Mesh(
          new THREE.SphereGeometry(params.entityKind === "angel" ? 0.028 : 0.035, 10, 10),
          new THREE.MeshStandardMaterial({
            color: "#f6d7b2",
            emissive: params.entityKind === "apparition" ? "#8fd0ff" : "#b3111d",
            emissiveIntensity: params.entityKind === "apparition" ? 1.2 : 1.8,
          }),
        );
        eye.position.set(side * 0.07, params.height + 0.24, 0.18);
        group.add(eye);
      });
    }
    if (anomaly.id === "turnaround-apparition") {
      group.position.set((rng() - 0.5) * 0.9, 0, this.corridor.startDecisionZ - 1.15 - rng() * 0.45);
      group.rotation.y = Math.PI;
      group.visible = false;
    } else if (anomaly.id === "shadow-clone") {
      group.position.set(0, 0, -this.corridor.length + 2);
      group.rotation.y = Math.PI;
      group.visible = true;
    } else if (anomaly.id === "door-leaner") {
      const targetDoor = this.corridor.doors[Math.floor(rng() * this.corridor.doors.length)];
      const side = targetDoor?.position.x < 0 ? -1 : 1;
      group.position.set(side * (this.corridor.width / 2 - 0.46), 0, targetDoor?.position.z ?? -params.spawnDistance);
      group.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2;
      group.rotation.z = side < 0 ? -0.08 : 0.08;
    } else if (anomaly.id === "ceiling-crawler") {
      const side = rng() < 0.5 ? -1 : 1;
      group.position.set(side * (this.corridor.width / 2 - 0.72), this.corridor.height - 0.24, -params.spawnDistance);
      group.rotation.y = side < 0 ? 0.2 : -0.2;
    } else {
      group.position.set(params.preferredSide * (0.25 + rng() * 0.95), 0, -params.spawnDistance);
    }
    group.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });
    this.corridor.currentEntity = {
      group,
      params,
      visibility: anomaly.visibility,
      anomalyId: anomaly.id,
      escalationLevel: anomaly.escalationLevel ?? 0,
      jumpscare: Boolean(anomaly.jumpscare),
      freezeOnReveal: Boolean(anomaly.freezeOnReveal),
      observedTime: 0,
      lookedAt: false,
      cueCooldown: 0,
      scareTriggered: false,
      turnedActive: false,
      revealTimer: 0,
      driftSeed: rng() * Math.PI * 2,
      nextAdvanceAt: this.state.loopTime + 0.55 + rng() * 0.25,
    };
    this.scene.add(group);
    this.setActiveAnomalyTarget({ label: anomaly.id, object3D: group });
  }

  update(delta) {
    if (this.state.mode === "training") {
      this.ui.trainingFill.style.transform = `scaleX(${this.state.trainingProgress})`;
      if (this.vrTraining && this.vrTraining.visible && this.vrTrainingProgressCanv) {
        const ptx = this.vrTrainingProgressCanv.getContext("2d");
        ptx.fillStyle = "#222222";
        ptx.fillRect(0, 0, 512, 32);
        ptx.fillStyle = "#8aa9aa";
        ptx.fillRect(0, 0, 512 * this.state.trainingProgress, 32);
        this.vrTrainingProgressTex.needsUpdate = true;
      }
      return;
    }
    if (this.state.mode === "crashed") return;
    if (this.state.mode !== "playing") return;

    this.state.loopTime += delta;

    const distortionFear = this.fearModel.profile["distortion"] || 0;
    if (this.state.phase === "adaptive" && distortionFear > 0.6 && Math.random() < delta * 0.15) {
      this.triggerUIGlitch();
    }

    this.state.freezeTimer = Math.max(0, this.state.freezeTimer - delta);
    this.state.jumpscareTimer = Math.max(0, this.state.jumpscareTimer - delta);
    this.ui.jumpscareOverlay.classList.toggle("hidden", this.state.jumpscareTimer <= 0);

    this.state.blinkTimer = Math.max(0, (this.state.blinkTimer || 0) - delta);
    this.state.nextBlinkAt = this.state.nextBlinkAt || this.state.loopTime + 2.0;

    const surveillanceFear = this.fearModel.profile["surveillance"] || 0;
    if (this.state.anomalyPresent && surveillanceFear > 0.4 && this.state.loopTime >= this.state.nextBlinkAt) {
      if (Math.random() < delta * Math.max(1, (surveillanceFear - 0.3) * 5)) {
        this.state.blinkTimer = 0.12 + Math.random() * 0.08;
        this.state.nextBlinkAt = this.state.loopTime + 1.2 + Math.random() * 3.0;
      }
    }
    this.ui.blinkOverlay.classList.toggle("hidden", this.state.blinkTimer <= 0);

    let turnInput = (this.keys.has("ArrowLeft") ? 1 : 0) - (this.keys.has("ArrowRight") ? 1 : 0);
    if (this.renderer.xr.isPresenting) {
      this.controllers.forEach(c => c.visible = true);
      const session = this.renderer.xr.getSession();
      if (session && session.inputSources) {
        for (const source of session.inputSources) {
          if (source.gamepad && source.gamepad.axes.length >= 4) {
            if (Math.abs(source.gamepad.axes[2]) > 0.1) {
              if (source.handedness === "right") {
                turnInput -= source.gamepad.axes[2] * 1.5;
              }
            }
          }
        }
      }
    } else {
      this.controllers.forEach(c => c.visible = false);
    }

    this.player.yaw += turnInput * delta * 1.65;
    this.playerGroup.position.copy(this.player.position);
    this.camera.rotation.order = "YXZ";
    const scareBlend =
      this.state.jumpscareTimer > 0
        ? clamp(
          this.state.jumpscareTimer /
          (this.state.jumpscareMode === "full" ? 0.6 : this.state.jumpscareMode === "burst" ? 0.42 : 0.36),
          0,
          1,
        )
        : 0;
    const cameraJitterYaw = scareBlend > 0 ? Math.sin(this.state.loopTime * 62) * 0.06 * scareBlend : 0;
    const cameraJitterPitch = scareBlend > 0 ? Math.cos(this.state.loopTime * 79) * 0.05 * scareBlend : 0;
    if (!this.renderer.xr.isPresenting) {
      this.camera.rotation.set(this.player.pitch + cameraJitterPitch, this.player.yaw + cameraJitterYaw, 0);
    } else {
      this.playerGroup.rotation.set(0, this.player.yaw + cameraJitterYaw, 0);
    }
    const pursuitFear = this.fearModel.profile["pursuit"] || 0;
    const isSprinting = this.keys.has("ShiftLeft") &&
      (this.keys.has("KeyW") || this.keys.has("ArrowUp") || this.keys.has("KeyS") || this.keys.has("ArrowDown") || this.keys.has("KeyA") || this.keys.has("KeyD"));
    let sprintFovModifier = 0;
    if (isSprinting && pursuitFear > 0.45 && this.state.anomalyPresent) {
      sprintFovModifier = - (pursuitFear - 0.45) * 45;
    }

    const targetFov = 72 + (this.state.jumpscareMode === "full" ? 18 : 10) * scareBlend + sprintFovModifier;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, delta * 16);
      this.camera.updateProjectionMatrix();
    }
    this.playerGroup.updateMatrixWorld();
    this.camera.updateMatrixWorld();

    if (!this.corridor.halfwayTriggered && this.player.position.z < 0) {
      if (this.corridor.blackoutHalfwayActive) {
        this.corridor.halfwayTriggered = true;
        this.corridor.lightRig.forEach(light => { light.intensity = 0.05; });
        this.scene.fog.density = 0.15;
        this.audio.trigger("buzz", this.player.position);
      }
      if (this.corridor.bloodHalfwayActive) {
        this.corridor.halfwayTriggered = true;
        this.corridor.lightRig.forEach(light => {
          light.color.set("#ff0000");
          light.intensity = 0.6;
        });
        if (this.corridor.exitDoor) {
          const doorArt = this.corridor.exitDoor.children[1] || this.corridor.exitDoor.children[0];
          if (doorArt && doorArt.material) {
            doorArt.material.color.set("#550000");
            doorArt.material.needsUpdate = true;
          }
        }
        this.audio.trigger("shriek", this.player.position);
      }
    }

    if (this.corridor.shiftingPaintingTarget && !this.corridor.shiftingPaintingTriggered) {
      const isLookedAt = this.isPropLookedAt(this.corridor.shiftingPaintingTarget, 0.2);
      if (this.corridor.spFirstSeen === undefined) {
        if (isLookedAt) this.corridor.spFirstSeen = true;
      } else if (this.corridor.spFirstSeen && !isLookedAt) {
        this.corridor.shiftingPaintingTriggered = true;
        const art = this.corridor.shiftingPaintingTarget.userData.artNodes?.art ?? this.corridor.shiftingPaintingTarget.children[1];
        art.material.map = this.propLibrary.getPosterTexture(this.corridor.shiftingPaintingTarget.userData.definition.variationSeed, "altered");
        if (art.material.map) art.material.map.needsUpdate = true;
        this.audio.trigger("murmur", this.corridor.shiftingPaintingTarget.position);
      }
    }

    if (this.corridor.wallsCloseInActive) {
      const progress = clamp((this.corridor.playerStartZ - this.player.position.z) / this.corridor.length, 0, 1);
      const inset = progress * 1.5;
      this.corridor.corridorShell.leftWall.position.x = -this.corridor.width / 2 + inset;
      this.corridor.corridorShell.rightWall.position.x = this.corridor.width / 2 - inset;
      this.corridor.corridorShell.leftSkirting.position.x = -this.corridor.width / 2 + 0.12 + inset;
      this.corridor.corridorShell.rightSkirting.position.x = this.corridor.width / 2 - 0.12 - inset;
      if (this.corridor.corridorShell.leftTopMoulding) {
        this.corridor.corridorShell.leftTopMoulding.position.x = -this.corridor.width / 2 + 0.12 + inset;
        this.corridor.corridorShell.rightTopMoulding.position.x = this.corridor.width / 2 - 0.12 - inset;
      }
      if (progress > 0.5 && this.state.loopTime > (this.corridor.lastWallCreak ?? 0)) {
        this.audio.trigger("stone drag", this.player.position);
        this.corridor.lastWallCreak = this.state.loopTime + 1.2 + Math.random();
      }
    }

    if (this.corridor.fakeExitActive && this.corridor.exitDoor && !this.corridor.fakeExitTriggered) {
      const dist = this.player.position.distanceTo(this.corridor.exitDoor.position);
      if (dist < 3.5 && this.player.position.z < -this.corridor.length * 0.8) {
        this.corridor.fakeExitTriggered = true;
        this.audio.trigger("knock", this.corridor.exitDoor.position);
        this.corridor.fakeExitClone = this.corridor.exitDoor.clone();
        this.scene.add(this.corridor.fakeExitClone);
        this.corridor.fakeExitFall = { target: this.corridor.fakeExitClone, speed: 0 };
        this.corridorLengthFactor = 1.35;
        this.setCorridorVisualLengthFactor(this.corridorLengthFactor);
      }
    }

    if (this.corridor.fakeExitFall) {
      this.corridor.fakeExitFall.speed += delta * 6;
      this.corridor.fakeExitFall.target.rotation.x -= this.corridor.fakeExitFall.speed * delta;
      if (this.corridor.fakeExitFall.target.rotation.x < -Math.PI / 2) {
        this.corridor.fakeExitFall.target.rotation.x = -Math.PI / 2;
        this.audio.trigger("stone drag", this.corridor.fakeExitFall.target.position);
        this.corridor.fakeExitFall = null;
      }
    }

    this.state.gaslightTimer = Math.max(0, (this.state.gaslightTimer || 0) - delta);
    if (this.state.anomalyPresent && this.state.loopTime > 8 && this.state.gaslightTimer === 0) {
      const gaslightRisk = ((this.fearModel.profile["distortion"] || 0) + (this.fearModel.profile["paranoia"] || 0) + (this.fearModel.profile["claustrophobia"] || 0)) / 3;
      if (gaslightRisk > 0.45 && Math.random() < delta * 0.1) {
        this.state.gaslightTimer = 1.5 + Math.random() * 2.0;
        this.audio.trigger("buzz", this.camera.getWorldPosition(new THREE.Vector3()));
      }
    }
    const isGaslighting = this.state.gaslightTimer > 0;

    let forwardInput = 0;
    let strafeInput = 0;

    if (this.renderer.xr.isPresenting) {
      const session = this.renderer.xr.getSession();
      if (session && session.inputSources) {
        for (const source of session.inputSources) {
          if (source.gamepad && source.gamepad.axes.length >= 4) {
            if (source.handedness === "left") {
              if (Math.abs(source.gamepad.axes[3]) > 0.1) {
                forwardInput -= source.gamepad.axes[3];
              }
              if (Math.abs(source.gamepad.axes[2]) > 0.1) {
                strafeInput += source.gamepad.axes[2];
              }
            }
          }
        }
      }
    } else {
      forwardInput =
        (this.keys.has("KeyW") || this.keys.has("ArrowUp") ? 1 : 0) -
        (this.keys.has("KeyS") || this.keys.has("ArrowDown") ? 1 : 0);
      strafeInput = (this.keys.has("KeyD") ? 1 : 0) - (this.keys.has("KeyA") ? 1 : 0);
    }

    if (isGaslighting) {
      forwardInput = -forwardInput;
      strafeInput = -strafeInput;
    }
    const moveDirection = new THREE.Vector3();
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() > 0) {
      forward.normalize();
    } else {
      forward.set(0, 0, -1);
    }
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    moveDirection.addScaledVector(forward, forwardInput);
    moveDirection.addScaledVector(right, strafeInput);
    if (moveDirection.lengthSq() > 0) moveDirection.normalize();
    let speed = this.state.freezeTimer > 0 ? 0 : this.keys.has("ShiftLeft") ? 9.6 : 6.2;
    if (isSprinting && pursuitFear > 0.45 && this.state.anomalyPresent) {
      if (Math.sin(this.state.loopTime * 5.2) > 0.6) {
        speed *= 0.35; // Fake exhaustion
      }
    }

    // Restore the deleted velocity assignment!
    this.player.velocity.lerp(moveDirection.multiplyScalar(speed), 0.22);

    const currentSpeed = this.player.velocity.length();

    // --- PHASE 3: Phantom Footstep ---
    // If the player has high paranoia/claustrophobia and just stopped walking,
    // play exactly one extra footstep to make them think something is right behind them.
    if (currentSpeed < 0.5 && this.state.previousSpeed >= 0.5 && this.state.phase === "adaptive") {
      const phantomRisk = ((this.fearModel.profile["paranoia"] || 0) + (this.fearModel.profile["claustrophobia"] || 0)) / 2;
      if (phantomRisk > 0.45 && Math.random() < 0.4) {
        // Trigger a phantom footstep slightly after the player stops
        setTimeout(() => {
          if (this.state.loopTime > 0 && this.state.mode === "playing") {
            const behind = this.player.position.clone().add(new THREE.Vector3(0, 0, -1.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.player.yaw));
            this.audio.trigger("footstep", behind, 0.4);
          }
        }, 250 + Math.random() * 150);
      }
    }
    this.state.previousSpeed = currentSpeed;

    this.player.position.addScaledVector(this.player.velocity, delta);
    this.player.position.x = clamp(this.player.position.x, -this.corridor.width / 2 + 0.36, this.corridor.width / 2 - 0.36);

    // --- Wall Hugging Audio Feedback ---
    const distanceFromWall = (this.corridor.width / 2) - Math.abs(this.player.position.x);
    if (distanceFromWall < 0.6 && currentSpeed > 0.5 && this.state.loopTime > 2 && Math.random() < delta * 0.15) {
      const earOffset = new THREE.Vector3(this.player.position.x > 0 ? 0.6 : -0.6, 0.2, 0);
      earOffset.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.player.yaw);
      this.audio.trigger("breath", this.camera.getWorldPosition(new THREE.Vector3()).add(earOffset));
    }
    this.player.position.z = clamp(
      this.player.position.z,
      -this.corridor.length * this.corridorLengthFactor + 0.4,
      this.corridor.startDecisionZ + 0.4,
    );
    this.playerGroup.position.copy(this.player.position);

    this.updateLights(delta);
    this.updateHorrorBehaviors(delta);
    this.updateEntity(delta);
    this.collectBehaviorSample(delta);

    if (this.player.position.z <= -this.corridor.length * this.corridorLengthFactor + 1.4) {
      if (this.state.anomaly?.id === "infinite-loop") {
        this.player.position.z = this.corridor.startDecisionZ - 0.2;
        this.playerGroup.position.z = this.player.position.z;
        this.audio.trigger("murmur", this.camera.getWorldPosition(new THREE.Vector3()));
      } else {
        this.resolveDecision(false);
      }
    }
    if (this.player.position.z >= this.corridor.startDecisionZ - 0.15) {
      this.resolveDecision(true);
    }
    this.updateUI();
  }

  updateLights(delta) {
    const tension = this.horrorDirector.computeTension(this.state.loop, this.state.loopTime);
    this.audio.setTension(tension, this.state.anomaly?.id ?? "none");
    if (this.ui.atmosphereOverlay) {
      const anomalyBoost = this.state.anomalyPresent ? 0.12 : 0;
      const scareBoost = this.state.jumpscareTimer > 0 ? 0.38 : 0;
      this.ui.atmosphereOverlay.style.opacity = String(clamp(0.16 + tension * 0.22 + anomalyBoost + scareBoost, 0.12, 0.62));
    }
    const activeLightAnomaly =
      this.state.anomaly?.id === "light-flicker" || this.state.supportAnomalies.some((entry) => entry.id === "light-flicker");
    const darknessPressure =
      activeLightAnomaly ||
      this.state.phase === "finale" ||
      this.state.anomaly?.tags?.includes("darkness") ||
      this.state.supportAnomalies.some((entry) => entry.tags?.includes("darkness"));
    if (this.corridor.flashlight) {
      const flashlightTarget = darknessPressure ? 8.5 : 0;
      this.corridor.flashlight.intensity += (flashlightTarget - this.corridor.flashlight.intensity) * Math.min(1, delta * 9);
    }
    if (this.corridor.flashlightFill) {
      const fillTarget = darknessPressure ? 0.9 : 0;
      this.corridor.flashlightFill.intensity += (fillTarget - this.corridor.flashlightFill.intensity) * Math.min(1, delta * 9);
    }
    if (activeLightAnomaly) {
      if (this.corridor.ambientLight) {
        this.corridor.ambientLight.intensity += (0.03 - this.corridor.ambientLight.intensity) * Math.min(1, delta * 7.5);
        this.corridor.ambientLight.color.lerp(new THREE.Color("#5f6a77"), Math.min(1, delta * 4));
        this.corridor.ambientLight.groundColor.lerp(new THREE.Color("#050506"), Math.min(1, delta * 4));
      }
      this.renderer.toneMappingExposure += (0.36 - this.renderer.toneMappingExposure) * Math.min(1, delta * 6);
      this.scene.fog.density += (0.085 - this.scene.fog.density) * Math.min(1, delta * 4.5);
    } else {
      if (this.corridor.ambientLight) {
        this.corridor.ambientLight.intensity += (1.0 - this.corridor.ambientLight.intensity) * Math.min(1, delta * 3.2);
        this.corridor.ambientLight.color.lerp(new THREE.Color("#b9d0da"), Math.min(1, delta * 2.4));
        this.corridor.ambientLight.groundColor.lerp(new THREE.Color("#1d1816"), Math.min(1, delta * 2.4));
      }
      this.renderer.toneMappingExposure += (1.35 - this.renderer.toneMappingExposure) * Math.min(1, delta * 2.8);
    }
    this.corridor.lightRig.forEach((light, index) => {
      const wobble = Math.sin(this.state.loopTime * (1.1 + index * 0.17) + index) * 0.05;
      if (activeLightAnomaly) {
        const pulse = Math.sin(this.state.loopTime * (9.2 + index * 1.2)) > 0.62 ? 1 : 0;
        const targetIntensity = pulse ? (index % 2 === 0 ? 0.12 : 0.28) : 0.004;
        light.intensity += (targetIntensity + wobble - light.intensity) * Math.min(1, delta * 8.5);
      } else {
        const target = 1.02 + tension * 0.18 + wobble;
        light.intensity += (target - light.intensity) * Math.min(1, delta * 2.4);
      }
    });
  }

  updateHorrorBehaviors(delta) {
    this.corridor.reflectionHistory.push({
      position: this.player.position.clone(),
      yaw: this.player.yaw,
      loopTime: this.state.loopTime,
    });
    this.corridor.reflectionHistory = this.corridor.reflectionHistory.slice(-90);

    this.corridor.mirrors.forEach((mirror) => {
      if (this.corridor.mirrorHaunt?.target === mirror) return;
      this.drawMirrorReflection(mirror);
    });

    this.corridor.dynamicEvents.forEach((event) => {
      if (event.kind === "door-light" && event.mesh) {
        const pulse = 0.74 + Math.sin(this.state.loopTime * event.pulseSpeed) * event.pulseStrength;
        event.mesh.material.opacity = clamp(pulse, 0.28, 0.96);
        event.mesh.material.emissiveIntensity = clamp(pulse * 1.1, 0.28, 1.4);
        if ((!event.nextCueAt || this.state.loopTime >= event.nextCueAt) && Math.random() < 0.34) {
          this.audio.trigger("murmur", event.target.position);
          event.nextCueAt = this.state.loopTime + 1.6 + Math.random() * 1.8;
        }
      }
      if (event.kind === "door-knock" && event.target) {
        const sway = Math.sin(this.state.loopTime * 10 + event.phase) * event.swingAmount;
        this.setDoorSwing(event.target, sway);
        if (this.state.loopTime >= event.nextCueAt) {
          this.audio.trigger("knock", event.target.position);
          if (Math.random() < 0.45) this.audio.trigger("murmur", event.target.position);
          if (Math.random() < 0.28) this.audio.trigger("whisper", event.target.position);
          event.nextCueAt = this.state.loopTime + 1.1 + Math.random() * 1.4;
        }
      }
      if (event.kind === "clock-reverse" && event.target?.userData?.clockNodes) {
        const nodes = event.target.userData.clockNodes;
        nodes.minutePivot.rotation.z += delta * event.speed;
        nodes.hourPivot.rotation.z += delta * event.speed * 0.12;
      }
      if (event.kind === "window-blackout" && event.target?.userData?.windowNodes?.pane) {
        const pane = event.target.userData.windowNodes.pane;
        pane.material.emissiveIntensity = 0.08 + Math.sin(this.state.loopTime * 1.8 + event.phase) * 0.03;
      }
      if (event.kind === "prop-follow" && event.target) {
        const lookedAt = this.isPropLookedAt(event.target, event.wallMounted ? 0.18 : 0.22);
        const desiredZ = clamp(
          this.player.position.z - 1.2,
          event.basePosition.z - event.range,
          event.basePosition.z + event.range,
        );
        const targetZ = lookedAt ? event.basePosition.z : desiredZ;
        event.target.position.z += (targetZ - event.target.position.z) * Math.min(1, delta * event.speed);
        if (event.wallMounted) {
          event.target.position.y = event.basePosition.y + Math.sin(this.state.loopTime * 1.7) * 0.015;
        }
        if (!lookedAt && this.state.loopTime >= event.nextCueAt) {
          this.audio.trigger(event.wallMounted ? "whisper" : "footstep", event.target.position);
          event.nextCueAt = this.state.loopTime + (event.wallMounted ? 1.6 : 1.1);
        }
        if (
          event.closeJumpscare &&
          !event.scareTriggered &&
          !lookedAt &&
          this.player.position.distanceTo(event.target.position) < 2.2
        ) {
          this.triggerJumpscare("burst");
          this.audio.trigger("shriek", event.target.position);
          event.scareTriggered = true;
        }
      }
      if (event.kind === "prop-tilt" && event.target) {
        const lookedAt = this.isPropLookedAt(event.target, 0.18);
        const tilt = lookedAt ? 0 : Math.sin(this.state.loopTime * event.speed) * event.amplitude;
        event.target.rotation.z = event.baseRotationZ + tilt;
        event.target.rotation.y = event.baseRotationY + tilt * 0.12;
      }
      if (event.kind === "light-buzz" && event.light) {
        const pulse = 0.18 + Math.max(0, Math.sin(this.state.loopTime * (event.aggressive ? 14 : 9) + event.phase)) * (event.aggressive ? 1.4 : 0.85);
        event.light.intensity = pulse;
        event.light.color.set(pulse > 0.82 ? "#d9bc8a" : "#88a0bd");
        if (this.state.loopTime >= event.nextCueAt) {
          this.audio.trigger("buzz", event.light.position);
          if (event.aggressive && Math.random() < 0.4) {
            this.audio.trigger("metal scrape", event.light.position);
          }
          event.nextCueAt = this.state.loopTime + (event.aggressive ? 0.8 : 1.35);
        }
      }
      if (event.kind === "door-handle-turn" && event.knob) {
        const turn = Math.sin(this.state.loopTime * event.pulse) * event.amount;
        event.knob.position.x = event.baseKnobPosition.x - Math.abs(turn) * 0.22;
        event.knob.position.z = event.baseKnobPosition.z + turn;
        if (this.state.loopTime >= event.nextCueAt) {
          this.audio.trigger("knock", event.target.position);
          this.audio.trigger("murmur", event.target.position);
          if (Math.random() < 0.55) this.audio.trigger("metal scrape", event.target.position);
          event.nextCueAt = this.state.loopTime + 1 + Math.random() * 0.9;
        }
      }
      if (event.kind === "window-figure" && event.overlay) {
        event.overlay.position.x = clamp(Math.sin(this.player.yaw) * 0.18, -0.18, 0.18);
        event.overlay.position.y = Math.sin(this.state.loopTime * 2.1) * 0.04;
        const lookedAt = this.isPropLookedAt(event.target, 0.16);
        const distance = this.player.position.distanceTo(event.target.position);
        if (!event.scareTriggered && event.aggressive && lookedAt && distance < 2.9) {
          this.triggerJumpscare("full");
          this.audio.trigger("shriek", event.target.position);
          event.scareTriggered = true;
        }
        if (this.state.loopTime >= event.nextCueAt) {
          this.audio.trigger(event.aggressive ? "whisper" : "breath", event.target.position);
          if (event.aggressive && Math.random() < 0.35) this.audio.trigger("shriek", event.target.position);
          event.nextCueAt = this.state.loopTime + (event.aggressive ? 1.1 : 1.8);
        }
      }
    });

    const animatedDoor = this.corridor.animatedDoor;
    if (animatedDoor?.target) {
      const openFactor = (Math.sin(this.state.loopTime * animatedDoor.speed) + 1) * 0.5;
      const side = animatedDoor.basePosition.x < 0 ? -1 : 1;
      const hingeLocal = new THREE.Vector3(side < 0 ? -0.55 : 0.55, 0, 0);
      const rotationY = animatedDoor.baseRotationY + animatedDoor.openAngle * openFactor;
      const baseHingeWorld = hingeLocal
        .clone()
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), animatedDoor.baseRotationY)
        .add(animatedDoor.basePosition);
      const rotatedCenter = hingeLocal.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), rotationY);
      animatedDoor.target.position.copy(baseHingeWorld.sub(rotatedCenter));
      animatedDoor.target.rotation.y = rotationY;
      if (this.state.loopTime >= animatedDoor.nextKnockAt) {
        this.audio.trigger(openFactor > 0.55 ? "knock" : "metal scrape", animatedDoor.target.position);
        animatedDoor.nextKnockAt = this.state.loopTime + 0.7 + Math.random() * 0.8;
      }
    }

    const watcher = this.corridor.watcherPortrait;
    if (watcher?.target?.visible) {
      const localPlayer = watcher.target.worldToLocal(this.player.position.clone());
      const shiftX = clamp(localPlayer.x * 0.08, -0.055, 0.055);
      const shiftY = clamp((localPlayer.y - 1.5) * 0.05, -0.035, 0.03);
      watcher.pupils.forEach((pupil, index) => {
        pupil.position.set(
          watcher.bases[index].x + shiftX,
          watcher.bases[index].y + shiftY,
          watcher.bases[index].z,
        );
      });
      if (this.isPropLookedAt(watcher.target, 0.19)) {
        watcher.unseenTime = 0;
      } else {
        watcher.unseenTime += delta;
        if (watcher.unseenTime > 0.9) {
          const desiredZ = clamp(
            this.player.position.z - (this.player.position.z > watcher.originPosition.z ? 0.75 : -0.75),
            watcher.originPosition.z - 1.3,
            watcher.originPosition.z + 1.3,
          );
          watcher.target.position.z += (desiredZ - watcher.target.position.z) * Math.min(1, delta * (watcher.aggressive ? 1.6 : 1));
          if (this.state.loopTime >= watcher.nextWhisperAt) {
            this.audio.trigger(watcher.aggressive ? "sting" : "whisper", watcher.target.position);
            watcher.nextWhisperAt = this.state.loopTime + (watcher.aggressive ? 1.8 : 2.6);
          }
        }
      }
    } else if (watcher) {
      watcher.target.position.z += (watcher.originPosition.z - watcher.target.position.z) * Math.min(1, delta * 2.2);
    }

    if (this.corridor.decoyActive && this.corridor.decoyTarget && !this.state.decoySprung) {
      const dist = this.player.position.distanceTo(this.corridor.decoyTarget.position);
      if (dist < 4.5 && this.isPropLookedAt(this.corridor.decoyTarget, 0.2)) {
        this.state.decoySprung = true;
        this.triggerJumpscare("entity");
        this.audio.trigger("shriek", this.corridor.decoyTarget.position);

        // Spawn a sudden entity from ceiling
        const anchor = new THREE.Mesh(
          new THREE.BoxGeometry(0.8, 2.5, 0.8),
          new THREE.MeshBasicMaterial({ color: 0x000000 }) // Full black silhouette
        );
        anchor.position.copy(this.player.position).add(new THREE.Vector3(0, 1.5, -2).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.player.yaw));
        this.scene.add(anchor);
        this.state.freezeTimer = 1.2;
      }
    }

    const haunt = this.corridor.audioHaunt;
    if (haunt?.anchor) {
      if (haunt.anchorMode === "door" && haunt.targetDoor) {
        const side = haunt.targetDoor.position.x < 0 ? -1 : 1;
        haunt.anchor.position.copy(haunt.targetDoor.position).add(new THREE.Vector3(side * -0.34, 1.1, 0));
      } else {
        const paranoiaFear = this.fearModel.profile["paranoia"] || 0;
        let evadeAngle = this.player.yaw + Math.PI;
        if (paranoiaFear > 0.45 && haunt.soundProfile === "whisper") {
          evadeAngle += (Math.sin(this.state.loopTime * 3) * 0.9) * Math.min(1, paranoiaFear);
        }
        const behind = new THREE.Vector3(Math.sin(evadeAngle), 0, Math.cos(evadeAngle)).multiplyScalar(1.8);
        haunt.anchor.position.copy(this.player.position).add(behind);
      }
      if (this.state.loopTime >= haunt.nextCueAt) {
        if (haunt.hauntType === "footsteps") {
          this.audio.trigger("footstep", haunt.anchor.position);
          if (Math.random() < 0.55) {
            const secondStep = haunt.anchor.position.clone().add(new THREE.Vector3(Math.sin(this.player.yaw + 0.5) * 0.2, 0, Math.cos(this.player.yaw + 0.5) * 0.2));
            this.audio.trigger("footstep", secondStep, performance.now() * 0.001 + 0.2);
          }
        } else if (haunt.hauntType === "door-voice") {
          this.audio.trigger("murmur", haunt.anchor.position);
          if (Math.random() < 0.6) this.audio.trigger("whisper", haunt.anchor.position);
          if (Math.random() < 0.3) this.audio.trigger("breath", haunt.anchor.position);
        } else {
          this.audio.trigger(haunt.soundProfile, haunt.anchor.position);
          if (Math.random() < 0.58) this.audio.trigger("breath", haunt.anchor.position);
          if (Math.random() < 0.32) this.audio.trigger("heartbeat", this.player.position.clone().add(new THREE.Vector3(0, 0, -0.3)));
        }
        haunt.nextCueAt = this.state.loopTime + haunt.cueInterval + Math.random() * 0.6;
      }
      if (this.state.debugReveal) this.refreshDebugHighlight();
    }

    const mirrorHaunt = this.corridor.mirrorHaunt;
    if (mirrorHaunt?.target) {
      const { target, variant, overlay, aggressive, driftSeed } = mirrorHaunt;
      if (variant === "away") {
        target.rotation.y += Math.sin(this.state.loopTime * 1.3 + driftSeed) * delta * 0.08;
      }
      if (variant === "delayed") {
        const delayedPose =
          [...this.corridor.reflectionHistory].reverse().find((entry) => this.state.loopTime - entry.loopTime > 0.55) ??
          this.corridor.reflectionHistory[0];
        if (delayedPose) {
          this.drawMirrorReflection(target, delayedPose, {
            faceColor: "#d9ddde",
            featureColor: "#202327",
          });
        }
      }
      if (variant === "frozen" && mirrorHaunt.frozenPose) {
        this.drawMirrorReflection(target, mirrorHaunt.frozenPose, {
          faceColor: "#d7d2ca",
          featureColor: "#2c2022",
          mouthColor: "#53151f",
          mouthWidth: 5,
        });
      }
      if (variant === "mismatch") {
        this.drawMirrorReflection(
          target,
          {
            position: this.player.position.clone().add(new THREE.Vector3(Math.sin(this.state.loopTime * 1.4) * 0.35, 0, 0)),
            yaw: this.player.yaw + Math.PI * 0.25,
          },
          {
            faceColor: "#d8dcdf",
            featureColor: "#17181b",
            mouthColor: "#172027",
          },
        );
      }
      if (variant === "entity" && overlay) {
        overlay.position.y = -0.04 + Math.sin(this.state.loopTime * 2.7 + driftSeed) * 0.05;
        overlay.position.x = Math.sin(this.state.loopTime * 1.6 + driftSeed) * 0.08;
        const lookedAt = this.isPropLookedAt(target, 0.16);
        const distance = this.player.position.distanceTo(target.position);
        if (!mirrorHaunt.scareTriggered && aggressive && lookedAt && distance < 2.8) {
          this.triggerJumpscare("burst");
          this.audio.trigger("shriek", target.position);
          mirrorHaunt.scareTriggered = true;
        }
      }
      if (variant === "smile" && this.state.loopTime >= mirrorHaunt.nextCueAt) {
        this.audio.trigger(aggressive ? "whisper" : "breath", target.position);
        mirrorHaunt.nextCueAt = this.state.loopTime + (aggressive ? 1.2 : 2.1);
      }
      if (variant === "entity" && this.state.loopTime >= mirrorHaunt.nextCueAt) {
        this.audio.trigger("whisper", target.position);
        this.audio.trigger("heartbeat", target.position);
        mirrorHaunt.nextCueAt = this.state.loopTime + 1.5;
      }
      if (variant === "void" && this.state.loopTime >= mirrorHaunt.nextCueAt) {
        this.audio.trigger("buzz", target.position);
        mirrorHaunt.nextCueAt = this.state.loopTime + 2.2;
      }
    }
  }

  updateEntity(delta) {
    if (!this.corridor.currentEntity) return;
    const entity = this.corridor.currentEntity;
    const params = entity.params;
    const target = entity.group.position;
    const toEntity = target.clone().sub(this.player.position);
    const distance = toEntity.length();
    const angleToEntity = Math.atan2(toEntity.x, -toEntity.z);
    const visible = Math.abs(angleDelta(angleToEntity, this.player.yaw)) < 0.34;
    entity.lookedAt = visible && distance < 20;
    if (entity.lookedAt) entity.observedTime += delta;
    entity.cueCooldown = Math.max(0, entity.cueCooldown - delta);
    entity.group.rotation.y +=
      Math.sin(this.state.loopTime * (1.4 + entity.escalationLevel * 0.2) + entity.driftSeed) *
      delta *
      params.swayAmount *
      0.12;

    if (entity.anomalyId === "angel-statue") {
      if (!entity.statueState) {
        entity.statueState = { stareTime: 0 };
      }
      const blackoutPressure = this.state.supportAnomalies.some((entry) => entry.id === "light-flicker");
      const isBlinking = this.state.blinkTimer > 0;

      if ((!entity.lookedAt || isBlinking) && this.state.loopTime >= entity.nextAdvanceAt) {
        entity.statueState.stareTime = 0;
        const stepDistance = 1.25 + entity.escalationLevel * 0.45 + (blackoutPressure ? 0.4 : 0);
        target.z += stepDistance;
        target.x += clamp((this.player.position.x - target.x) * 0.45, -0.24, 0.24);
        entity.nextAdvanceAt = this.state.loopTime + Math.max(0.08, 0.4 - entity.escalationLevel * 0.1);
      }
      if (entity.lookedAt && !isBlinking) {
        entity.statueState.stareTime += delta;
        entity.group.rotation.y += Math.sin(this.state.loopTime * 24 + entity.driftSeed) * delta * 0.12;

        if (entity.statueState.stareTime > 1.5) {
          const corruption = clamp((entity.statueState.stareTime - 1.5) / 2.0, 0, 1);
          if (Math.random() < corruption * 0.2 && this.state.gaslightTimer === 0) {
            this.state.gaslightTimer = 0.15; // Quick control inversion glitch
            this.audio.trigger("murmur", target);
          }
          if (corruption > 0 && Math.random() < corruption * 0.1) {
            this.state.blinkTimer = 0.08; // Forced blink to let it move
          }
          // Camera shake based on stare time
          this.camera.rotation.z += (Math.random() - 0.5) * 0.05 * corruption;
        }
      }
      if (entity.cueCooldown === 0 && distance < 12) {
        this.audio.trigger("stone drag", target);
        if (distance < 8) this.audio.trigger("heartbeat", target);
        entity.cueCooldown = 0.9 - entity.escalationLevel * 0.12;
      }
      if (distance < 6.8 && entity.params.behaviorRule !== "closer-mannequin") {
        this.state.freezeTimer = Math.max(this.state.freezeTimer, 0.2 + entity.escalationLevel * 0.08);
      }
      if (!entity.scareTriggered && entity.params.behaviorRule !== "closer-mannequin" && distance < entity.params.jumpscareDistance) {
        this.triggerJumpscare("full");
        this.audio.trigger("shriek", target);
        this.audio.trigger("sting", target);
        this.audio.trigger("murmur", target);
        this.scene.fog.density = 0.12;
        if (entity.freezeOnReveal) this.state.freezeTimer = 1.5 + entity.escalationLevel * 0.2;
        entity.scareTriggered = true;
        entity.group.position.copy(this.player.position).add(new THREE.Vector3(0, 0, -0.82).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.player.yaw));
        entity.group.lookAt(this.player.position);
      }
    } else if (entity.anomalyId === "turnaround-apparition") {
      const turnedAround = Math.abs(angleDelta(this.player.yaw, Math.PI)) < 1.0;
      if (turnedAround) {
        if (!entity.turnedActive) {
          entity.turnedActive = true;
          entity.revealTimer = entity.params.revealHoldTime + entity.escalationLevel * 0.45;
        } else {
          entity.revealTimer = Math.max(entity.revealTimer, 0.55);
        }
      }
      if (entity.turnedActive) {
        entity.revealTimer = Math.max(0, entity.revealTimer - delta);
        entity.group.visible = turnedAround || entity.revealTimer > 0;
        target.z -= delta * (entity.params.approachSpeed + entity.escalationLevel * 0.65);
        target.x += Math.sin(this.state.loopTime * 2.3 + entity.driftSeed) * delta * 0.4;
        if (entity.cueCooldown === 0) {
          this.audio.trigger("sting", target);
          if (entity.escalationLevel > 0 || entity.revealTimer < 0.9) this.audio.trigger("whisper", target);
          entity.cueCooldown = Math.max(0.45, 1.25 - entity.escalationLevel * 0.22);
        }
        if (!entity.scareTriggered && distance < entity.params.jumpscareDistance) {
          this.triggerJumpscare("full");
          this.audio.trigger("shriek", target);
          this.audio.trigger("heartbeat", target);
          entity.scareTriggered = true;
          entity.group.position.copy(this.player.position).add(new THREE.Vector3(0, 0, -0.9).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.player.yaw));
        }
      } else {
        entity.group.visible = false;
      }
      if (entity.turnedActive && !turnedAround && entity.revealTimer <= 0 && distance < 7.5) {
        entity.group.visible = false;
      }
    } else if (entity.anomalyId === "door-leaner") {
      if (entity.cueCooldown === 0 && distance < 10) {
        this.audio.trigger("knock", target);
        if (distance < 7.5) this.audio.trigger("murmur", target);
        entity.cueCooldown = 1.8 - entity.escalationLevel * 0.2;
      }
      if (entity.jumpscare && !entity.scareTriggered && distance < entity.params.jumpscareDistance) {
        this.triggerJumpscare("entity");
        this.audio.trigger("shriek", target);
        entity.scareTriggered = true;
        const side = Math.sign(target.x) || 1;
        const offset = new THREE.Vector3(side * 0.72, 0, -0.7).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.player.yaw);
        entity.group.position.copy(this.player.position).add(offset);
        entity.group.position.y = 0;
        entity.group.position.x = clamp(
          entity.group.position.x,
          -this.corridor.width / 2 + 0.42,
          this.corridor.width / 2 - 0.42,
        );
        entity.group.rotation.y = this.player.yaw + (side < 0 ? Math.PI / 2 : -Math.PI / 2);
      }
    } else if (entity.anomalyId === "ceiling-crawler") {
      if (!entity.lookedAt || this.state.supportAnomalies.some((entry) => entry.id === "light-flicker")) {
        target.z += delta * (entity.params.approachSpeed + entity.escalationLevel * 0.55);
      }
      target.x += Math.sin(this.state.loopTime * 3.6 + entity.driftSeed) * delta * 0.8;
      target.y = this.corridor.height - 0.24 + Math.sin(this.state.loopTime * 5 + entity.driftSeed) * 0.05;
      if (entity.cueCooldown === 0 && distance < 11) {
        this.audio.trigger("metal scrape", target);
        if (entity.escalationLevel > 0) this.audio.trigger("whisper", target);
        entity.cueCooldown = Math.max(0.4, 1.05 - entity.escalationLevel * 0.18);
      }
      if (entity.jumpscare && !entity.scareTriggered && distance < entity.params.jumpscareDistance) {
        this.triggerJumpscare("full");
        this.audio.trigger("shriek", target);
        entity.scareTriggered = true;
        entity.group.position.copy(this.player.position).add(new THREE.Vector3(0, 1.1, -0.55).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.player.yaw));
      }
    } else if (entity.anomalyId === "dont-look-entity") {
      // The player MUST look down at their feet to pass.
      const isLookingDown = this.player.pitch < -0.4;

      if (!isLookingDown && distance < 6.5 && !entity.scareTriggered) {
        // If they are not looking down and are close, they die.
        this.triggerJumpscare("full");
        this.audio.trigger("shriek", target);

        // Custom face-filling jumpscare position
        entity.group.position.copy(this.player.position).add(new THREE.Vector3(0, 0, -0.85).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.player.yaw));
        entity.group.position.y = this.player.position.y - 0.4; // Center on screen
        entity.group.rotation.y = this.player.yaw + Math.PI;

        entity.scareTriggered = true;
      }

      if (entity.cueCooldown === 0 && distance < 14) {
        this.audio.trigger("heavy breathing", target);
        if (distance < 7) this.audio.trigger("murmur", target);
        entity.cueCooldown = 1.2 - entity.escalationLevel * 0.15;
      }
    } else {
      if (entity.params.behaviorRule === "move when not observed" && !entity.lookedAt) {
        target.z += delta * (1.2 + entity.escalationLevel * 0.45);
      }
      if (entity.params.behaviorRule === "follow at distance" && distance > 6) {
        target.z += delta * (0.9 + entity.escalationLevel * 0.3);
      }
      if (entity.params.behaviorRule === "appear when player turns around") {
        const facingForward = Math.abs(angleDelta(this.player.yaw, 0)) < 0.85;
        entity.group.visible = !facingForward;
      }
      if (entity.params.behaviorRule === "disappear when approached" && distance < 5.4) {
        entity.group.visible = false;
      }
      if (entity.visibility === "subtle") {
        entity.group.visible = entity.group.visible && distance > 7;
      }
      if (distance < 12 && this.state.loopTime % 1.4 < delta) {
        this.audio.trigger(entity.params.soundProfile, target);
      }
      if (entity.jumpscare && !entity.scareTriggered && distance < entity.params.jumpscareDistance) {
        this.triggerJumpscare("entity");
        this.audio.trigger("shriek", target);
        entity.scareTriggered = true;
        const offset =
          entity.params.jumpscareStyle === "side"
            ? new THREE.Vector3(0.7, 0, -0.8)
            : new THREE.Vector3(0, 0, -0.95);
        entity.group.position.copy(this.player.position).add(offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.player.yaw));
      }
    }
  }

  collectBehaviorSample(delta) {
    const yawVelocity = angleDelta(this.player.yaw, this.player.previousYaw) / Math.max(delta, 0.001);
    const speed = this.player.velocity.length();
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() > 0) {
      forward.normalize();
    } else {
      forward.set(0, 0, -1);
    }
    const forwardVelocity = this.player.velocity.dot(forward);
    const lookBackActive = Math.abs(angleDelta(this.player.yaw, Math.PI)) < 0.95;

    let lookingAtMirror = false;
    this.corridor.mirrors.forEach(mirror => {
      if (!mirror.visible) return;
      const dir = mirror.position.clone().sub(this.player.position);
      const angle = Math.atan2(dir.x, -dir.z);
      if (Math.abs(angleDelta(angle, this.player.yaw)) < 0.35) {
        lookingAtMirror = true;
      }
    });

    const wallDistance = Math.min(
      Math.abs(this.player.position.x - (-this.corridor.width / 2)),
      Math.abs(this.player.position.x - (this.corridor.width / 2))
    );

    let anomalyDistance = null;
    let lookingAtAnomaly = false;

    if (this.corridor.currentEntity?.group.visible) {
      anomalyDistance = this.player.position.distanceTo(this.corridor.currentEntity.group.position);
      const dir = this.corridor.currentEntity.group.position.clone().sub(this.player.position);
      const angle = Math.atan2(dir.x, -dir.z);
      lookingAtAnomaly = Math.abs(angleDelta(angle, this.player.yaw)) < 0.28;
    } else if (this.corridor.watcherPortrait?.target?.visible) {
      anomalyDistance = this.player.position.distanceTo(this.corridor.watcherPortrait.target.position);
      const dir = this.corridor.watcherPortrait.target.position.clone().sub(this.player.position);
      const angle = Math.atan2(dir.x, -dir.z);
      lookingAtAnomaly = Math.abs(angleDelta(angle, this.player.yaw)) < 0.3;
    } else if (this.corridor.audioHaunt?.anchor) {
      anomalyDistance = this.player.position.distanceTo(this.corridor.audioHaunt.anchor.position);
      const dir = this.corridor.audioHaunt.anchor.position.clone().sub(this.player.position);
      const angle = Math.atan2(dir.x, -dir.z);
      lookingAtAnomaly = Math.abs(angleDelta(angle, this.player.yaw)) < 0.34;
    } else if (this.corridor.changedProps.size > 0) {
      const changed = this.corridor.props.find((prop) => this.corridor.changedProps.has(prop.userData.id) && prop.visible);
      if (changed) {
        anomalyDistance = this.player.position.distanceTo(changed.position);
        const dir = changed.position.clone().sub(this.player.position);
        const angle = Math.atan2(dir.x, -dir.z);
        lookingAtAnomaly = Math.abs(angleDelta(angle, this.player.yaw)) < 0.34;
      }
    }

    this.behaviorAnalyzer.observe(delta, {
      speed,
      yawVelocity,
      forwardVelocity,
      anomalyDistance,
      lookingAtAnomaly,
      lookBackActive,
      lookingAtMirror,
      wallDistance,
    });
    this.player.previousYaw = this.player.yaw;
    this.player.lastForwardVelocity = forwardVelocity;
  }

  finishRun() {
    const summary = this.fearModel.summarize();
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.state.mode = "completed";
    this.state.completedRun = true;
    this.ui.endingTitle.textContent = "Final corridor survived";
    this.ui.endingLines.innerHTML = summary
      .slice(0, 4)
      .map((entry) => `<div>${formatTag(entry.tag)}: ${entry.value}%</div>`)
      .join("");
    this.ui.ending.classList.remove("hidden");
    this.ui.hud.classList.add("hidden");
    this.ui.hintBar.classList.add("hidden");
    this.ui.jumpscareOverlay.classList.add("hidden");

    if (this.vrEnding) {
      this.vrEnding.visible = true;
      this.playerGroup.position.set(0, 0, 7.8);
      this.playerGroup.rotation.set(0, 0, 0);
      this.player.yaw = 0;
      this.player.pitch = 0;
      this.player.position.set(0, 0, 7.8);
    }
  }

  resolveDecision(returnedToEntrance) {
    const wasCorrect = returnedToEntrance ? this.state.anomalyPresent : !this.state.anomalyPresent;
    this.state.lastOutcome = wasCorrect ? "Correct" : "Incorrect";
    const record = this.behaviorAnalyzer.completeLoop({
      decision: returnedToEntrance ? "return-to-entrance" : "continue-forward",
      correct: wasCorrect,
      anomalyPresent: this.state.anomalyPresent,
    });
    this.memorySystem.remember(record);
    this.fearModel.updateOnline(record);
    this.state.fearSummary = this.fearModel.summarize();

    if (wasCorrect) {
      this.state.failedAttemptsOnLoop = 0;
      this.state.loop += 1;
      this.state.successfulLoops += 1;
      this.audio.trigger("footstep", new THREE.Vector3(0, 0, -2));
    } else {
      this.state.failedAttemptsOnLoop += 1;
      this.audio.trigger("metal scrape", new THREE.Vector3((Math.random() - 0.5) * 2, 0, -4));
    }

    this.state.attemptSerial += 1;
    if (this.fearModel.trained) {
      void this.saveLearnedProfile();
    }
    if (wasCorrect && this.state.phase === "finale") {
      this.finishRun();
      return;
    }
    this.resetPlayer();
    this.startLoop();
  }

  triggerUIGlitch() {
    if (this.state.glitchActive) return;
    this.state.glitchActive = true;
    this.updateUI();
    this.audio.trigger("buzz", this.camera.getWorldPosition(new THREE.Vector3()));
  }

  updateUI() {
    this.ui.fearPanel.classList.toggle("hidden", !this.fearModel.trained && this.state.mode !== "finale");
    this.ui.loop.textContent = `${this.state.loop}`;
    this.ui.phase.textContent =
      this.state.phase === "observation"
        ? "Observation"
        : this.state.phase === "training"
          ? "Learning"
          : this.state.phase === "adaptive"
            ? "Testing"
            : "Unknown";

    if (this.state.glitchActive) {
      const messages = ["I SEE YOU", "DONT TURN AROUND", "TRAPPED", "LOOK CLOSER", "IT IS BEHIND YOU"];
      this.ui.phase.textContent = messages[Math.floor(Math.random() * messages.length)];
      this.ui.phase.style.color = "#ce4c4c";
      this.ui.phase.style.cssText += "animation: jumpscare-pulse 0.1s infinite;";
      setTimeout(() => {
        this.state.glitchActive = false;
        this.ui.phase.style.color = "";
        this.ui.phase.style.animation = "";
        this.updateUI(); // Reset text
      }, 400 + Math.random() * 800);
    }

    this.ui.outcome.textContent = this.state.lastOutcome;
    this.ui.presence.textContent =
      this.state.phase === "observation"
        ? "Learn the baseline"
        : this.state.trustDirective?.betrayal
          ? "Betray the learned rules"
          : this.state.trustDirective?.trustBuild
            ? "Rebuild trust"
            : this.state.anomalyPresent
              ? "The hall may be lying"
              : "Trust is unstable";
    this.ui.goal.textContent = this.state.goalText;
    let contextText =
      this.state.phase === "adaptive"
        ? this.input.pointerLocked
          ? "Forward exit means clear. Entrance means anomaly. Some later loops will bait you with false patterns."
          : this.input.pointerLockStatus
        : this.input.pointerLocked
          ? "Forward through the far exit if nothing changed. Turn around and go back through the entrance if you notice an anomaly."
          : this.input.pointerLockStatus;
    if (this.state.debugReveal) {
      const answer = this.state.anomalyPresent ? "ANOMALY door" : "NO ANOMALY door";
      const target = this.state.anomalyPresent ? this.corridor.activeAnomalyTarget?.label ?? this.state.anomaly?.id ?? "environment anomaly" : "none";
      contextText = `DEV: Answer = ${answer}. Target = ${target}. Press K to hide debug view.`;
    } else if (this.state.directorLine) {
      contextText = `${contextText} ${this.state.directorLine}`;
    }
    this.ui.context.textContent = contextText;
    this.ui.fearGrid.innerHTML = "";
    const summary = (this.state.finalFearSummary.length ? this.state.finalFearSummary : this.state.fearSummary).slice(0, 6);
    const list = summary.length
      ? summary
      : FEAR_TAGS.map((tag) => ({
        tag,
        value: Math.round((this.fearModel.profile[tag] ?? 0.3) * 100),
      }));
    list.forEach((entry) => {
      const row = document.createElement("div");
      row.className = "status-row";
      row.innerHTML = `<span class="control-label">${formatTag(entry.tag)}</span><strong>${entry.value}%</strong>`;
      this.ui.fearGrid.appendChild(row);
    });
    this.updateVRHUD();
  }

  updateVRHUD() {
    if (!this.vrHud) return;
    this.vrHud.group.visible = this.renderer.xr.isPresenting;
    if (!this.renderer.xr.isPresenting) return;

    const drawText = (uiElement, text, fontSize, color, align) => {
      const { canvas, texture } = uiElement;
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = color;
      ctx.font = `bold ${fontSize}px sans-serif`;
      ctx.textAlign = align;
      ctx.textBaseline = "middle";
      const x = align === "left" ? 10 : align === "right" ? canvas.width - 10 : canvas.width / 2;
      ctx.fillText(text, x, canvas.height / 2);
      texture.needsUpdate = true;
    };

    drawText(this.vrHud.loopText, `Loop: ${this.state.loop}`, 64, "#ffffff", "left");

    let phaseStr = this.state.phase === "observation" ? "Observation" :
      this.state.phase === "training" ? "Learning" :
        this.state.phase === "adaptive" ? "Testing" : "Unknown";

    if (this.state.glitchActive) phaseStr = "I SEE YOU";
    const phaseColor = this.state.glitchActive ? "#ce4c4c" : "#ffffff";
    drawText(this.vrHud.phaseText, phaseStr, 56, phaseColor, "right");

    const presence = this.state.anomalyPresent ? "ANOMALY POSSIBLE" : "CLEAR POSSIBLE";
    drawText(this.vrHud.centerText, `Presence: ${presence}`, 42, "#aaaaaa", "center");
  }

  render() {
    if (this.renderer.xr.isPresenting) {
      const inMenu = this.state.mode === "menu" || this.state.mode === "ending";
      this.controllers.forEach(c => {
        const laser = c.getObjectByName("laser");
        if (laser) laser.visible = inMenu;
      });

      if (this.ui.atmosphereOverlay) this.ui.atmosphereOverlay.style.opacity = "0";
      this.renderer.render(this.scene, this.camera);
    } else {
      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }
  }

  advanceTime(ms) {
    const steps = Math.max(1, Math.round(ms / (1000 / 60)));
    for (let i = 0; i < steps; i += 1) {
      this.update(FIXED_DT);
    }
    this.render();
  }

  renderGameToText() {
    const entity = this.corridor.currentEntity;
    return JSON.stringify({
      mode: this.state.mode,
      phase: this.state.phase,
      coordinateSystem: "Three.js right-handed; x left/right, y up, z decreases toward the far exit.",
      player: {
        x: Number(corridorText(this.player.position.x)),
        y: Number(corridorText(this.player.position.y)),
        z: Number(corridorText(this.player.position.z)),
        yaw: Number(corridorText(this.player.yaw)),
        pitch: Number(corridorText(this.player.pitch)),
      },
      pointerLocked: this.input.pointerLocked,
      debugReveal: this.state.debugReveal,
      difficulty: this.state.difficulty,
      loop: this.state.loop,
      trustDirective: this.state.trustDirective?.note ?? "none",
      anomalyPresent: this.state.anomalyPresent,
      activeAnomaly: this.state.anomaly?.id ?? "none",
      supportAnomalies: this.state.supportAnomalies.map((entry) => entry.id),
      freezeTimer: Number(corridorText(this.state.freezeTimer)),
      correctDoor: this.state.anomalyPresent ? "ANOMALY" : "NO ANOMALY",
      anomalyTarget: this.corridor.activeAnomalyTarget?.label ?? "none",
      changedProps: this.corridor.changedProps.size,
      currentObjective: this.state.goalText,
      fearProfile: Object.fromEntries(
        FEAR_TAGS.map((tag) => [tag, Number((this.fearModel.profile[tag] ?? 0).toFixed(2))]),
      ),
      topPredictedAnomalies: Object.entries(this.fearModel.predictAnomalyScores())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id, score]) => ({ id, score: Number(score.toFixed(2)) })),
      visibleEntity: entity
        ? {
          visible: entity.group.visible,
          x: Number(corridorText(entity.group.position.x)),
          z: Number(corridorText(entity.group.position.z)),
          movementStyle: entity.params.movementStyle,
          behaviorRule: entity.params.behaviorRule,
        }
        : null,
    });
  }
}
