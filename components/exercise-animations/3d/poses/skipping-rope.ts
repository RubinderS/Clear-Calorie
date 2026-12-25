import * as THREE from 'three';
import {lerp, type AnimationFrame} from '@/lib/exercise-animation';
import {onToes} from '../moves/on-the-spot';
import {
  SIDES,
  SIDE_SIGN,
  X,
  Y,
  armTo,
  bodyFrame,
  grippingPaw,
  legTo,
  levelHead,
  pitchedFoot,
  skeleton,
  toesOut,
  v,
  type Side,
} from '../rig';
import type {Skeleton} from '../skeleton';

/**
 * Facing +x, the hips over the origin: small two-footed hops on the balls of
 * the feet, the rope turned from the wrists by the hips. It comes down in
 * front, passes under the feet at the top of the hop, and goes up behind and
 * over the head while the feet are down.
 */

/** Highest point of each hop, and how much of the rep is spent in the air: the first half. */
export const HOP = 0.2;
export const AIR = 0.5;
/** How far the hips sink as the knees take the landing. */
export const DIP = 0.06;
/** How far the feet tip toes-down, in degrees: on the balls of the feet, and pointed at the top of the hop. */
export const TIPPED = {down: 12, up: 25};
/** From the ankles up to the hips with the knees soft, and how far the ankles sit behind the hips, over the toes. */
const LEG = 1.17;
const ANKLE_BACK = 0.1;
/** The hands in the body's frame: out beside the hips and a little in front. */
const HANDS = {out: 0.62, up: 0.28, forward: 0.32};
/** The small circle each hand turns, leading the rope round. */
export const WRIST_CIRCLE = 0.04;

/** A handle: from inside the fist out to where the rope is tied on, measured from the paw. */
export const HANDLE = {inner: 0.1, outer: 0.3};
/** How far into the rep the rope is straight down, about to sweep back under the feet. */
export const ROPE_DOWN = 0.27;
/** How far the rope hangs out from the handles when it's straight up, clear of the ears; straight down, it just skims the floor. */
const ROPE_UP = 2.6;
const ROPE_OFF_FLOOR = 0.035;
/** The rope's length from handle to handle. It never stretches: where it reaches less far it bows out wider. */
export const ROPE_LENGTH = 5.9;
const ROPE_POINTS = 41;

/** How high the feet are off the floor at a point in the rep. */
export function hopAt(progress: number): number {
  const t = progress / AIR;
  return t < 1 ? HOP * 4 * t * (1 - t) : 0;
}

/** The way the rope points from the handles: straight down as it goes under, forward, up, then behind, counting back round. */
export function ropeDirection(progress: number): THREE.Vector3 {
  const turned = 2 * Math.PI * (ROPE_DOWN - progress);
  return v(Math.sin(turned), -Math.cos(turned), 0);
}

/** The rabbit at a point in the rep: 0 = pushing off, 0.25 = top of the hop, 0.5 = landing, then the knees give and straighten. */
export function skippingRopePose(progress: number): Skeleton {
  const hop = hopAt(progress);
  const dip = progress > AIR ? DIP * Math.sin((Math.PI * (progress - AIR)) / (1 - AIR)) : 0;
  const ankleY = onToes(TIPPED.down) + hop;
  const body = bodyFrame(v(0, ankleY + LEG - dip, 0), Y, X);

  const ankle = (side: Side) => body.hipOf(side).setX(-ANKLE_BACK).setY(ankleY);
  const leg = (side: Side) => legTo(body.hipOf(side), ankle(side), X);
  const pitch = lerp(TIPPED.down, TIPPED.up, hop / HOP);
  const foot = (side: Side) => pitchedFoot(ankle(side), toesOut(X, side, 0), pitch);

  const circle = ropeDirection(progress).multiplyScalar(WRIST_CIRCLE);
  const outward = (side: Side) => body.right.clone().multiplyScalar(SIDE_SIGN[side]);
  // Elbows tucked in by the ribs, a little behind them.
  const arm = (side: Side) =>
    armTo(body.shoulderOf(side), body.at(SIDE_SIGN[side] * HANDS.out, HANDS.up, HANDS.forward).add(circle), v(-1, -0.6, 0));
  const arms = {left: arm('left'), right: arm('right')};
  // Palms up, the handles pointing out to the sides, square to the forearms.
  const paw = (side: Side) => {
    const {elbow, wrist} = arms[side];
    const along = wrist.clone().sub(elbow).normalize();
    const handle = outward(side).addScaledVector(along, -outward(side).dot(along));
    return grippingPaw(wrist, handle, Y.clone().negate(), along);
  };
  return skeleton(body, {
    head: levelHead(body),
    // The ears bounce a little higher than the head on the hop.
    earLift: hop * 0.15,
    arms,
    legs: {left: leg('left'), right: leg('right')},
    feet: {left: foot('left'), right: foot('right')},
    paws: {left: paw('left'), right: paw('right')},
  });
}

/** Each handle's ends: `inner` inside the fist, `outer` where the rope is tied on. */
export function handleOf(s: Skeleton, side: Side): {inner: THREE.Vector3; outer: THREE.Vector3} {
  const {at, grip} = s.paws[side];
  const out = grip!.axis.clone();
  if (out.dot(at.clone().sub(s.hip).setX(0).setY(0)) < 0) out.negate();
  return {
    inner: at.clone().addScaledVector(out, -HANDLE.inner),
    outer: at.clone().addScaledVector(out, HANDLE.outer),
  };
}

function lengthOf(points: THREE.Vector3[]): number {
  return points.slice(1).reduce((sum, point, i) => sum + point.distanceTo(points[i]), 0);
}

/** The rope from the left handle to the right: a smooth loop out along `ropeDirection`, always `ROPE_LENGTH` long. */
export function ropeAt(s: Skeleton, progress: number): THREE.Vector3[] {
  const [from, to] = SIDES.map((side) => handleOf(s, side).outer);
  const direction = ropeDirection(progress);
  const down = (from.y + to.y) / 2 - ROPE_OFF_FLOOR;
  // 1 straight down, 0 straight up.
  const reach = lerp(ROPE_UP, down, (1 - direction.y) / 2);
  const across = to.clone().sub(from).normalize();
  const loop = (bow: number) => {
    // The middle of a cubic curve reaches three quarters of the way to its control points.
    const out = direction.clone().multiplyScalar(reach / 0.75);
    const curve = new THREE.CubicBezierCurve3(
      from,
      from.clone().add(out).addScaledVector(across, -bow),
      to.clone().add(out).addScaledVector(across, bow),
      to,
    );
    return curve.getPoints(ROPE_POINTS - 1);
  };
  // A wider bow makes a longer loop, so close in on the one that uses up the rope.
  let narrow = 0;
  let wide = 4;
  for (let i = 0; i < 24; i++) {
    const bow = (narrow + wide) / 2;
    if (lengthOf(loop(bow)) < ROPE_LENGTH) narrow = bow;
    else wide = bow;
  }
  return loop((narrow + wide) / 2);
}

/** The point in the rep at a frame. The rope never pauses, so it runs on at an even pace rather than easing at each phase. */
export function paceAt({phase, phaseT}: AnimationFrame): number {
  return lerp(phase.from, phase.to, phaseT);
}

export function pose(frame: AnimationFrame): Skeleton {
  return skippingRopePose(paceAt(frame));
}
