import type {AnimationFrame} from '@/lib/exercise-animation';
import {SEATED_HEAD_AHEAD, inclineBody, seatedLegs} from '../moves/bench';
import {overheadPress} from '../moves/overhead-press';
import {levelHead, skeleton} from '../rig';
import type {Skeleton} from '../skeleton';

/**
 * Facing +x, the hips in the corner of a bench set upright over the origin,
 * the back against its pad and the feet flat on the floor.
 */

/** The bench's back pad, in degrees above the floor: straight up. */
export const INCLINE_DEG = 90;
/** Seat pad under the hips: front to back along x, and its top and bottom. */
export const SEAT = {left: -0.26, right: 0.5, top: 0.6, bottom: 0.46};
/** Sitting tall against the pad: only the arms move. */
export const BODY = inclineBody(INCLINE_DEG);

/** The rabbit at a point in the rep: 0 = dumbbells at the shoulders, 1 = pressed overhead. */
export function seatedPressPose(progress: number): Skeleton {
  return skeleton(BODY, {
    head: levelHead(BODY, 0, SEATED_HEAD_AHEAD),
    ...seatedLegs(BODY),
    ...overheadPress(BODY, progress),
  });
}

export function pose(frame: AnimationFrame): Skeleton {
  return seatedPressPose(frame.progress);
}
