import { mkdir, cp } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const projectRoot = process.cwd();
const sourceWasm = resolve(projectRoot, 'node_modules/@mediapipe/tasks-vision/wasm');
const destinationWasm = resolve(projectRoot, 'public/mediapipe/wasm');
const modelUrl = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const modelPath = resolve(projectRoot, 'public/mediapipe/pose_landmarker_lite.task');

await mkdir(dirname(destinationWasm), { recursive: true });
await cp(sourceWasm, destinationWasm, { recursive: true });

const response = await fetch(modelUrl);
if (!response.ok) throw new Error(`MediaPipe model download failed: HTTP ${response.status}`);
const model = new Uint8Array(await response.arrayBuffer());
if (model.byteLength < 100_000) throw new Error('MediaPipe model download is unexpectedly small.');
await mkdir(dirname(modelPath), { recursive: true });
await (await import('node:fs/promises')).writeFile(modelPath, model);
console.log(`Prepared local MediaPipe WASM and model (${model.byteLength} bytes).`);
