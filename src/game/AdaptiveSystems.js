import { ANOMALY_LIBRARY, FEAR_TAGS, PHASE_CONFIG } from "./constants.js";
import { clamp, pickWeighted } from "./utils.js";
import { NeuralFearModel } from "./NeuralFearModel.js";

function createFearProfile() {
  return FEAR_TAGS.reduce((profile, tag) => {
    profile[tag] = 0.34;
    return profile;
  }, {});
}

export class BehaviorAnalyzer {
  constructor() {
    this.dataset = [];
    this.current = null;
  }

  restoreDataset(dataset) {
    this.dataset = Array.isArray(dataset) ? [...dataset] : [];
  }

  reset() {
    this.dataset = [];
    this.current = null;
  }

  startLoop(loopIndex, anomaly) {
    this.current = {
      loopIndex,
      anomalyId: anomaly?.id ?? "none",
      anomalyTags: anomaly?.tags ?? [],
      anomalyLabel: anomaly?.label ?? "No anomaly",
      speedSamples: [],
      yawVelocitySamples: [],
      hesitationTime: 0,
      movedYet: false,
      backwardTime: 0,
      lookTimeAtAnomaly: 0,
      turningFrequency: 0,
      panicSpikes: 0,
      mouseShakeTime: 0,
      lookbackCount: 0,
      sprintTime: 0,
      stopStartCount: 0,
      directionChangeCount: 0,
      retreatBurstTime: 0,
      closeLookJitter: 0,
      wallHuggingTime: 0,
      paranoiaCheckCount: 0,
      minDistanceToAnomaly: Infinity,
      elapsed: 0,
      lastYawVelocity: 0,
      lastForwardVelocity: 0,
      lastMovementSign: 0,
      lastLookActive: false,
      lastMovingFast: false,
      lastLookBack: false,
      lastLookingAtMirror: false,
    };
  }

  observe(delta, sample) {
    if (!this.current) return;
    const loop = this.current;
    loop.elapsed += delta;
    loop.speedSamples.push(sample.speed);
    loop.yawVelocitySamples.push(Math.abs(sample.yawVelocity));
    if (!loop.movedYet && sample.speed < 0.6) {
      loop.hesitationTime += delta;
    } else {
      loop.movedYet = true;
    }
    if (sample.forwardVelocity < -0.1) {
      loop.backwardTime += delta;
    }
    if (Math.abs(sample.yawVelocity) > 1.9 && Math.abs(loop.lastYawVelocity) <= 1.9) {
      loop.turningFrequency += 1;
    }
    if (Math.abs(sample.yawVelocity) > 3.4) {
      loop.panicSpikes += delta * 4;
    }
    if (Math.abs(sample.yawVelocity) > 5.2) {
      loop.mouseShakeTime += delta;
    }
    if (sample.speed > 4.8) {
      loop.sprintTime += delta;
    }
    if (sample.speed > 0.95 && !loop.lastMovingFast) {
      loop.stopStartCount += 1;
    }
    loop.lastMovingFast = sample.speed > 0.95;
    const movementSign = sample.forwardVelocity > 0.16 ? 1 : sample.forwardVelocity < -0.16 ? -1 : 0;
    if (movementSign !== 0 && loop.lastMovementSign !== 0 && movementSign !== loop.lastMovementSign) {
      loop.directionChangeCount += 1;
    }
    if (movementSign !== 0) {
      loop.lastMovementSign = movementSign;
    }
    if (sample.lookBackActive && !loop.lastLookBack) {
      loop.lookbackCount += 1;
    }
    loop.lastLookBack = sample.lookBackActive;
    if (sample.anomalyDistance !== null) {
      loop.minDistanceToAnomaly = Math.min(loop.minDistanceToAnomaly, sample.anomalyDistance);
    }
    if (sample.lookingAtAnomaly) {
      loop.lookTimeAtAnomaly += delta;
    }
    if (sample.anomalyDistance !== null && sample.anomalyDistance < 4.2 && sample.forwardVelocity < -0.35) {
      loop.retreatBurstTime += delta;
    }
    if (sample.lookingAtAnomaly && Math.abs(sample.yawVelocity) > 3.1) {
      loop.closeLookJitter += delta;
    }
    if (sample.wallDistance < 0.65) {
      loop.wallHuggingTime += delta;
    }
    if (sample.lookBackActive && !loop.lastLookBack && !sample.lookingAtAnomaly) {
      if (loop.anomalyId === "none" || (sample.anomalyDistance !== null && sample.anomalyDistance > 8)) {
        loop.paranoiaCheckCount += 1;
      }
    }
    if (sample.lookingAtMirror && !loop.lastLookingAtMirror && !sample.lookingAtAnomaly) {
      loop.paranoiaCheckCount += 1;
    }
    loop.lastYawVelocity = sample.yawVelocity;
    loop.lastForwardVelocity = sample.forwardVelocity;
    loop.lastLookActive = sample.lookingAtAnomaly;
    loop.lastLookingAtMirror = sample.lookingAtMirror;
  }

