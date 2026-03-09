import * as tf from "@tensorflow/tfjs";
import { ANOMALY_LIBRARY } from "./constants.js";
import { clamp } from "./utils.js";

const INPUT_SIZE = 17;
const HIDDEN_UNITS = 16;
const TRAINING_EPOCHS = 24;
const ONLINE_EPOCHS = 3;
const MODEL_STORAGE_KEY = "adaptive-corridor-fear-model-v6";

function normalizeFeature(value, max) {
  return clamp(value / max, 0, 1);
}

export class NeuralFearModel {
  constructor() {
    this.model = null;
    this.ready = false;
  }

  ensureModel() {
    if (this.model) return;
    this.model = this.createModel();
  }

  createModel() {
    const model = tf.sequential();
    model.add(tf.layers.dense({ inputShape: [INPUT_SIZE], units: HIDDEN_UNITS, activation: "relu" }));
    model.add(tf.layers.dense({ units: HIDDEN_UNITS, activation: "relu" }));
    model.add(tf.layers.dense({ units: ANOMALY_LIBRARY.length, activation: "softmax" }));
    model.compile({
      optimizer: tf.train.adam(0.02),
      loss: "categoricalCrossentropy",
      metrics: ["accuracy"],
    });
    return model;
  }

  recordToFeatures(record) {
    const closeness =
      record.minDistanceToAnomaly == null ? 0.15 : 1 - clamp(record.minDistanceToAnomaly / 20, 0, 1);
    return [
      normalizeFeature(record.averageSpeed ?? 0, 5),
      normalizeFeature(record.averageYawVelocity ?? 0, 4),
      normalizeFeature(record.hesitationTime ?? 0, 5),
      normalizeFeature(record.backwardTime ?? 0, 4),
      normalizeFeature(record.lookTimeAtAnomaly ?? 0, 4),
      normalizeFeature(record.turningFrequency ?? 0, 8),
      normalizeFeature(record.panicSpikes ?? 0, 5),
      closeness,
      normalizeFeature(record.mouseShakeTime ?? 0, 4),
      normalizeFeature(record.lookbackCount ?? 0, 6),
      normalizeFeature(record.sprintTime ?? 0, 5),
      normalizeFeature(record.stopStartCount ?? 0, 8),
      normalizeFeature(record.directionChangeCount ?? 0, 8),
      normalizeFeature(record.retreatBurstTime ?? 0, 4),
      normalizeFeature(record.closeLookJitter ?? 0, 4),
      normalizeFeature(record.wallHuggingTime ?? 0, 10),
      normalizeFeature(record.paranoiaCheckCount ?? 0, 8),
    ];
  }

  reactionWeight(record) {
    return clamp(
      0.3 +
      (record.reactionIntensity ?? 0) * 0.4 +
      (record.avoidanceBehavior ?? 0) * 0.2 +
      (record.curiosityBehavior ?? 0) * 0.1,
      0.2,
      1,
    );
  }

  targetForRecord(record) {
    const target = new Array(ANOMALY_LIBRARY.length).fill(0.001 / Math.max(1, ANOMALY_LIBRARY.length - 1));
    const index = ANOMALY_LIBRARY.findIndex((anomaly) => anomaly.id === record.anomalyId);
    if (index >= 0) {
      target[index] = 0.999;
    }
    return target;
  }

  aggregateFeatures(records) {
    if (!records.length) {
      return [0.3, 0.22, 0.18, 0.12, 0.22, 0.18, 0.12, 0.2, 0.1, 0.08, 0.12, 0.1, 0.08, 0.09, 0.08, 0.1, 0.1];
    }
    const sums = new Array(INPUT_SIZE).fill(0);
    records.forEach((record) => {
      this.recordToFeatures(record).forEach((value, index) => {
        sums[index] += value;
      });
    });
    return sums.map((value) => value / records.length);
  }

  async train(dataset, onProgress) {
    const records = dataset.filter((record) => record.anomalyId && record.anomalyId !== "none");
    if (!records.length) {
      this.ready = false;
      return this.predictScores(this.aggregateFeatures([]));
    }
    await tf.ready();
    this.ensureModel();
    const expandedRecords = records.flatMap((record) =>
      Array.from({ length: Math.max(1, Math.round(this.reactionWeight(record) * 4)) }, () => record),
    );

    const xs = tf.tensor2d(expandedRecords.map((record) => this.recordToFeatures(record)), [
      expandedRecords.length,
      INPUT_SIZE,
    ]);
    const ys = tf.tensor2d(expandedRecords.map((record) => this.targetForRecord(record)), [
      expandedRecords.length,
      ANOMALY_LIBRARY.length,
    ]);

    try {
      await this.model.fit(xs, ys, {
        epochs: TRAINING_EPOCHS,
        batchSize: Math.max(1, Math.min(8, expandedRecords.length)),
        shuffle: true,
        callbacks: {
          onEpochEnd: async (epoch, logs) => {
            onProgress?.({
              epoch: epoch + 1,
              totalEpochs: TRAINING_EPOCHS,
              progress: (epoch + 1) / TRAINING_EPOCHS,
              loss: logs?.loss ?? 0,
            });
            await tf.nextFrame();
          },
        },
      });
    } finally {
      xs.dispose();
      ys.dispose();
    }

    this.ready = true;
    return this.predictScores(this.aggregateFeatures(records));
  }

  async fineTune(record) {
    if (!this.ready || !this.model || !record || record.anomalyId === "none") return;
    const xs = tf.tensor2d([this.recordToFeatures(record)], [1, INPUT_SIZE]);
    const ys = tf.tensor2d([this.targetForRecord(record)], [1, ANOMALY_LIBRARY.length]);
    try {
      await this.model.fit(xs, ys, {
        epochs: ONLINE_EPOCHS,
        batchSize: 1,
        shuffle: false,
        verbose: 0,
      });
    } finally {
      xs.dispose();
      ys.dispose();
    }
  }

  async save() {
    if (!this.ready || !this.model) return false;
    try {
      await this.model.save(`indexeddb://${MODEL_STORAGE_KEY}`);
      return true;
    } catch {
      return false;
    }
  }

  async load() {
    await tf.ready();
    try {
      const model = await tf.loadLayersModel(`indexeddb://${MODEL_STORAGE_KEY}`);
      model.compile({
        optimizer: tf.train.adam(0.02),
        loss: "categoricalCrossentropy",
        metrics: ["accuracy"],
      });
      this.model = model;
      this.ready = true;
      return true;
    } catch {
      return false;
    }
  }

  async clearSavedModel() {
    try {
      await tf.io.removeModel(`indexeddb://${MODEL_STORAGE_KEY}`);
    } catch { }
    if (this.model) {
      this.model.dispose();
    }
    this.model = null;
    this.ready = false;
  }

  predictScores(features) {
    if (!this.model || !this.ready) {
      const fallback = {};
      ANOMALY_LIBRARY.forEach((anomaly) => {
        fallback[anomaly.id] = 1 / ANOMALY_LIBRARY.length;
      });
      return fallback;
    }
    return tf.tidy(() => {
      const input = tf.tensor2d([features], [1, INPUT_SIZE]);
      const output = this.model.predict(input);
      const values = Array.from(output.dataSync());
      return Object.fromEntries(
        ANOMALY_LIBRARY.map((anomaly, index) => [anomaly.id, values[index] ?? 0]),
      );
    });
  }
}
