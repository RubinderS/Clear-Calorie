import * as THREE from 'three';
import type {AnimationFrame} from '@/lib/exercise-animation';
import {overheadPress, pressHandAt} from '../moves/overhead-press';
import {frontStance} from '../moves/stance';
import {skeleton, type Body, type Side} from '../rig';
import type {Skeleton} from '../skeleton';

/** Facing +z, the middle of the hips over the origin. */

/** Feet about shoulder-width: each leg's spread from vertical. */
export const LEG_SPREAD_DEG = 5;

/** The hips stay still: only the arms move. */
export const BODY: Body = frontStance(LEG_SPREAD_DEG).body;

/** The hand on `side` at a point in the rep: 0 = dumbbells at the shoulders, 1 = locked out. */
export function handAt(progress: number, side: Side): THREE.Vector3 {
  return pressHandAt(BODY, progress, side);
}

/** The rabbit at a point in the rep: 0 = dumbbells at the shoulders, 1 = pressed overhead. */
export function shoulderPressPose(progress: number): Skeleton {
  const {legs, feet} = frontStance(LEG_SPREAD_DEG);
  return skeleton(BODY, {legs, feet, ...overheadPress(BODY, progress)});
}

export function pose(frame: AnimationFrame): Skeleton {
  return shoulderPressPose(frame.progress);
}