  completeLoop(outcome) {
    if (!this.current) return null;
    const loop = this.current;
    const avgSpeed =
      loop.speedSamples.reduce((sum, value) => sum + value, 0) / Math.max(1, loop.speedSamples.length);
    const avgYaw =
      loop.yawVelocitySamples.reduce((sum, value) => sum + value, 0) /
      Math.max(1, loop.yawVelocitySamples.length);
    const reactionIntensity = clamp(
      avgYaw * 0.18 +
      loop.backwardTime * 0.2 +
      loop.panicSpikes * 0.14 +
      loop.mouseShakeTime * 0.12 +
      loop.lookbackCount * 0.06 +
      loop.directionChangeCount * 0.03 +
      loop.retreatBurstTime * 0.15 +
      loop.closeLookJitter * 0.1 +
      loop.paranoiaCheckCount * 0.05 +
      loop.wallHuggingTime * 0.03 +
      (loop.minDistanceToAnomaly < Infinity ? 1 / Math.max(loop.minDistanceToAnomaly, 1.5) : 0) * 1.1 +
      loop.hesitationTime * 0.08,
      0,
      1,
    );
    const avoidanceBehavior = clamp(
      loop.backwardTime * 0.3 +
      loop.turningFrequency * 0.08 +
      loop.lookbackCount * 0.07 +
      loop.retreatBurstTime * 0.18 +
      loop.directionChangeCount * 0.05,
      0,
      1,
    );
    const curiosityBehavior = clamp(
      loop.lookTimeAtAnomaly * 0.26 + avgSpeed * 0.06 + loop.sprintTime * 0.03 + loop.closeLookJitter * 0.12 - loop.wallHuggingTime * 0.05,
      0,
      1,
    );
    const reactionTime = clamp(loop.hesitationTime + (loop.minDistanceToAnomaly < 6 ? 0.5 : 1.2), 0, 6);
    const record = {
      loopIndex: loop.loopIndex,
      anomalyId: loop.anomalyId,
      anomalyLabel: loop.anomalyLabel,
      anomalyTags: [...loop.anomalyTags],
      averageSpeed: Number(avgSpeed.toFixed(3)),
      averageYawVelocity: Number(avgYaw.toFixed(3)),
      hesitationTime: Number(loop.hesitationTime.toFixed(3)),
      backwardTime: Number(loop.backwardTime.toFixed(3)),
      lookTimeAtAnomaly: Number(loop.lookTimeAtAnomaly.toFixed(3)),
      turningFrequency: loop.turningFrequency,
      panicSpikes: Number(loop.panicSpikes.toFixed(3)),
      mouseShakeTime: Number(loop.mouseShakeTime.toFixed(3)),
      lookbackCount: loop.lookbackCount,
      sprintTime: Number(loop.sprintTime.toFixed(3)),
      stopStartCount: loop.stopStartCount,
      directionChangeCount: loop.directionChangeCount,
      retreatBurstTime: Number(loop.retreatBurstTime.toFixed(3)),
      closeLookJitter: Number(loop.closeLookJitter.toFixed(3)),
      wallHuggingTime: Number(loop.wallHuggingTime.toFixed(3)),
      paranoiaCheckCount: loop.paranoiaCheckCount,
      minDistanceToAnomaly:
        loop.minDistanceToAnomaly < Infinity ? Number(loop.minDistanceToAnomaly.toFixed(3)) : null,
      reactionIntensity: Number(reactionIntensity.toFixed(3)),
      reactionTime: Number(reactionTime.toFixed(3)),
      avoidanceBehavior: Number(avoidanceBehavior.toFixed(3)),
      curiosityBehavior: Number(curiosityBehavior.toFixed(3)),
      outcome,
    };
    this.dataset.push(record);
    this.current = null;
    return record;
  }
}

export class FearModel {
  constructor() {
    this.profile = createFearProfile();
    this.trained = false;
    this.neuralModel = new NeuralFearModel();
    this.recentRecords = [];
    this.anomalyScores = Object.fromEntries(ANOMALY_LIBRARY.map((anomaly) => [anomaly.id, 1 / ANOMALY_LIBRARY.length]));
    this.anomalyStats = {};
    this.onlineTraining = Promise.resolve();
  }

  async waitForIdle() {
    await this.onlineTraining.catch(() => { });
  }

