import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Open-license real tennis footage used only as a deterministic pose-analysis fixture.
// Source: Wikimedia Commons, "Federer v. Clilic Practice with Crowd.webm", JC,
// CC BY-SA 2.0: https://commons.wikimedia.org/wiki/File:Federer_v._Clilic_Practice_with_Crowd.webm

test('analyse un vrai clip de tennis et produit des repères ciblés sur le coude', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Le test MediaPipe lourd est exécuté une fois sur Chromium.');
  test.setTimeout(180_000);

  const video = await readFile(new URL('./fixtures/tennis-practice.webm', import.meta.url));
  await page.goto('/');
  await page.locator('body').evaluate(body => {
    const input = document.createElement('input');
    input.type = 'file';
    input.id = 'tennis-video-fixture';
    body.append(input);
  });
  await page.locator('#tennis-video-fixture').setInputFiles({
    name: 'tennis-practice.webm',
    mimeType: 'video/webm',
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
