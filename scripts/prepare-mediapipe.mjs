import { mkdir, cp, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const projectRoot = process.cwd();
const sourceWasm = resolve(projectRoot, 'node_modules/@mediapipe/tasks-vision/wasm');
const destinationWasm = resolve(projectRoot, 'public/mediapipe/wasm');
const sourceServiceWorker = resolve(projectRoot, 'sw.js');
const destinationServiceWorker = resolve(projectRoot, 'public/sw.js');
const modelUrl = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const modelPath = resolve(projectRoot, 'public/mediapipe/pose_landmarker_lite.task');
const objectModelUrl = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';
const objectModelPath = resolve(projectRoot, 'public/mediapipe/efficientdet_lite0.tflite');

await mkdir(dirname(destinationWasm), { recursive: true });
await mkdir(dirname(destinationServiceWorker), { recursive: true });
await cp(sourceServiceWorker, destinationServiceWorker);
await cp(sourceWasm, destinationWasm, { recursive: true });

const response = await fetch(modelUrl);
if (!response.ok) throw new Error(`MediaPipe model download failed: HTTP ${response.status}`);
const model = new Uint8Array(await response.arrayBuffer());
if (model.byteLength < 100_000) throw new Error('MediaPipe model download is unexpectedly small.');
await mkdir(dirname(modelPath), { recursive: true });
await writeFile(modelPath, model);

const objectResponse = await fetch(objectModelUrl);
if (!objectResponse.ok) throw new Error(`MediaPipe object detector download failed: HTTP ${objectResponse.status}`);
const objectModel = new Uint8Array(await objectResponse.arrayBuffer());
if (objectModel.byteLength < 500_000) throw new Error('MediaPipe object detector model is unexpectedly small.');
await writeFile(objectModelPath, objectModel);
console.log(`Prepared local MediaPipe WASM, pose model (${model.byteLength} bytes) and object detector (${objectModel.byteLength} bytes).`);