  async train(dataset, onProgress) {
    const aggregates = FEAR_TAGS.reduce((acc, tag) => {
      acc[tag] = { total: 0, count: 0 };
      return acc;
    }, {});

    for (const record of dataset) {
      if (!record.anomalyTags?.length) continue;
      const score = record.reactionIntensity * 0.52 + record.avoidanceBehavior * 0.32 + record.curiosityBehavior * 0.16;
      for (const tag of record.anomalyTags) {
        if (!aggregates[tag]) continue;
        aggregates[tag].total += score;
        aggregates[tag].count += 1;
      }
    }

    this.recentRecords = dataset.slice(-12);
    const anomalyScores = await this.neuralModel.train(dataset, onProgress);
    this.anomalyScores = anomalyScores;

    for (const tag of FEAR_TAGS) {
      const aggregate = aggregates[tag];
      const baseline = aggregate.count ? aggregate.total / aggregate.count : 0.24;
      const modelBias = ANOMALY_LIBRARY.filter((anomaly) => anomaly.tags.includes(tag)).reduce(
        (sum, anomaly) => sum + (anomalyScores[anomaly.id] ?? 0),
        0,
      );
      this.profile[tag] = clamp(0.16 + baseline * 0.68 + modelBias * 0.55, 0.08, 1);
    }
    this.trained = true;
  }

  updateOnline(record) {
    if (!record) return;
    this.recentRecords.push(record);
    this.recentRecords = this.recentRecords.slice(-12);
    if (record.anomalyId && record.anomalyId !== "none") {
      const current = this.anomalyStats[record.anomalyId] ?? {
        encounters: 0,
        totalReaction: 0,
        averageReaction: 0,
        lastReaction: 0,
      };
      current.encounters += 1;
      current.totalReaction += record.reactionIntensity ?? 0;
      current.averageReaction = current.totalReaction / current.encounters;
      current.lastReaction = record.reactionIntensity ?? 0;
      this.anomalyStats[record.anomalyId] = current;
    }
    if (record?.anomalyTags?.length) {
      const score = clamp(record.reactionIntensity * 0.6 + record.avoidanceBehavior * 0.25 + record.curiosityBehavior * 0.15, 0, 1);
      for (const tag of record.anomalyTags) {
        const current = this.profile[tag] ?? 0.3;
        this.profile[tag] = clamp(current * 0.88 + score * 0.12, 0.08, 1);
      }
    }
    if (!this.trained || record.anomalyId === "none") return;
    this.onlineTraining = this.onlineTraining
      .then(() => this.neuralModel.fineTune(record))
      .then(() => {
        this.refreshAnomalyScores();
        this.blendProfileWithPredictions();
      })
      .catch(() => { });
  }

  refreshAnomalyScores() {
    this.anomalyScores = this.neuralModel.predictScores(this.neuralModel.aggregateFeatures(this.recentRecords));
    return this.anomalyScores;
  }

  blendProfileWithPredictions() {
    for (const tag of FEAR_TAGS) {
      const predictedTagWeight = ANOMALY_LIBRARY.filter((anomaly) => anomaly.tags.includes(tag)).reduce(
        (sum, anomaly) => sum + (this.anomalyScores[anomaly.id] ?? 0),
        0,
      );
      this.profile[tag] = clamp(this.profile[tag] * 0.82 + predictedTagWeight * 0.48, 0.08, 1);
    }
  }

  predictAnomalyScores() {
    if (!this.trained) return this.anomalyScores;
    return this.refreshAnomalyScores();
  }

  summarize() {
    return FEAR_TAGS.map((tag) => ({
      tag,
      value: Number((this.profile[tag] * 100).toFixed(0)),
    })).sort((a, b) => b.value - a.value);
  }

  exportState() {
    return {
      profile: { ...this.profile },
      trained: this.trained,
      recentRecords: [...this.recentRecords],
      anomalyScores: { ...this.anomalyScores },
      anomalyStats: { ...this.anomalyStats },
    };
  }

  async importState(state) {
    this.profile = { ...createFearProfile(), ...(state?.profile ?? {}) };
    this.trained = Boolean(state?.trained);
    this.recentRecords = Array.isArray(state?.recentRecords) ? [...state.recentRecords] : [];
    this.anomalyScores = {
      ...Object.fromEntries(ANOMALY_LIBRARY.map((anomaly) => [anomaly.id, 1 / ANOMALY_LIBRARY.length])),
      ...(state?.anomalyScores ?? {}),
    };
    this.anomalyStats = { ...(state?.anomalyStats ?? {}) };
    if (this.trained) {
      const loaded = await this.neuralModel.load();
      if (!loaded) {
        this.trained = false;
      }
    }
  }

  async savePersistedModel() {
    return this.neuralModel.save();
  }

  async clearPersistedModel() {
    await this.neuralModel.clearSavedModel();
  }

