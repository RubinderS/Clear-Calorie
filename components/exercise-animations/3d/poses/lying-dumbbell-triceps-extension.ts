import * as THREE from 'three';
import {lerp, type AnimationFrame} from '@/lib/exercise-animation';
import {LYING, lyingOnBench} from '../moves/bench';
import {RIG, SHOULDER_HALF, SIDE_SIGN, X, Y, armTo, grippingPaw, skeleton, turn, type Side} from '../rig';
import type {Skeleton} from '../skeleton';

/**
 * Lying on the flat bench as for the bench press, head towards -x, a
 * dumbbell in each paw. The upper arms point up, leaning a little back
 * towards the head, and stay still; only the forearms move, lowering the
 * dumbbells beside the head and straightening back up.
 */

/** The upper arms lean back past vertical towards the head, in degrees, and hold there. */
export const UPPER_ARM_DEG = 12;
/** How far the forearms fold back from the line of the upper arms: dumbbells beside the head, then arms long. */
export const ELBOW_FOLD_DEG = {start: 125, end: 0};
/** Each elbow sits this far out from the middle: about shoulder width. */
export const ELBOW_HALF = 0.34;
/**
 * The forearms fold back towards the head and a little out, this much
 * across for each unit back, so the dumbbells come down beside the head.
 */
const FOLD_OUT = 0.37;

const rad = THREE.MathUtils.degToRad;

/** The upper arm's way up from the shoulder on `side`: leaning back towards the head, a little out. */
function upperArm(side: Side): THREE.Vector3 {
  const out = (ELBOW_HALF - SHOULDER_HALF) / RIG.upperArm;
  const along = Math.sqrt(1 - out ** 2);
  return X.clone().multiplyScalar(-Math.sin(rad(UPPER_ARM_DEG)) * along)
    .addScaledVector(Y, Math.cos(rad(UPPER_ARM_DEG)) * along)
    .addScaledVector(LYING.right, SIDE_SIGN[side] * out);
}

/** Each elbow, held still over the shoulder. */
export function elbowOf(side: Side): THREE.Vector3 {
  return LYING.shoulderOf(side).addScaledVector(upperArm(side), RIG.upperArm);
}

/** The paw on `side` at a point in the rep: 0 = dumbbells lowered beside the head, 1 = arms long. */
export function handAt(progress: number, side: Side): THREE.Vector3 {
  const upper = upperArm(side);
  // The elbow is a hinge: the forearm turns from the line of the upper arm towards the head and out.
  const toward = X.clone().negate().addScaledVector(LYING.right, SIDE_SIGN[side] * FOLD_OUT);
  const hinge = new THREE.Vector3().crossVectors(upper, toward);
  const fold = lerp(ELBOW_FOLD_DEG.start, ELBOW_FOLD_DEG.end, progress);
  return elbowOf(side).addScaledVector(turn(upper, hinge, fold), RIG.forearm);
}

/** The rabbit at a point in the rep: 0 = dumbbells lowered beside the head, 1 = arms straight. */
export function lyingTricepsExtensionPose(progress: number): Skeleton {
  // The elbows stay where they're held: bend them towards there.
  const arm = (side: Side) =>
    armTo(LYING.shoulderOf(side), handAt(progress, side), elbowOf(side).sub(LYING.shoulderOf(side)));
  const arms = {left: arm('left'), right: arm('right')};
  // Neutral grip, palms facing in: the handle square to the forearm in the plane it swings in,
  // the palm on its outside.
  const paw = (side: Side) => {
    const {elbow, wrist} = arms[side];
    const along = wrist.clone().sub(elbow).normalize();
    const outward = LYING.right.clone().multiplyScalar(SIDE_SIGN[side]);
    return grippingPaw(wrist, new THREE.Vector3().crossVectors(outward, along), outward, along);
  };
  return skeleton(LYING, {...lyingOnBench(), arms, paws: {left: paw('left'), right: paw('right')}});
}

export function pose(frame: AnimationFrame): Skeleton {
  return lyingTricepsExtensionPose(frame.progress);
}
