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
  await page.route('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/vision_bundle.mjs', route => route.fulfill({
    status: 200,
    contentType: 'text/javascript',
    headers: { 'access-control-allow-origin': '*' },
    body: `
      const points = ${JSON.stringify(fakeLandmarks)};
      export const FilesetResolver = { forVisionTasks: async () => ({}) };
      export const PoseLandmarker = {
        createFromOptions: async () => ({
          detectForVideo: () => ({ landmarks: [points.map(point => ({ ...point }))] }),
          close: () => {}
        })
      };
    `
  }));

  await page.goto('/');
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
    const { analyzeVideoPose } = await import('/src/domain/video-pose.js');
    const { buildTargetedVideoEvidence } = await import('/src/domain/video-target-analysis.js');
    const pose = await analyzeVideoPose(file, {
      startSeconds: 0,
      endSeconds: 7.5,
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
  expect(result.measurementKeys).toContain('right_elbow');
});