  reset() {
    this.profile = createFearProfile();
    this.trained = false;
    this.recentRecords = [];
    this.anomalyScores = Object.fromEntries(ANOMALY_LIBRARY.map((anomaly) => [anomaly.id, 1 / ANOMALY_LIBRARY.length]));
    this.anomalyStats = {};
    this.onlineTraining = Promise.resolve();
    this.neuralModel.model?.dispose?.();
    this.neuralModel.model = null;
    this.neuralModel.ready = false;
  }

  getAnomalyStats(anomalyId) {
    return this.anomalyStats[anomalyId] ?? {
      encounters: 0,
      totalReaction: 0,
      averageReaction: 0,
      lastReaction: 0,
    };
  }

  getEscalationLevel(anomalyId) {
    const stats = this.getAnomalyStats(anomalyId);
    if (stats.encounters >= 2 && stats.averageReaction < 0.42) return 2;
    if (stats.encounters >= 1 && stats.averageReaction < 0.58) return 1;
    return 0;
  }
}

export class MemorySystem {
  constructor() {
    this.memories = [];
  }

  restore(memories) {
    this.memories = Array.isArray(memories) ? [...memories] : [];
  }

  reset() {
    this.memories = [];
  }

  remember(record) {
    if (!record || record.anomalyId === "none") return;
    this.memories.unshift({
      anomalyId: record.anomalyId,
      anomalyLabel: record.anomalyLabel,
      reactionIntensity: record.reactionIntensity,
      loopIndex: record.loopIndex,
      anomalyTags: record.anomalyTags,
    });
    this.memories = this.memories.slice(0, 18);
  }

  recallStrongest() {
    return [...this.memories].sort((a, b) => b.reactionIntensity - a.reactionIntensity)[0] ?? null;
  }
}

export class TrustPatternSystem {
  constructor() {
    this.learnedRules = {
      poster: true,
      light: true,
      clock: true,
    };
    this.tutorialOrder = [
      "poster-face",
      "painting-tilt",
      "clock-shift",
      "light-flicker",
      "chair-rotate",
      "door-ajar",
      "window-blackout",
    ];
  }

  shouldUseDecoy(loopIndex) {
    return loopIndex > PHASE_CONFIG.observationLoops + 2 && loopIndex % 3 === 0;
  }

  shouldHideAnomaly(loopIndex) {
    return loopIndex > PHASE_CONFIG.observationLoops + 3 && loopIndex % 4 === 0;
  }

  planLoop(loopIndex, phase, rng, streaks = {}) {
    const directive = {
      forceAnomaly: null,
      useDecoy: false,
      hidden: false,
      trustBuild: false,
      betrayal: false,
      readableOnly: false,
      preferredIds: [],
      preferredFamilies: [],
      supportCap: null,
      note: "default",
    };

    if (phase === "observation") {
      if (loopIndex === 1) {
        return {
          ...directive,
          forceAnomaly: false,
          trustBuild: true,
          note: "baseline",
        };
      }
      if (loopIndex <= 4) {
        return {
          ...directive,
          forceAnomaly: loopIndex !== 4,
          trustBuild: true,
          readableOnly: true,
          preferredIds: [this.tutorialOrder[(loopIndex - 2) % this.tutorialOrder.length]],
          preferredFamilies: ["prop", "world"],
          note: "teaching",
        };
      }
      if (loopIndex === 8) {
        return {
          ...directive,
          forceAnomaly: true,
          readableOnly: false,
          preferredIds: ["shadow-entity"],
          supportCap: 1,
          note: "entity-learning",
        };
      }
      if (loopIndex === 12) {
        return {
          ...directive,
          forceAnomaly: true,
          readableOnly: false,
          preferredIds: ["door-leaner", "watcher-painting"],
          supportCap: 1,
          note: "entity-learning",
        };
      }
      if (loopIndex === 16) {
        return {
          ...directive,
          forceAnomaly: true,
          readableOnly: false,
          preferredIds: ["angel-statue"],
          supportCap: 1,
          note: "entity-learning",
        };
      }
      if (loopIndex === 19) {
        return {
          ...directive,
          forceAnomaly: true,
          readableOnly: false,
          preferredIds: ["turnaround-apparition", "ceiling-crawler"],
          supportCap: 1,
          note: "entity-learning",
        };
      }
      if (loopIndex <= 10) {
        return {
          ...directive,
          forceAnomaly: loopIndex % 3 !== 1,
          trustBuild: loopIndex % 3 === 1,
          readableOnly: false,
          preferredFamilies: loopIndex >= 8 ? ["prop", "world", "sound", "entity"] : ["prop", "world", "sound"],
          supportCap: loopIndex >= 8 ? 1 : 0,
          intensity: "low",
          duration: 3 + rng() * 2,
          betrayal: false,
        };
      }
      if (loopIndex >= PHASE_CONFIG.observationLoops - 5) {
        return {
          ...directive,
          readableOnly: false,
          preferredFamilies: rng() < 0.65 ? ["prop", "world", "sound", "entity"] : ["prop", "world", "sound"],
          note: "late-observation-escalation",
        };
      }
      return {
        ...directive,
        readableOnly: false,
        preferredFamilies: ["prop", "world", "sound"],
        note: "observation-mixed",
      };
    }

    if (phase !== "adaptive") {
      return directive;
    }

    if ((streaks.failedAttemptsOnLoop ?? 0) >= 2) {
      return {
        ...directive,
        forceAnomaly: false,
        trustBuild: true,
        note: "recovery-breather",
      };
    }

    if ((streaks.consecutiveAnomalyLoops ?? 0) >= 3) {
      return {
        ...directive,
        forceAnomaly: false,
        trustBuild: true,
        note: "cooldown-after-pressure",
      };
    }

    if (loopIndex % 6 === 1 && rng() < 0.78) {
      return {
        ...directive,
        forceAnomaly: false,
        trustBuild: true,
        useDecoy: rng() < 0.3,
        note: "trust-reset",
      };
    }

    if (loopIndex % 5 === 3) {
      return {
        ...directive,
        forceAnomaly: true,
        trustBuild: true,
        readableOnly: true,
        preferredFamilies: ["prop", "world"],
        supportCap: 1,
        note: "rule-teaching",
      };
    }

    if (loopIndex % 5 === 0) {
      return {
        ...directive,
        forceAnomaly: true,
        useDecoy: rng() < 0.72,
        hidden: rng() < 0.58,
        betrayal: true,
        preferredFamilies: rng() < 0.6 ? ["entity", "sound"] : [],
        note: "betrayal",
      };
    }

    if (loopIndex % 4 === 0 && rng() < 0.52) {
      return {
        ...directive,
        forceAnomaly: true,
        preferredFamilies: ["entity", "sound"],
        note: "pressure-entity",
      };
    }

    return directive;
  }
}

