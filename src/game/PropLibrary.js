import * as THREE from "three";
import { createSeededRandom } from "./utils.js";

function makePosterTexture(seed, mood = "neutral") {
  const random = createSeededRandom(seed);
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = mood === "altered" ? "#5e5350" : "#d8d0bb";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = mood === "altered" ? "#1a1617" : "#26211e";
  ctx.fillRect(18, 18, canvas.width - 36, canvas.height - 36);
  ctx.fillStyle = "#e6d8b9";
  const faceY = mood === "altered" ? 146 : 166;
  ctx.beginPath();
  ctx.ellipse(canvas.width / 2, faceY, 56, mood === "altered" ? 80 : 74, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#302728";
  const eyeCount = mood === "altered" ? 4 : 2;
  for (let i = 0; i < eyeCount; i += 1) {
    const x = canvas.width / 2 - 26 + i * (eyeCount === 4 ? 18 : 52) + (random() - 0.5) * 6;
    const y = faceY - 14 + (random() - 0.5) * 8;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#302728";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(canvas.width / 2, faceY + 20, 24, 0.1, Math.PI - 0.1, mood === "altered");
  ctx.stroke();
  ctx.fillStyle = mood === "altered" ? "#af654f" : "#8f7b66";
  ctx.fillRect(36, 282, canvas.width - 72, 42);
  ctx.fillStyle = "#f6efe8";
  ctx.font = "bold 24px Georgia";
  ctx.fillText(mood === "altered" ? "KEEP LOOKING" : "RESIDENTS' NOTICE", 44, 310);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function makeBulletinTexture(seed, variant = "normal") {
  const random = createSeededRandom(seed * 29 + variant.length * 41);
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const cork = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  cork.addColorStop(0, variant === "altered" ? "#624955" : "#78654c");
  cork.addColorStop(1, variant === "altered" ? "#493543" : "#5c4a38");
  ctx.fillStyle = cork;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 180; i += 1) {
    ctx.fillStyle = `rgba(40, 24, 14, ${0.03 + random() * 0.06})`;
    ctx.fillRect(random() * 256, random() * 256, 2 + random() * 4, 1 + random() * 3);
  }
  const cards = [
    { x: 20, y: 18, w: 96, h: 54, color: "#e8dcc7", title: variant === "altered" ? "WATCH" : "RESIDENTS", lines: 3 },
    { x: 136, y: 24, w: 82, h: 46, color: "#d8ddcf", title: variant === "altered" ? "LOOK" : "NOTICE", lines: 2 },
    { x: 30, y: 92, w: 70, h: 94, color: "#d7d2b9", title: "MAP", lines: 5 },
    { x: 118, y: 94, w: 104, h: 58, color: "#e5d7d0", title: variant === "altered" ? "RETURN" : "MAINT.", lines: 4 },
    { x: 118, y: 166, w: 92, h: 54, color: "#d8d5c8", title: variant === "altered" ? "STILL" : "QUIET", lines: 3 },
    { x: 24, y: 194, w: 76, h: 34, color: "#d4dcbf", title: variant === "altered" ? "HUSH" : "MAIL", lines: 2 },
  ];
  cards.forEach((card) => {
    ctx.save();
    ctx.translate(card.x + card.w / 2, card.y + card.h / 2);
    ctx.rotate((random() - 0.5) * 0.08);
    ctx.fillStyle = card.color;
    ctx.fillRect(-card.w / 2, -card.h / 2, card.w, card.h);
    ctx.strokeStyle = "rgba(25,20,16,0.18)";
    ctx.strokeRect(-card.w / 2, -card.h / 2, card.w, card.h);
    ctx.fillStyle = "#5d5148";
    ctx.font = "bold 10px Georgia";
    ctx.fillText(card.title, -card.w / 2 + 8, -card.h / 2 + 14);
    for (let index = 0; index < card.lines; index += 1) {
      ctx.fillStyle = `rgba(72,72,72,${0.26 + random() * 0.18})`;
      ctx.fillRect(-card.w / 2 + 8, -card.h / 2 + 22 + index * 10, card.w * (0.35 + random() * 0.45), 4);
    }
    ctx.fillStyle = variant === "altered" ? (random() < 0.6 ? "#a92839" : "#3b556b") : random() < 0.4 ? "#9e4343" : "#3b556b";
    ctx.beginPath();
    ctx.arc(-card.w / 2 + 10 + random() * (card.w - 20), -card.h / 2 + 8 + random() * 10, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
  if (random() < 0.65) {
    ctx.strokeStyle = "rgba(64,70,84,0.45)";
    ctx.lineWidth = 2;
    ctx.strokeRect(38, 104, 54, 68);
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      ctx.moveTo(42, 114 + i * 12);
      ctx.lineTo(86, 114 + i * 12 + (random() - 0.5) * 8);
      ctx.stroke();
    }
  }
  if (variant === "altered") {
    ctx.strokeStyle = "rgba(155, 25, 43, 0.68)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(182, 121, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(46, 218);
    ctx.lineTo(92, 212);
    ctx.lineTo(138, 170);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function makeMirrorTexture(seed, variant = "normal") {
  const random = createSeededRandom(seed * 17 + variant.length * 31);
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, variant === "void" ? "#030507" : "#6e8a95");
  gradient.addColorStop(1, variant === "void" ? "#010102" : "#1b2830");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  for (let i = 0; i < 10; i += 1) {
    ctx.beginPath();
    const y = 24 + i * 32 + random() * 8;
    ctx.moveTo(18, y);
    ctx.lineTo(canvas.width - 18, y + random() * 8 - 4);
    ctx.stroke();
  }
  if (variant === "void") {
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    return texture;
  }

  const centerX = canvas.width / 2;
  const centerY = 154;
  if (variant === "entity") {
    ctx.fillStyle = "rgba(10,12,15,0.92)";
    ctx.beginPath();
    ctx.ellipse(centerX, centerY + 28, 46, 110, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f1d0c0";
    ctx.beginPath();
    ctx.arc(centerX - 12, centerY - 10, 6, 0, Math.PI * 2);
    ctx.arc(centerX + 12, centerY - 10, 6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = variant === "away" ? "#d6d9de" : "#ece3d4";
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, 52, 84, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2d2727";
    if (variant === "away") {
      ctx.beginPath();
      ctx.arc(centerX + 16, centerY - 10, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#2d2727";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(centerX + 14, centerY + 12);
      ctx.lineTo(centerX + 34, centerY + 20);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(centerX - 20, centerY - 14, 7, 0, Math.PI * 2);
      ctx.arc(centerX + 20, centerY - 14, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = variant === "smile" ? "#7a0f18" : "#2d2727";
      ctx.lineWidth = variant === "smile" ? 7 : 5;
      ctx.beginPath();
      ctx.arc(centerX, centerY + 24, 28, 0.12, Math.PI - 0.12, false);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function simpleMaterial(color, roughness = 0.8, metalness = 0.12) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function createCylinder(radiusTop, radiusBottom, height, color) {
  return new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 12), simpleMaterial(color));
}

function createBox(size, color) {
  const [x, y, z] = size;
  return new THREE.Mesh(new THREE.BoxGeometry(x, y, z), simpleMaterial(color));
}

export class PropLibrary {
  constructor() {
    this.posterCache = new Map();
    this.bulletinCache = new Map();
    this.mirrorCache = new Map();
  }

  getPosterTexture(seed, mood) {
    const key = `${seed}:${mood}`;
    if (!this.posterCache.has(key)) {
      this.posterCache.set(key, makePosterTexture(seed, mood));
    }
    return this.posterCache.get(key);
  }

  getBulletinTexture(seed, variant = "normal") {
    const key = `${seed}:${variant}`;
    if (!this.bulletinCache.has(key)) {
      this.bulletinCache.set(key, makeBulletinTexture(seed, variant));
    }
    return this.bulletinCache.get(key);
  }

  getMirrorTexture(seed, variant = "normal") {
    const key = `${seed}:${variant}`;
    if (!this.mirrorCache.has(key)) {
      this.mirrorCache.set(key, makeMirrorTexture(seed, variant));
    }
    return this.mirrorCache.get(key);
  }

  createProp(definition) {
    const group = new THREE.Group();
    const { type, variationSeed } = definition;
    switch (type) {
      case "door": {
        const slab = createBox([1.1, 2.28, 0.025], "#5f4536");
        slab.position.set(0, 1.14, 0.005);
        group.add(slab);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 12), simpleMaterial("#c4ab7f", 0.3, 0.6));
        knob.position.set(0.36, 1.02, 0.03);
        group.add(knob);
        group.userData.doorNodes = { slab, knob };
        group.userData.doorDefault = {
          knobPosition: knob.position.clone(),
        };
        break;
      }
      case "poster":
      case "painting": {
        const frame = createBox([0.9, 1.3, 0.06], type === "painting" ? "#3b2d24" : "#ede2ca");
        const art = new THREE.Mesh(
          new THREE.PlaneGeometry(0.78, 1.18),
          new THREE.MeshStandardMaterial({
            map: this.getPosterTexture(variationSeed, "neutral"),
            roughness: 0.92,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          }),
        );
        art.position.z = 0.04;
        group.add(frame, art);
        group.userData.artNodes = { frame, art };
        break;
      }
      case "chair": {
        const seat = createBox([0.58, 0.1, 0.58], "#7f5d4a");
        seat.position.y = 0.5;
        const back = createBox([0.58, 0.68, 0.1], "#7f5d4a");
        back.position.set(0, 0.84, -0.24);
        group.add(seat, back);
        [
          [-0.2, 0.24, -0.2],
          [0.2, 0.24, -0.2],
          [-0.2, 0.24, 0.2],
          [0.2, 0.24, 0.2],
        ].forEach(([x, y, z]) => {
          const leg = createBox([0.08, 0.48, 0.08], "#41342d");
          leg.position.set(x, y, z);
          group.add(leg);
        });
        break;
      }
      case "bench": {
        const top = createBox([1.6, 0.14, 0.44], "#7a5a46");
        top.position.y = 0.54;
        const frontRail = createBox([1.36, 0.06, 0.08], "#5b4335");
        frontRail.position.set(0, 0.34, 0.18);
        const backRail = createBox([1.36, 0.06, 0.08], "#5b4335");
        backRail.position.set(0, 0.34, -0.18);
        group.add(top, frontRail, backRail);
        [-0.68, 0.68].forEach((x) => {
          const leg = createBox([0.12, 0.52, 0.12], "#39302b");
          leg.position.set(x, 0.26, 0);
          group.add(leg);
        });
        break;
      }
      case "plant": {
        const pot = createCylinder(0.24, 0.28, 0.34, "#8a5c44");
        pot.position.y = 0.17;
        const stem = createCylinder(0.05, 0.06, 0.8, "#476844");
        stem.position.y = 0.68;
        group.add(pot, stem);
        for (let i = 0; i < 6; i += 1) {
          const leaf = createBox([0.12, 0.42, 0.04], "#658a54");
          leaf.position.set(Math.sin((i / 6) * Math.PI * 2) * 0.12, 1 + (i % 2) * 0.12, Math.cos((i / 6) * Math.PI * 2) * 0.12);
          leaf.rotation.z = (i / 6) * Math.PI * 0.5;
          leaf.rotation.x = 0.4;
          group.add(leaf);
        }
        break;
      }
      case "trashCan": {
        const bin = createCylinder(0.26, 0.22, 0.66, "#506271");
        bin.position.y = 0.33;
        group.add(bin);
        break;
      }
      case "mailbox": {
        const box = createBox([0.64, 0.84, 0.24], "#6f787a");
        box.position.y = 0.42;
        group.add(box);
        break;
      }
      case "extinguisher": {
        const bracket = createBox([0.18, 0.38, 0.04], "#74797d");
        bracket.position.set(0, 0.42, -0.06);
        const body = createCylinder(0.12, 0.12, 0.62, "#b53933");
        body.position.set(0, 0.31, 0.02);
        const hose = createBox([0.2, 0.06, 0.06], "#202326");
        hose.position.set(0.08, 0.54, 0.02);
        group.add(bracket, body, hose);
        break;
      }
      case "alarmBox":
      case "elevatorPanel": {
        const box = createBox([0.32, 0.52, 0.08], type === "alarmBox" ? "#b1543f" : "#8f989f");
        box.position.y = 0.26;
        group.add(box);
        break;
      }
      case "bulletinBoard": {
        const frame = createBox([1.4, 0.96, 0.08], "#5b4b3e");
        const board = new THREE.Mesh(
          new THREE.PlaneGeometry(1.24, 0.8),
          new THREE.MeshStandardMaterial({
            map: this.getBulletinTexture(variationSeed, "normal"),
            roughness: 0.94,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          }),
        );
        board.position.z = 0.05;
        group.add(frame, board);
        group.userData.boardNodes = { frame, board };
        break;
      }
      case "mirror": {
        const frame = createBox([0.82, 1.42, 0.06], "#b7b7bf");
        const glass = new THREE.Mesh(
          new THREE.PlaneGeometry(0.7, 1.3),
          new THREE.MeshStandardMaterial({
            color: "#8fb0ba",
            metalness: 0.7,
            roughness: 0.18,
            emissive: "#172329",
            emissiveIntensity: 0.14,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          }),
        );
        glass.position.z = 0.04;
        group.add(frame, glass);
        group.userData.mirrorNodes = { frame, glass };
        break;
      }
      case "sign": {
        const board = createBox([0.62, 0.24, 0.04], "#2f3d46");
        group.add(board);
        break;
      }
      case "camera": {
        const mount = createBox([0.08, 0.08, 0.14], "#6f7478");
        mount.position.z = -0.04;
        const arm = createBox([0.08, 0.08, 0.16], "#7b8288");
        arm.position.z = 0.08;
        const body = createBox([0.22, 0.14, 0.18], "#c2c4cc");
        body.position.z = 0.22;
        const lens = createCylinder(0.06, 0.06, 0.16, "#1a2022");
        lens.rotation.x = Math.PI / 2;
        lens.position.z = 0.33;
        group.add(mount, arm, body, lens);
        break;
      }
      case "mat": {
        const mat = createBox([1.18, 0.02, 0.72], "#45352c");
        group.add(mat);
        break;
      }
      case "boxStack": {
        const boxA = createBox([0.6, 0.42, 0.6], "#8a7155");
        boxA.position.y = 0.21;
        const boxB = createBox([0.42, 0.34, 0.42], "#9a8060");
        boxB.position.set(0.12, 0.59, -0.02);
        group.add(boxA, boxB);
        break;
      }
      case "clock": {
        const rim = new THREE.Mesh(
          new THREE.CylinderGeometry(0.31, 0.31, 0.08, 24),
          simpleMaterial("#50545a", 0.45, 0.2),
        );
        rim.rotation.x = Math.PI / 2;
        const face = new THREE.Mesh(
          new THREE.CircleGeometry(0.27, 24),
          new THREE.MeshStandardMaterial({
            color: "#f1eee4",
            roughness: 0.95,
            metalness: 0.02,
            emissive: "#2a2720",
            emissiveIntensity: 0.12,
          }),
        );
        face.position.z = 0.05;
        const hourPivot = new THREE.Group();
        hourPivot.position.z = 0.085;
        const hourHand = createBox([0.03, 0.12, 0.02], "#2a2d30");
        hourHand.position.set(0, 0.06, 0);
        hourPivot.add(hourHand);
        const minutePivot = new THREE.Group();
        minutePivot.position.z = 0.09;
        const minuteHand = createBox([0.02, 0.18, 0.02], "#2a2d30");
        minuteHand.position.set(0, 0.09, 0);
        minutePivot.add(minuteHand);
        const center = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 10), simpleMaterial("#2a2d30", 0.5, 0.1));
        center.position.z = 0.108;
        const ticks = new THREE.Group();
        for (let index = 0; index < 12; index += 1) {
          const tick = createBox([index % 3 === 0 ? 0.02 : 0.012, index % 3 === 0 ? 0.06 : 0.038, 0.01], "#4f4a43");
          const angle = (index / 12) * Math.PI * 2;
          tick.position.set(Math.sin(angle) * 0.21, Math.cos(angle) * 0.21, 0.07);
          tick.rotation.z = -angle;
          ticks.add(tick);
        }
        hourPivot.rotation.z = -Math.PI / 6;
        minutePivot.rotation.z = -Math.PI / 2;
        group.add(rim, face, ticks, hourPivot, minutePivot, center);
        group.userData.clockNodes = {
          face,
          rim,
          hourPivot,
          minutePivot,
          center,
          ticks,
        };
        group.userData.clockDefault = {
          hourRotationZ: hourPivot.rotation.z,
          minuteRotationZ: minutePivot.rotation.z,
          faceColor: "#f1eee4",
          faceEmissive: "#2a2720",
          faceEmissiveIntensity: 0.12,
          centerColor: "#2a2d30",
        };
        break;
      }
      case "light": {
        const panel = createBox([0.9, 0.08, 0.34], "#ede2c2");
        group.add(panel);
        break;
      }
      case "vent": {
        const vent = createBox([0.76, 0.08, 0.56], "#7e878f");
        group.add(vent);
        break;
      }
      case "pipe": {
        const pipe = createCylinder(0.08, 0.08, 1.2, "#61686d");
        pipe.rotation.z = Math.PI / 2;
        group.add(pipe);
        break;
      }
      case "wire": {
        const wire = createBox([1.4, 0.04, 0.04], "#15191a");
        group.add(wire);
        break;
      }
      case "stain": {
        const stain = new THREE.Mesh(
          new THREE.CircleGeometry(0.34, 16),
          new THREE.MeshStandardMaterial({ color: "#3f352d", roughness: 1 }),
        );
        stain.rotation.x = -Math.PI / 2;
        group.add(stain);
        break;
      }
      case "window": {
        const frame = createBox([1.28, 1.18, 0.08], "#4f5056");
        const pane = new THREE.Mesh(
          new THREE.PlaneGeometry(1.12, 1.02),
          new THREE.MeshStandardMaterial({
            color: "#556975",
            transparent: true,
            opacity: 0.7,
            metalness: 0.18,
            roughness: 0.26,
          }),
        );
        pane.position.z = 0.05;
        group.add(frame, pane);
        group.userData.windowNodes = { frame, pane };
        break;
      }
      case "cleaningCart": {
        const base = createBox([0.94, 0.12, 0.58], "#4c5e70");
        base.position.y = 0.22;
        const bag = createBox([0.42, 0.6, 0.42], "#7d6650");
        bag.position.set(-0.18, 0.56, 0);
        group.add(base, bag);
        break;
      }
      case "coatRack": {
        const pole = createCylinder(0.05, 0.05, 1.72, "#4d3c33");
        pole.position.y = 0.86;
        const base = createCylinder(0.24, 0.28, 0.08, "#3a2f2a");
        base.position.y = 0.04;
        group.add(base, pole);
        for (let index = 0; index < 4; index += 1) {
          const arm = createBox([0.34, 0.04, 0.04], "#5c473b");
          arm.position.set(0, 1.48, 0);
          arm.rotation.y = (index / 4) * Math.PI * 2;
          group.add(arm);
        }
        break;
      }
      case "vendingMachine": {
        const body = createBox([0.88, 1.96, 0.64], "#3a4650");
        body.position.y = 0.98;
        const front = new THREE.Mesh(
          new THREE.PlaneGeometry(0.68, 1.48),
          new THREE.MeshStandardMaterial({
            color: "#9ab8c0",
            emissive: "#203742",
            emissiveIntensity: 0.24,
            roughness: 0.3,
            metalness: 0.1,
          }),
        );
        front.position.set(0, 1.08, 0.33);
        const panel = createBox([0.18, 0.72, 0.08], "#1f2328");
        panel.position.set(0.28, 0.98, 0.34);
        group.add(body, front, panel);
        break;
      }
      case "shoeRack": {
        const frame = createBox([0.84, 0.64, 0.24], "#4e4036");
        frame.position.y = 0.32;
        const shelfA = createBox([0.76, 0.04, 0.22], "#6d5748");
        shelfA.position.set(0, 0.18, 0);
        const shelfB = createBox([0.76, 0.04, 0.22], "#6d5748");
        shelfB.position.set(0, 0.42, 0);
        group.add(frame, shelfA, shelfB);
        break;
      }
      default:
        group.add(createBox([0.5, 0.5, 0.5], "#888"));
    }
    group.userData.propType = type;
    return group;
  }
}
