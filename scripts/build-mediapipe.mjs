import { cp, mkdir, writeFile, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const packageRoot = resolve(root, 'node_modules/@mediapipe/tasks-vision');
const output = resolve(root, 'vendor/mediapipe');
const wasmSource = resolve(packageRoot, 'wasm');
const modelUrl = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

await mkdir(output, { recursive: true });
await cp(resolve(packageRoot, 'vision_bundle.mjs'), resolve(output, 'vision_bundle.mjs'));
await cp(wasmSource, resolve(output, 'wasm'), { recursive: true });

const modelResponse = await fetch(modelUrl, { redirect: 'follow' });
if (!modelResponse.ok) throw new Error('MediaPipe model download failed: HTTP ' + modelResponse.status);
const model = Buffer.from(await modelResponse.arrayBuffer());
if (model.byteLength < 1_000_000) throw new Error('MediaPipe model download is unexpectedly small.');
await writeFile(resolve(output, 'pose_landmarker_lite.task'), model);

const wasmFiles = await (await import('node:fs/promises')).readdir(resolve(output, 'wasm'));
if (!wasmFiles.some(name => name.endsWith('.wasm')) || !wasmFiles.some(name => name.endsWith('.js'))) {
  throw new Error('MediaPipe WASM runtime files are incomplete.');
}
const modelInfo = await stat(resolve(output, 'pose_landmarker_lite.task'));
console.log('Coach In local MediaPipe assets prepared:', {
  wasmFiles: wasmFiles.length,
  modelBytes: modelInfo.size
});