export class HorrorDirector {
  constructor(fearModel, memorySystem, trustPatternSystem) {
    this.fearModel = fearModel;
    this.memorySystem = memorySystem;
    this.trustPatternSystem = trustPatternSystem;
    this.lastEventLoop = 0;
    this.lastAnomalyId = null;
    this.recentPrimaryIds = [];
    this.recentPrimaryFamilies = [];
    this.lastJumpscareLoop = 0;
  }

  computeTension(loopIndex, elapsedInLoop) {
    const baseline = clamp(loopIndex / PHASE_CONFIG.finalLoop, 0.08, 1);
    const ramp = clamp(elapsedInLoop / 18, 0, 0.35);
    const fearBoost =
      Object.values(this.fearModel.profile).reduce((sum, value) => sum + value, 0) /
      Object.values(this.fearModel.profile).length;
    return clamp(baseline * 0.45 + ramp + fearBoost * 0.35, 0, 1);
  }

  noteJumpscare(loopIndex) {
    this.lastJumpscareLoop = loopIndex;
  }

  chooseAnomaly(loopIndex, rng, directive = {}) {
    const memory = this.memorySystem.recallStrongest();
    const useMemory = Boolean(memory && loopIndex > PHASE_CONFIG.observationLoops && rng() < 0.32);
    const modelScores = this.fearModel.predictAnomalyScores();
    let candidates = Array.from(ANOMALY_LIBRARY.values());

    if (directive.betrayal && loopIndex > 10) {
      if (directive.intensity === "high") {
        if (!directive.preferredIds) directive.preferredIds = [];
        directive.preferredIds.unshift("decoy-trap");
      }
    }

    const isMature = this.fearModel.trained;
    const ADVANCED_ANOMALIES = ["blackout-halfway", "blood-halfway", "closer-mannequin"];

    const library = ANOMALY_LIBRARY.filter((candidate) => {
      if (ADVANCED_ANOMALIES.includes(candidate.id) && !isMature) return false;
      if (directive.preferredIds?.length && !directive.preferredIds.includes(candidate.id)) return false;
      if (directive.preferredFamilies?.length && !directive.preferredFamilies.includes(candidate.family)) return false;
      return true;
    });
    const candidatePool = library.length ? library : ANOMALY_LIBRARY;
    const tension = this.computeTension(loopIndex, 10);
    const anomaly = pickWeighted(
      candidatePool,
      (candidate) => {
        const stats = this.fearModel.getAnomalyStats(candidate.id);
        const fearBias = candidate.tags.reduce((sum, tag) => sum + (this.fearModel.profile[tag] ?? 0.2), 0);
        const memoryBias = useMemory && candidate.id === memory.anomalyId ? 2.4 : 1;
        const neuralBias = 0.5 + (modelScores[candidate.id] ?? 0) * 3.6;
        const familyBias =
          candidate.family === "entity" ? 0.85 + tension * 1.6 : candidate.family === "sound" ? 0.8 + tension * 1.3 : 1;
        const noveltyBias = stats.encounters === 0 ? 1.7 : stats.encounters === 1 ? 1.24 : Math.max(0.72, 1.04 - stats.encounters * 0.08);
        const escalationBias =
          [
            "watcher-painting",
            "angel-statue",
            "turnaround-apparition",
            "whisper-behind",
            "footsteps-behind",
            "door-leaner",
            "ceiling-crawler",
            "mirror-entity",
            "reflection-delay",
            "reflection-frozen",
            "reflection-mismatch",
            "prop-stalk",
            "window-figure",
          ].includes(candidate.id)
            ? 0.92 + tension * 0.95
            : 1;
        const recentIndex = this.recentPrimaryIds.lastIndexOf(candidate.id);
        const repetitionPenalty =
          recentIndex === -1 ? (candidate.id === this.lastAnomalyId ? 0.52 : 1) : Math.max(0.18, 0.58 - recentIndex * 0.08);
        const familyIndex = this.recentPrimaryFamilies.lastIndexOf(candidate.family);
        const familyPenalty = familyIndex === -1 ? 1 : Math.max(0.42, 0.72 - familyIndex * 0.08);
        const betrayalBoost = directive.betrayal ? (candidate.family === "entity" || candidate.family === "sound" ? 1.38 : 1.08) : 1;
        return fearBias * memoryBias * neuralBias * familyBias * noveltyBias * escalationBias * repetitionPenalty * familyPenalty * betrayalBoost;
      },
      0,
      rng,
    );
    const useDecoy = directive.useDecoy || (this.trustPatternSystem.shouldUseDecoy(loopIndex) && rng() < 0.42);
    const hidden = directive.hidden || (this.trustPatternSystem.shouldHideAnomaly(loopIndex) && rng() < 0.45);
    const selected = {
      ...anomaly,
      visibility:
        directive.readableOnly || loopIndex <= PHASE_CONFIG.observationLoops
          ? "readable"
          : rng() < 0.35 + tension * 0.3
            ? "aggressive"
            : "subtle",
      decoy: useDecoy,
      hidden,
      memoryEcho: useMemory && anomaly.id === memory?.anomalyId,
    };
    this.lastAnomalyId = selected.id;
    this.recentPrimaryIds.push(selected.id);
    this.recentPrimaryIds = this.recentPrimaryIds.slice(-5);
    this.recentPrimaryFamilies.push(selected.family);
    this.recentPrimaryFamilies = this.recentPrimaryFamilies.slice(-6);
    return selected;
  }

