/**
 * Fixtures synthétiques pour les tests locaux d'analyse vidéo Coach In.
 * Ces données sont entièrement artificielles : elles ne représentent aucun joueur
 * réel et ne doivent jamais être présentées comme des résultats biomécaniques.
 */
const LANDMARK_COUNT = 33;

function makeLandmarks({ trunkX, trunkY, wristX, wristY, ankleX, visibility }) {
  const points = Array.from({ length: LANDMARK_COUNT }, () => ({
    x: 0.5, y: 0.5, z: 0, visibility
  }));
  for (const id of [11, 12, 23, 24]) points[id] = { x: trunkX, y: trunkY, z: 0, visibility };
  for (const id of [15, 16]) points[id] = { x: wristX, y: wristY, z: 0, visibility };
  for (const id of [27, 28]) points[id] = { x: ankleX, y: 0.85, z: 0, visibility };
  return points;
}

function motionFrames({ count = 30, movementStart = 6, peakAt = 15, visibility = 0.9, armDominant = false }) {
  return Array.from({ length: count }, (_, index) => {
    const progress = index < movementStart
      ? 0
      : index <= peakAt
        ? (index - movementStart) * 0.012
        : Math.max(0, (peakAt - movementStart) * 0.012 - (index - peakAt) * 0.009);
    const trunkX = 0.45 + (armDominant ? progress * 0.15 : progress);
    const wristX = 0.35 + progress * (armDominant ? 4 : 2);
    const wristY = 0.4 - progress * (armDominant ? 3 : 1);
    return {
      timestamp: index / 10,
      visibility,
      landmarks: makeLandmarks({
        trunkX,
        trunkY: 0.35 + progress * 0.2,
        wristX,
        wristY,
        ankleX: 0.45 + progress * 0.5,
        visibility
      }),
      joint_angles: { left_knee: 120, right_knee: 118, left_elbow: 95, right_elbow: 100 },
      frame_metrics: { shoulder_tilt_deg: 4, trunk_lean_from_vertical_deg: 8 },
      foot_spacing_image_ratio: 0.42
    };
  });
}

function stationaryFrames(count = 30, visibility = 0.9) {
  return Array.from({ length: count }, (_, index) => ({
    timestamp: index / 10,
    visibility,
    landmarks: makeLandmarks({
      trunkX: 0.45, trunkY: 0.35, wristX: 0.35, wristY: 0.4, ankleX: 0.45, visibility
    })
  }));
}

export const syntheticVideoFixtures = Object.freeze({
  forehand: Object.freeze({
    description: 'Simulation d’un coup droit avec déplacement corporel progressif.',
    strokeType: 'forehand',
    frames: motionFrames({})
  }),
  serve: Object.freeze({
    description: 'Simulation d’un service avec mouvement dominant du bras.',
    strokeType: 'serve',
    frames: motionFrames({ movementStart: 4, peakAt: 17, armDominant: true })
  }),
  stationary: Object.freeze({
    description: 'Simulation d’un joueur presque immobile.',
    strokeType: 'general',
    frames: stationaryFrames()
  }),
  lowVisibility: Object.freeze({
    description: 'Simulation d’une détection difficile avec faible visibilité des repères.',
    strokeType: 'forehand',
    frames: motionFrames({ visibility: 0.25 })
  })
});
