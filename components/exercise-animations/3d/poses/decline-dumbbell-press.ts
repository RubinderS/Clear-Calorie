import * as THREE from 'three';
import type {AnimationFrame} from '@/lib/exercise-animation';
import {
  RIG,
  SIDE_SIGN,
  X,
  Y,
  armTo,
  bodyFrame,
  grippingPaw,
  legTo,
  lerp3,
  lookingUp,
  pitchedFoot,
  skeleton,
  v,
  type Side,
} from '../rig';
import type {Skeleton} from '../skeleton';

/**
 * Lying back on a decline bench, head towards -x and lower than the hips,
 * the knees over one roller and the ankles hooked behind another: pressing
 * a dumbbell in each hand from beside the lower chest.
 */

/** The bench's pad, in degrees the head end drops below level. */
export const DECLINE_DEG = 20;
const rad = THREE.MathUtils.degToRad;
/** Lying on the pad, the hips over the origin and the shoulders below them. */
export const BODY = bodyFrame(v(0, 1.21, 0), v(-Math.cos(rad(DECLINE_DEG)), -Math.sin(rad(DECLINE_DEG)), 0), Y);
/** The pad under the torso and head, along the body from the hips. */
export const PAD = {start: -0.12, end: 1.72, width: 0.55};

/** The thighs rise this far above level to the knees, and the shins hang straight down. */
const THIGH_DEG = 7;
/** The middle of the knees and of the ankles. */
const KNEES = BODY.hip.clone().add(v(Math.cos(rad(THIGH_DEG)), Math.sin(rad(THIGH_DEG)), 0).multiplyScalar(RIG.thigh));
const ANKLES = KNEES.clone().addScaledVector(Y, -RIG.shin);
/** The rollers across the bench: under the crook of the knees, and in front of the ankles, just above the feet. */
export const ROLLERS = {
  radius: 0.08,
  knees: KNEES.clone().add(v(-0.19, -0.285, 0)),
  ankles: ANKLES.clone().add(v(0.185, 0.11, 0)),
};

/** How far each hand is out from the middle: as wide as the flat press. */
export const HAND_HALF = 0.42;
/** The middle of the hands: beside the lower chest, straight up to over the shoulders. */
export const DUMBBELLS = {
  top: BODY.shoulder.clone().add(v(0.03, 1.17, 0)),
  bottom: BODY.at(0, 0.88, 0.34),
};
/** Head back on the pad, chin a little tucked, eyes on the hands: looking this far above level towards the feet. */
const HEAD_DEG = 80;
/** The head rests on the pad: this far up off the line of the torso. */
const HEAD_AHEAD = 0.07;

/** The middle of the hands at a point in the rep: 0 = arms locked out, 1 = dumbbells at the chest. */
export function dumbbellsAt(progress: number): THREE.Vector3 {
  return lerp3(DUMBBELLS.top, DUMBBELLS.bottom, progress);
}

/** The rabbit at a point in the rep: 0 = arms locked out, 1 = dumbbells at the chest. */
export function declinePressPose(progress: number): Skeleton {
  const hands = dumbbellsAt(progress);
  // Elbows drop below the bench, out wide of the pad and a little towards the hips.
  const elbows = (side: Side) => Y.clone().negate()
    .addScaledVector(BODY.right, SIDE_SIGN[side] * 1.2)
    .addScaledVector(X, 0.3);
  const arm = (side: Side) =>
    armTo(BODY.shoulderOf(side), hands.clone().addScaledVector(BODY.right, SIDE_SIGN[side] * HAND_HALF), elbows(side));
  const arms = {left: arm('left'), right: arm('right')};
  // Palms towards the feet: the handle across, square to the forearm, the palm on the head's side
  // and the fingers over the top.
  const paw = (side: Side) => {
    const {elbow, wrist} = arms[side];
    const along = wrist.clone().sub(elbow).normalize();
    const across = BODY.right.clone().addScaledVector(along, -BODY.right.dot(along));
    return grippingPaw(wrist, across, X.clone().negate(), along);
  };
  // The knees point up over the roller, hip-width apart.
  const ankle = (side: Side) => BODY.hipOf(side).add(ANKLES).sub(BODY.hip);
  const leg = (side: Side) => legTo(BODY.hipOf(side), ankle(side), Y);
  // Level feet, held off the floor.
  const foot = (side: Side) => pitchedFoot(ankle(side), X, 0);
  return skeleton(BODY, {
    head: lookingUp(BODY, HEAD_DEG, HEAD_AHEAD),
    arms,
    legs: {left: leg('left'), right: leg('right')},
    feet: {left: foot('left'), right: foot('right')},
    paws: {left: paw('left'), right: paw('right')},
  });
}

export function pose(frame: AnimationFrame): Skeleton {
  return declinePressPose(frame.progress);
}