  composeLoopPlan(loopIndex, rng, directive = {}) {
    const primary = this.chooseAnomaly(loopIndex, rng, directive);
    const escalationLevel = this.fearModel.getEscalationLevel(primary.id);
    const tension = this.computeTension(loopIndex, 10);
    const jumpscareOverdue =
      loopIndex > PHASE_CONFIG.observationLoops + 1 &&
      (this.lastJumpscareLoop === 0 || loopIndex - this.lastJumpscareLoop >= 3);
    const propShockIds = new Set([
      "window-figure",
      "prop-stalk",
      "mirror-entity",
      "reflection-delay",
      "reflection-frozen",
      "reflection-mismatch",
      "watcher-painting",
    ]);
    const support = [];
    const addSupport = (id, visibility = "aggressive") => {
      if (id === primary.id || support.some((entry) => entry.id === id)) return;
      const candidate = ANOMALY_LIBRARY.find((entry) => entry.id === id);
      if (!candidate) return;
      support.push({
        ...candidate,
        visibility,
        hidden: false,
        decoy: false,
        support: true,
      });
    };

    if (primary.family === "entity" && !directive.trustBuild) {
      if ((primary.tags.includes("darkness") || escalationLevel > 0) && rng() < 0.92) addSupport("light-flicker", escalationLevel > 0 ? "aggressive" : "subtle");
      if (primary.tags.includes("pursuit") && rng() < 0.88) addSupport(rng() < 0.5 ? "whisper-behind" : "footsteps-behind", escalationLevel > 0 ? "aggressive" : "subtle");
    }
    if (primary.id === "watcher-painting" && rng() < 0.68) {
      addSupport(primary.memoryEcho || escalationLevel > 0 ? "whisper-behind" : "light-flicker", escalationLevel > 0 ? "aggressive" : "subtle");
    }
    if (primary.id === "door-leaner" && rng() < 0.64) {
      addSupport("extra-door", escalationLevel > 0 ? "aggressive" : "subtle");
    }
    if (["mirror-entity", "mirror-smile", "mirror-look-away"].includes(primary.id) && rng() < 0.78) {
      addSupport("whisper-behind", escalationLevel > 0 ? "aggressive" : "subtle");
    }
    if (["reflection-delay", "reflection-frozen", "reflection-mismatch"].includes(primary.id) && rng() < 0.82) {
      addSupport(rng() < 0.5 ? "whisper-behind" : "footsteps-behind", escalationLevel > 0 ? "aggressive" : "subtle");
    }
    if (["window-figure", "prop-stalk"].includes(primary.id) && rng() < 0.78) {
      addSupport(rng() < 0.5 ? "light-flicker" : "footsteps-behind", escalationLevel > 0 ? "aggressive" : "subtle");
    }
    if (["door-open", "door-pulse"].includes(primary.id) && rng() < 0.72) {
      addSupport(rng() < 0.5 ? "whisper-behind" : "light-flicker", escalationLevel > 0 ? "aggressive" : "subtle");
    }
    if (["door-handle-turn", "door-knock", "under-door-light"].includes(primary.id) && rng() < 0.84) {
      addSupport(rng() < 0.5 ? "whisper-behind" : "footsteps-behind", escalationLevel > 0 ? "aggressive" : "subtle");
    }
    if (["painting-tilt", "bulletin-shift"].includes(primary.id) && rng() < 0.62) {
      addSupport("whisper-behind", escalationLevel > 0 ? "aggressive" : "subtle");
    }
    if (["door-ajar", "door-knock", "under-door-light"].includes(primary.id) && rng() < 0.78) {
      addSupport(rng() < 0.5 ? "whisper-behind" : "footsteps-behind", escalationLevel > 0 ? "aggressive" : "subtle");
    }
    if (primary.id === "mirror-void" && rng() < 0.64) {
      addSupport("light-flicker", "aggressive");
    }
    if (primary.id === "window-blackout" && rng() < 0.58) {
      addSupport("light-flicker", "aggressive");
    }
    if (primary.id === "turnaround-apparition") {
      addSupport("whisper-behind", escalationLevel > 0 || directive.betrayal ? "aggressive" : "subtle");
      if (rng() < 0.7) addSupport("light-flicker", escalationLevel > 0 ? "aggressive" : "subtle");
    }
    if (primary.id === "ceiling-crawler") {
      addSupport("light-flicker", escalationLevel > 0 ? "aggressive" : "subtle");
      if (rng() < 0.82) addSupport("whisper-behind", "aggressive");
    }
    if (!support.length && !directive.trustBuild && rng() < 0.28 + tension * 0.28) {
      addSupport("light-flicker", tension > 0.6 ? "aggressive" : "subtle");
    }
    if (Number.isFinite(directive.supportCap)) {
      support.splice(directive.supportCap);
    }

    return {
      primary: {
        ...primary,
        escalationLevel,
        jumpscare:
          (primary.family === "entity" &&
            (escalationLevel > 0 || jumpscareOverdue || directive.betrayal || primary.id === "turnaround-apparition" || primary.id === "ceiling-crawler")) ||
          (propShockIds.has(primary.id) && (jumpscareOverdue || directive.betrayal || escalationLevel > 1)),
        freezeOnReveal:
          (primary.family === "entity" &&
            (escalationLevel > 1 || (directive.betrayal && tension > 0.56) || primary.id === "turnaround-apparition")) ||
          (propShockIds.has(primary.id) && jumpscareOverdue),
      },
      support,
    };
  }
}

