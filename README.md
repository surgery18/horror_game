# Adaptive Corridor: AI-Directed Psychological Horror

Adaptive Corridor is a browser-based first-person psychological horror prototype built with Three.js. It begins as an anomaly-spotting corridor game and evolves into an adaptive system that studies player behavior, builds a local fear profile, and reconfigures anomalies around that profile.

## What is implemented

- A first-person looping corridor rendered with Three.js.
- A prop-dense procedural environment with 20-60 props per corridor section assembled from basic geometry.
- Persistent prop identity and state so the corridor can remember object positions, rotations, and materials.
- Observation, training, adaptive, and finale phases.
- A local lightweight fear model that trains from captured behavior metrics.
- A real in-browser TensorFlow.js neural net that trains on observed player reactions and outputs anomaly-class preferences.
- Modular AI systems:
  - `BehaviorAnalyzer`
  - `FearModel`
  - `HorrorDirector`
  - `EntityGenerator`
  - `MemorySystem`
  - `TrustPatternSystem`
- Procedural entity generation from parameter sets instead of fixed models.
- Procedural audio cues built with WebAudio noise/oscillator synthesis.
- A final personalized corridor that blends the player's strongest fear triggers.

## Controls

- `WASD` or `ArrowUp` / `ArrowDown`: move
- Mouse after clicking the corridor, or `ArrowLeft` / `ArrowRight`: look
- Go through the far exit if the hall is normal
- Turn around and return through the entrance if there is an anomaly
- Click the corridor: lock cursor for mouse look
- `Shift`: move faster
- `F`: toggle fullscreen
- `Esc`: leave fullscreen

## Run locally

```bash
npm install
npm run dev
```

Then open the Vite URL, usually `http://localhost:5173`.

## System architecture

### Corridor and prop system

The corridor uses a fixed seeded layout so props persist across loops until an anomaly alters them. Each prop stores:

- `prop_id`
- `type`
- `position`
- `rotation`
- `scale`
- `material_state`
- `light_state`

Props are placed into logical zones such as wall, floor, ceiling, corner, and door zones. This makes it easy to add more types without rewriting placement logic.

### Observation phase

The first 10 loops present mostly readable anomalies from a predefined library. During each loop the `BehaviorAnalyzer` records:

- player movement speed
- camera rotation velocity
- hesitation time
- distance from anomaly
- turning frequency
- time spent looking at changed objects
- backward movement
- panic camera spikes

Each completed loop creates a dataset row with:

- `reaction_intensity`
- `reaction_time`
- `avoidance_behavior`
- `curiosity_behavior`

### Model training

The training phase now uses a real local neural network in TensorFlow.js. The current model is intentionally small and browser-friendly:

- 8 normalized behavioral input features
- 2 hidden dense layers with 16 neurons each
- softmax output across the anomaly library

The training data comes from observation-phase reaction records. Stronger reactions are emphasized by duplicating high-weight samples during fitting. The network learns anomaly-class preference scores, and those predictions are then blended into the readable fear-tag profile:

- darkness
- uncanny faces
- pursuit
- distortion
- surveillance
- isolation

This keeps training local, fast, and aligned with the original prompt's neural-net requirement while still preserving interpretable fear tags for the UI and finale.

### Adaptive horror phase

Once trained, the `HorrorDirector` selects anomalies using:

- neural net anomaly probabilities
- current fear weights
- memory of previously effective anomalies
- a trust/betrayal rule breaker
- loop-based tension scaling

The fear model also fine-tunes online on new anomaly reactions during adaptive play, so the anomaly-class distribution can keep drifting while the session continues.

This phase introduces:

- decoy changes that are not anomalies
- hidden anomalies inside otherwise normal corridors
- resurfaced anomaly themes that previously scored highly
- stronger use of darkness, spatial distortion, and pursuit cues

### Entity generation

Entities are assembled procedurally from parameters:

- height
- limb length
- movement style
- visibility condition
- face type
- sound profile
- spawn distance
- behavior rule

The current prototype uses primitive meshes for a modular humanoid silhouette. New behaviors and body-part grammars can be added in `src/game/Game.js` and `src/game/AdaptiveSystems.js`.

### Sound

The sound engine uses WebAudio synthesis for:

- ambient buzz
- whispers
- breathing
- footsteps
- metal scrape stingers

These are spatialized relative to the player using stereo panning and distance-based gain.

## Adding new anomaly types

1. Add a new entry to `ANOMALY_LIBRARY` in `src/game/constants.js`.
2. Give it one or more fear tags.
3. Implement its visual logic in `applyAnomaly()` inside `src/game/Game.js`.
4. If needed, update `EntityGenerator` or prop materials for new behaviors.
5. The fear model and director will automatically consider it if the tags are valid.

## External assets

No external art, model, or sound assets are required for the current prototype. Meshes, poster textures, and sounds are generated procedurally in-browser.
