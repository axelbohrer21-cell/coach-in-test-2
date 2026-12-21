import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Open-license real tennis footage used only as a deterministic pose-analysis fixture.
// Source: Wikimedia Commons, "Federer v. Clilic Practice with Crowd.webm", JC,
// CC BY-SA 2.0: https://commons.wikimedia.org/wiki/File:Federer_v._Clilic_Practice_with_Crowd.webm

test('décode un vrai clip de tennis et produit des annotations ciblées avec un runtime de pose déterministe', async ({ page }, testInfo) => {
  const isWebKit = testInfo.project.name === 'webkit-iphone';
  test.setTimeout(180_000);

  const videoFile = isWebKit ? 'tennis-practice.mp4' : 'tennis-practice.webm';
  const videoMime = isWebKit ? 'video/mp4' : 'video/webm';
  const video = await readFile(new URL('./fixtures/' + videoFile, import.meta.url));
  // Le vrai clip est décodé par le navigateur ; le runtime MediaPipe est simulé pour rendre
  // le test déterministe même lorsque le navigateur CI n'a pas d'accès aux CDN externes.
  const fakeLandmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.98, presence: 0.98 }));
  const visible = {
    0:[0.50,0.12], 1:[0.48,0.10], 2:[0.52,0.10], 3:[0.45,0.12], 4:[0.55,0.12],
    5:[0.48,0.14], 6:[0.52,0.14], 7:[0.44,0.13], 8:[0.56,0.13], 9:[0.49,0.15], 10:[0.51,0.15],
    11:[0.42,0.28], 12:[0.58,0.28], 13:[0.32,0.40], 14:[0.68,0.42],
    15:[0.25,0.48], 16:[0.80,0.32], 17:[0.23,0.50], 18:[0.82,0.30],
    19:[0.27,0.50], 20:[0.83,0.32], 21:[0.24,0.47], 22:[0.80,0.34],
    23:[0.45,0.52], 24:[0.55,0.52], 25:[0.43,0.68], 26:[0.57,0.68],
    27:[0.41,0.86], 28:[0.59,0.86], 29:[0.39,0.88], 30:[0.61,0.88],
    31:[0.45,0.89], 32:[0.63,0.89]
  };
  for (const [index, point] of Object.entries(visible)) {
    fakeLandmarks[Number(index)] = { x: point[0], y: point[1], z: 0, visibility: 0.98, presence: 0.98 };
  }
  await page.goto('/');
  await page.evaluate((points) => {
    window.__COACH_IN_POSE_RUNTIME__ = {
      mp: {
        PoseLandmarker: {
          createFromOptions: async () => ({
            detectForVideo: () => ({ landmarks: [points.map(point => ({ ...point }))] }),
            close: () => {}
          })
        }
      },
      vision: {},
      source: 'runtime déterministe E2E'
    };
  }, fakeLandmarks);
  await page.locator('body').evaluate(body => {
    const input = document.createElement('input');
    input.type = 'file';
    input.id = 'tennis-video-fixture';
    body.append(input);
  });
  await page.locator('#tennis-video-fixture').setInputFiles({
    name: videoFile,
    mimeType: videoMime,
    buffer: video
  });

  const result = await page.evaluate(async () => {
    const file = document.querySelector('#tennis-video-fixture').files[0];
    const { analyzeVideoPose, setPoseRuntimeForTests } = await import('/src/domain/video-pose.js');
    setPoseRuntimeForTests(window.__COACH_IN_POSE_RUNTIME__);
    const { buildTargetedVideoEvidence } = await import('/src/domain/video-target-analysis.js');
    const pose = await analyzeVideoPose(file, {
      startSeconds: 0,
      endSeconds: 2,
      indicators: ['Hauteur du coude'],
      handedness: 'right'
    });
    if (!pose.available) return { available: false, reason: pose.reason || 'Aucune pose détectée.' };
    const evidence = buildTargetedVideoEvidence(pose, {
      strokeType: 'serve',
      handedness: 'right',
      indicators: ['Hauteur du coude']
    });
    const indicator = evidence.indicators[0];
    return {
      available: true,
      frames: pose.frames.length,
      requestedSamples: pose.summary.samples_requested,
      annotatedImages: pose.summary.annotated_images,
      hasOverlay: pose.frames.some(frame => Boolean(frame.overlay_data_url)),
      indicatorStatus: indicator?.status || null,
      measurementCount: indicator?.measurements?.length || 0,
      measurementKeys: (indicator?.measurements || []).map(item => item.key)
    };
  });

  expect(result.available, result.reason || 'Le moteur de pose n’a pas traité le clip.').toBe(true);
  expect(result.frames).toBeGreaterThanOrEqual(3);
  expect(result.annotatedImages).toBeGreaterThan(0);
  expect(result.hasOverlay).toBe(true);
  expect(result.indicatorStatus).toBe('measured_context_only');
  expect(result.measurementCount).toBeGreaterThan(0);
  expect(result.measurementKeys).toContain('right_elbow_height_relative_to_shoulder_ratio');
  expect(result.measurementKeys).not.toContain('right_elbow');
});


test('initialise le vrai modèle MediaPipe local et infère sur une séquence de tennis', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const isWebKit = testInfo.project.name === 'webkit-iphone';
  test.skip(isWebKit, 'Le test du modèle MediaPipe réel utilise le clip WebM de référence sur Chromium ; WebKit/iPhone reste couvert par le test de décodage et le runtime déterministe.');
  const videoFile = isWebKit ? 'tennis-practice.mp4' : 'tennis-practice.webm';
  const videoMime = isWebKit ? 'video/mp4' : 'video/webm';
  const video = await readFile(new URL('./fixtures/' + videoFile, import.meta.url));
  await page.goto('/');
  await page.locator('body').evaluate(body => {
    const input = document.createElement('input');
    input.type = 'file';
    input.id = 'real-mediapipe-video';
    body.append(input);
  });
  await page.locator('#real-mediapipe-video').setInputFiles({
    name: videoFile,
    mimeType: videoMime,
    buffer: video
  });

  const result = await page.evaluate(async () => {
    const file = document.querySelector('#real-mediapipe-video').files[0];
    const { analyzeVideoPose } = await import('/src/domain/video-pose.js');
    const pose = await analyzeVideoPose(file, {
      startSeconds: 0,
      endSeconds: 2,
      indicators: ['Hauteur du coude'],
      handedness: 'right',
      enableObjectDetection: true
    });
    return {
      available: pose.available,
      reason: pose.reason || null,
      model: pose.model || null,
      frames: pose.frames?.length || 0,
      annotatedImages: pose.summary?.annotated_images || 0,
      meanVisibility: pose.summary?.mean_visibility || 0,
      objectDetectorLoaded: /EfficientDet Lite0/.test(pose.object_detection?.model || ''),
      ballTrackingStatus: pose.object_detection?.ball?.status || 'not_available'
    };
  });

  expect(result.available, result.reason || 'MediaPipe réel ne retourne aucune pose.').toBe(true);
  expect(result.model).toContain('moteur intégré');
  expect(result.frames).toBeGreaterThanOrEqual(3);
  expect(result.annotatedImages).toBeGreaterThan(0);
  expect(result.meanVisibility).toBeGreaterThan(0.35);
  expect(result.objectDetectorLoaded, 'Le détecteur de balle local doit être initialisé avec son modèle embarqué.').toBe(true);
  expect(['detected_with_gaps','single_detection','not_detected']).toContain(result.ballTrackingStatus);
});