export class EntityGenerator {
  generate(anomaly, rng) {
    const defaults = {
      height: 1.5 + rng() * 0.9,
      limbLength: 0.7 + rng() * 0.8,
      movementStyle: ["slow walk", "jerky motion", "gliding movement", "stop-start movement", "stalking behavior"][
        Math.floor(rng() * 5)
      ],
      visibilityCondition: anomaly.visibility === "subtle" ? "only visible in darkness" : "appears in peripheral light",
      faceType: ["blank", "smiling", "distorted proportions", "missing eyes", "too many eyes"][
        Math.floor(rng() * 5)
      ],
      soundProfile: ["whisper", "breath", "metal scrape", "buzz"][Math.floor(rng() * 4)],
      spawnDistance: 12 + rng() * 11,
      behaviorRule: ["move when not observed", "follow at distance", "appear when player turns around", "disappear when approached"][
        Math.floor(rng() * 4)
      ],
      entityKind: "shadow",
      approachSpeed: 1.2,
      freezeWhenObserved: false,
      hideWhenObserved: false,
      preferredSide: rng() < 0.5 ? -1 : 1,
      eyeGlow: false,
      materialStyle: "shadow",
      headShape: rng() < 0.34 ? "elongated" : rng() < 0.68 ? "sphere" : "flat",
      extraArms: rng() < 0.22 ? 2 : 0,
      hunch: rng() * 0.4,
      swayAmount: 0.18 + rng() * 0.32,
      jumpscareDistance: 2.6,
      ceilingWalker: false,
      revealHoldTime: 1.35,
      jumpscareStyle: rng() < 0.5 ? "front" : "side",
    };

    const templates = {
      "shadow-entity": {
        entityKind: "shadow",
        movementStyle: "stalking behavior",
        faceType: rng() < 0.5 ? "missing eyes" : "too many eyes",
        soundProfile: "whisper",
        behaviorRule: "follow at distance",
        spawnDistance: 13 + rng() * 9,
        approachSpeed: 1.05,
        eyeGlow: true,
        extraArms: rng() < 0.35 ? 2 : 0,
        swayAmount: 0.24 + rng() * 0.18,
      },
      "angel-statue": {
        entityKind: "angel",
        height: 2.28 + rng() * 0.42,
        limbLength: 1.02 + rng() * 0.34,
        movementStyle: "stop-start movement",
        visibilityCondition: "visible when the hall is still",
        faceType: rng() < 0.5 ? "blank" : "distorted proportions",
        soundProfile: "stone drag",
        behaviorRule: "move when not observed",
        spawnDistance: 6 + rng() * 3,
        approachSpeed: 2.55,
        freezeWhenObserved: true,
        eyeGlow: true,
        materialStyle: "stone",
        headShape: rng() < 0.5 ? "flat" : "elongated",
        extraArms: rng() < 0.45 ? 2 : 0,
        hunch: 0.16,
        swayAmount: 0.08,
        jumpscareDistance: 4.2,
      },
      "turnaround-apparition": {
        entityKind: "apparition",
        height: 1.65 + rng() * 0.55,
        movementStyle: "gliding movement",
        visibilityCondition: "appears only when turned around",
        faceType: rng() < 0.5 ? "smiling" : "distorted proportions",
        soundProfile: "sting",
        behaviorRule: "appear when player turns around",
        spawnDistance: 4.5 + rng() * 3.5,
        approachSpeed: 2.8,
        hideWhenObserved: false,
        eyeGlow: true,
        materialStyle: "apparition",
        headShape: rng() < 0.5 ? "elongated" : "flat",
        extraArms: 0,
        hunch: 0.24,
        revealHoldTime: 2.35,
        jumpscareDistance: 4.2,
        jumpscareStyle: "front",
      },
      "door-leaner": {
        entityKind: "doorway",
        height: 1.75 + rng() * 0.4,
        movementStyle: "jerky motion",
        visibilityCondition: "leans from a side doorway",
        faceType: rng() < 0.5 ? "too many eyes" : "smiling",
        soundProfile: "knock",
        behaviorRule: "doorway linger",
        spawnDistance: 5.5 + rng() * 2.5,
        approachSpeed: 1.6,
        preferredSide: rng() < 0.5 ? -1 : 1,
        eyeGlow: true,
        materialStyle: "shadow",
        headShape: "elongated",
        hunch: 0.32,
        swayAmount: 0.12,
        jumpscareDistance: 3.2,
        jumpscareStyle: "side",
      },
      "ceiling-crawler": {
        entityKind: "crawler",
        height: 1.25 + rng() * 0.28,
        limbLength: 0.92 + rng() * 0.34,
        movementStyle: "jerky motion",
        visibilityCondition: "moves across the ceiling between light pulses",
        faceType: rng() < 0.5 ? "missing eyes" : "too many eyes",
        soundProfile: "metal scrape",
        behaviorRule: "ceiling stalk",
        spawnDistance: 6.5 + rng() * 3.5,
        approachSpeed: 2.45,
        eyeGlow: true,
        materialStyle: "shadow",
        headShape: "flat",
        extraArms: 2,
        hunch: 0.46,
        swayAmount: 0.36,
        jumpscareDistance: 3.8,
        jumpscareDistance: 3.8,
        ceilingWalker: true,
        revealHoldTime: 1.8,
        jumpscareStyle: "drop",
      },
      "dont-look-entity": {
        entityKind: "shadow",
        height: 2.15 + rng() * 0.35,
        movementStyle: "stop-start movement",
        visibilityCondition: "blocks the hallway",
        faceType: "missing eyes",
        soundProfile: "footstep",
        behaviorRule: "stand ground",
        spawnDistance: 8.5 + rng() * 3,
        approachSpeed: 0,
        eyeGlow: true,
        materialStyle: "shadow",
        headShape: "elongated",
        extraArms: 0,
        hunch: -0.1,
        swayAmount: 0.05,
        jumpscareDistance: 2.8,
        jumpscareStyle: "front",
      },
    };

    return {
      ...defaults,
      ...(templates[anomaly.id] ?? {}),
    };
  }
}
