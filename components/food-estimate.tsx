'use client';

import {useRef, useState} from 'react';
import {Loader2, Sparkles} from 'lucide-react';
import {Button} from '@/components/ui/button';
import type {Nutrition} from '@/lib/food-amount';

export type HealthAlert = {level: 'caution' | 'avoid'; message: string};

type AiEstimate = Nutrition & {
  name: string;
  assumptions: string;
  healthAlert?: HealthAlert;
};

/** Asks the AI for a food's nutrition, for a form to fill in. */
export function useFoodEstimate() {
  const [estimating, setEstimating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What the estimate assumed; null when the form isn't showing one.
  const [assumptions, setAssumptions] = useState<string | null>(null);
  // Bumped when the form moves on, so a late estimate can't overwrite it.
  const run = useRef(0);

  function reset() {
    run.current++;
    setError(null);
    setAssumptions(null);
  }

  /** The estimate, or null if it failed or the form has moved on since. */
  async function estimate(description: string): Promise<AiEstimate | null> {
    const current = ++run.current;
    setEstimating(true);
    setError(null);
    try {
      const response = await fetch('/api/food/estimate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({description}),
      });
      const payload = await response.json().catch(() => null);
      if (current !== run.current) return null;
      if (!response.ok || !payload) {
        setError(payload?.error ?? 'Could not estimate this food');
        return null;
      }
      setAssumptions(payload.assumptions || '');
      return payload;
    } catch {
      if (current === run.current) setError('Could not reach the AI service');
      return null;
    } finally {
      setEstimating(false);
    }
  }

  return {estimating, error, assumptions, estimate, reset};
}

type FoodEstimateState = ReturnType<typeof useFoodEstimate>;

export function EstimateButton({
  state,
  disabled,
  onClick,
}: {
  state: FoodEstimateState;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      disabled={state.estimating || disabled}
      aria-label="Estimate nutrition with AI"
      className="shrink-0 px-3"
    >
      {state.estimating ? <Loader2 className="animate-spin" /> : <Sparkles />}
      {state.estimating ? 'Estimating...' : 'Estimate'}
    </Button>
  );
}

/** The estimate's error, or a reminder to check it with what it assumed. */
export function EstimateNote({state: {error, assumptions}}: {state: FoodEstimateState}) {
  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-red-500">
          {error}
        </p>
      )}
      {assumptions !== null && (
        <p className="text-xs text-muted-foreground">
          <Sparkles className="mr-1 inline size-3" />
          AI estimate. Check the numbers.
          {assumptions && ` ${assumptions}`}
        </p>
      )}
    </>
  );
}
