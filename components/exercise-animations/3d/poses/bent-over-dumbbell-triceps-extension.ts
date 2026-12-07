import * as THREE from 'three';
import {lerp, type AnimationFrame} from '@/lib/exercise-animation';
import {
  FOOT,
  RIG,
  SHOULDER_HALF,
  SIDE_SIGN,
  X,
  Y,
  armTo,
  bodyFrame,
  flatFoot,
  grippingPaw,
  legTo,
  levelHead,
  skeleton,
  toesOut,
  turn,
  v,
  type Side,
} from '../rig';
import type {Skeleton} from '../skeleton';

/**
 * Facing +x, sitting on the seat of an incline bench, the hips over the
 * origin, leaning forward with the chest on the inclined pad in front and
 * the feet planted wide either side of it. Both arms kick back at once: the
 * upper arms are held up and back by the sides, and only the forearms move,
 * from a right angle to straight back in line with the upper arms.
 */

/** The torso leans forward onto the pad, this far from upright. */
export const LEAN_DEG = 40;
/** Sitting on the seat, leaning forward onto the pad. */
export const BODY = bodyFrame(
  v(0, 0.87, 0),
  v(Math.sin(THREE.MathUtils.degToRad(LEAN_DEG)), Math.cos(THREE.MathUtils.degToRad(LEAN_DEG)), 0),
  X,
);
/** Seat pad under the hips: front to back along x, and its top and bottom; short in front so the thighs pass over its edge. */
export const SEAT = {left: -0.42, right: 0.14, top: 0.6, bottom: 0.46};
/**
 * The chest pad, along the torso from the hips: from the belly, above the
 * thighs, to the upper chest, and narrower than the shoulders so the arms
 * pass beside it.
 */
export const PAD = {start: 0.45, end: 1.1, width: 0.4};
/** The planted ankles: in front, wide either side of the pad, the toes turned out. */
export const ANKLES = {
  left: v(0.5, FOOT.ankle, 0.45),
  right: v(0.5, FOOT.ankle, -0.45),
} satisfies Record<Side, THREE.Vector3>;
const TOE_OUT_DEG = 20;
/** The upper arms point back, this far below horizontal: lifted behind the line of the back. */
export const UPPER_ARM_DEG = 15;
/** Each elbow sits this far out from the middle, just outside the body. */
export const ELBOW_HALF = 0.42;
/**
 * The carrying angle: the forearms fold down and a little out, this much
 * across for each unit down, so the dumbbells hang clear of the waist.
 */
const FOLD_OUT = 0.3;
/** How far the forearms fold down from the line of the upper arms: a right angle, then arms straight back. */
export const ELBOW_FOLD_DEG = {start: 90, end: 0};
/** Chin over the top of the pad, eyes ahead and a little down. */
const HEAD_NOD = 10;

const rad = THREE.MathUtils.degToRad;

/** The upper arm's way back from the shoulder on `side`: down a little from level, a little out. */
function upperArm(side: Side): THREE.Vector3 {
  const out = (ELBOW_HALF - SHOULDER_HALF) / RIG.upperArm;
  const along = Math.sqrt(1 - out ** 2);
  return X.clone().multiplyScalar(-Math.cos(rad(UPPER_ARM_DEG)) * along)
    .addScaledVector(Y, -Math.sin(rad(UPPER_ARM_DEG)) * along)
    .addScaledVector(BODY.right, SIDE_SIGN[side] * out);
}

/** Each elbow, held still up and back by the side. */
export function elbowOf(side: Side): THREE.Vector3 {
  return BODY.shoulderOf(side).addScaledVector(upperArm(side), RIG.upperArm);
}

/** The paw on `side` at a point in the rep: 0 = forearm folded down, 1 = arm straight back. */
export function handAt(progress: number, side: Side): THREE.Vector3 {
  const upper = upperArm(side);
  // The elbow is a hinge: the forearm turns from the line of the upper arm down towards the floor, and a little out.
  const toward = Y.clone().negate().addScaledVector(BODY.right, SIDE_SIGN[side] * FOLD_OUT);
  const hinge = new THREE.Vector3().crossVectors(upper, toward);
  const fold = lerp(ELBOW_FOLD_DEG.start, ELBOW_FOLD_DEG.end, progress);
  return elbowOf(side).addScaledVector(turn(upper, hinge, fold), RIG.forearm);
}

/** The rabbit at a point in the rep: 0 = elbows at a right angle, 1 = arms straight back. */
export function bentOverTricepsExtensionPose(progress: number): Skeleton {
  // The elbows stay where they're held: bend them towards there.
  const arm = (side: Side) =>
    armTo(BODY.shoulderOf(side), handAt(progress, side), elbowOf(side).sub(BODY.shoulderOf(side)));
  const arms = {left: arm('left'), right: arm('right')};
  // Neutral grip, palms facing in: the handle square to the forearm in the plane it swings in,
  // the palm on its outside.
  const paw = (side: Side) => {
    const {elbow, wrist} = arms[side];
    const along = wrist.clone().sub(elbow).normalize();
    const outward = BODY.right.clone().multiplyScalar(SIDE_SIGN[side]);
    return grippingPaw(wrist, new THREE.Vector3().crossVectors(outward, along), outward, along);
  };
  // Straddling the bench: the knees point forward and out over the toes, clear of the pad.
  const toes = (side: Side) => toesOut(X, side, TOE_OUT_DEG);
  const leg = (side: Side) => legTo(BODY.hipOf(side), ANKLES[side], toes(side));
  return skeleton(BODY, {
    head: levelHead(BODY, HEAD_NOD),
    arms,
    legs: {left: leg('left'), right: leg('right')},
    feet: {left: flatFoot(ANKLES.left, toes('left')), right: flatFoot(ANKLES.right, toes('right'))},
    paws: {left: paw('left'), right: paw('right')},
  });
}

export function pose(frame: AnimationFrame): Skeleton {
  return bentOverTricepsExtensionPose(frame.progress);
}
