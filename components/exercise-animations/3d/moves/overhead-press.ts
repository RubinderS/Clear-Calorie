import * as THREE from 'three';
import {lerp} from '@/lib/exercise-animation';
import {SIDE_SIGN, armTo, grippingPaw, type Body, type Side} from '../rig';
import type {Skeleton} from '../skeleton';

/**
 * Pressing a dumbbell in each hand from the shoulders to overhead, the torso
 * upright and still. The standing and seated shoulder presses share it.
 */

/**
 * Where each hand is from its shoulder: out to the side, up, and a little in
 * front. At the bottom the dumbbells sit just above the shoulders with the
 * forearms upright; at the top the arms are long, just outside the ears.
 */
export const HAND_FROM_SHOULDER = {
  bottom: {out: 0.6, up: 0.45, forward: 0.06},
  top: {out: 0.28, up: 1.13, forward: 0.06},
};

/** The hand on `side` at a point in the rep: 0 = dumbbells at the shoulders, 1 = locked out. */
export function pressHandAt(body: Body, progress: number, side: Side): THREE.Vector3 {
  const {bottom, top} = HAND_FROM_SHOULDER;
  return body.shoulderOf(side)
    .addScaledVector(body.right, SIDE_SIGN[side] * lerp(bottom.out, top.out, progress))
    .addScaledVector(body.up, lerp(bottom.up, top.up, progress))
    .addScaledVector(body.forward, lerp(bottom.forward, top.forward, progress));
}

/** The arms and paws at a point in the rep: 0 = dumbbells at the shoulders, 1 = pressed overhead. */
export function overheadPress(body: Body, progress: number): Pick<Skeleton, 'arms' | 'paws'> {
  // Elbows point out to the sides and down, under the wrists.
  const elbows = (side: Side) => body.right.clone().multiplyScalar(SIDE_SIGN[side]).sub(body.up);
  const arm = (side: Side) => armTo(body.shoulderOf(side), pressHandAt(body, progress, side), elbows(side));
  const arms = {left: arm('left'), right: arm('right')};
  // Palms forward: the handle across, square to the forearm, the palm behind it and the fingers over the top.
  const paw = (side: Side) => {
    const {elbow, wrist} = arms[side];
    const along = wrist.clone().sub(elbow).normalize();
    const across = body.right.clone().addScaledVector(along, -body.right.dot(along));
    return grippingPaw(wrist, across, body.forward.clone().negate(), along);
  };
  return {arms, paws: {left: paw('left'), right: paw('right')}};
}
