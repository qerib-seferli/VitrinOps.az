import { tf, nets, TinyFaceDetectorOptions } from './cpu-face.mjs';

const modes = {
  detect: [nets.tinyFaceDetector, () => import('./detect-weights.mjs'), 320],
  'detect-small': [nets.tinyFaceDetector, () => import('./detect-weights.mjs'), 192],
  landmarks: [nets.faceLandmark68TinyNet, () => import('./landmarks-weights.mjs'), 160],
  compare: [nets.faceRecognitionNet, () => import('./compare-weights.mjs'), 150],
};
const elapsed = start => Math.round((performance.now() - start) * 10) / 10;
const ready = new Map();

async function loadModel(mode) {
  const [network, importWeights] = modes[mode];
  await tf.setBackend('cpu');
  const { specs, payload, loadBytes } = await importWeights();
  const bytes = loadBytes ? await loadBytes() : Uint8Array.fromBase64(payload).buffer;
  const weights = tf.io.decodeWeights(bytes, specs);
  try {
    network.loadFromWeightMap(weights);
  } catch (error) {
    tf.dispose(weights);
    throw error;
  }
}

export async function benchmark(mode) {
  if (!Object.hasOwn(modes, mode)) throw new Error('Unknown benchmark');
  const total = performance.now();
  const model = mode === 'detect-small' ? 'detect' : mode;
  const cold = !ready.has(model);
  if (cold) {
    ready.set(model, loadModel(model).catch(error => {
      ready.delete(model);
      throw error;
    }));
  }
  await ready.get(model);
  const loadMs = elapsed(total);
  const [network, , edge] = modes[mode];
  const input = tf.tensor3d(Uint8Array.from({ length: edge * edge * 3 },
    (_, i) => (i * 131 + (i >>> 5)) & 255), [edge, edge, 3], 'int32');
  const inference = performance.now();
  try {
    const output = model === 'detect'
      ? await network.locateFaces(input, new TinyFaceDetectorOptions({ inputSize: edge }))
      : mode === 'landmarks' ? await network.detectLandmarks(input)
      : await network.computeFaceDescriptor(input);
    const inferenceMs = elapsed(inference);
    return { mode, cold, loadMs, inferenceMs, totalMs: elapsed(total),
      tensorMemoryMiB: Math.round(tf.memory().numBytes / 1048576 * 10) / 10,
      outputSize: output.length ?? output.positions.length };
  } finally {
    input.dispose();
  }
}
