import type {AnimationFrame} from '@/lib/exercise-animation';
import {curlWith, overhandPaw} from '../moves/standing';
import type {Skeleton} from '../skeleton';

/** The same curl as the dumbbell curl with an overhand grip: palms back at the bottom, the knuckles leading up. */

export function reverseDumbbellCurlPose(progress: number): Skeleton {
  return curlWith(progress, overhandPaw);
}

export function pose(frame: AnimationFrame): Skeleton {
  return reverseDumbbellCurlPose(frame.progress);
}
