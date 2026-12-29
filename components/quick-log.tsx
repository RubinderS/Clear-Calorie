'use client';

import {useState} from 'react';
import Link from 'next/link';
import {List, Plus, Scale, Utensils} from 'lucide-react';
import {Button, type ButtonProps} from '@/components/ui/button';
import {Dialog} from '@/components/ui/dialog';
import {FoodForm} from '@/components/food-form';
import {WeightForm} from '@/components/weight-form';
import type {TrackedMetric} from '@/lib/body-metrics';

type QuickLogProps = {
  aiEnabled?: boolean;
  /** Active body metrics, logged alongside weight. */
  bodyMetrics?: TrackedMetric[];
};

/** Logs food or the body in a dialog; exercise is logged on its own page. */
export function QuickLog({aiEnabled, bodyMetrics = []}: QuickLogProps) {
  return (
    <div className="grid grid-cols-2 gap-3 md:flex">
      <LogButton
        panel="food"
        className="h-11 px-2 md:px-5"
        aiEnabled={aiEnabled}
        showLogsLink
      >
        <Utensils />
        Log food
      </LogButton>
      <LogButton
        panel="body"
        variant="outline"
        className="h-11 px-2 md:px-5"
        bodyMetrics={bodyMetrics}
        showLogsLink
      >
        <Scale />
        {bodyMetrics.length > 0 ? 'Log measurements' : 'Log weight'}
      </LogButton>
    </div>
  );
}

export type LogPanel = 'food' | 'body';

type LogDialogProps = {
  /** The open panel, or null when closed. */
  panel: LogPanel | null;
  onClose: () => void;
  /** Called after anything is logged. */
  onLogged?: () => void;
  aiEnabled?: boolean;
  bodyMetrics?: TrackedMetric[];
  /** Limit the body panel to one field: 'weight' or a metric id. */
  bodyField?: string;
  /** Link each panel to its Logs tab. Off on the Logs page itself. */
  showLogsLink?: boolean;
};

/** The log dialogs opened from the Dashboard and the Logs page. */
export function LogDialog({
  panel,
  onClose,
  onLogged,
  aiEnabled,
  bodyMetrics,
  bodyField,
  showLogsLink,
}: LogDialogProps) {
  const logCreated = () => {
    onClose();
    onLogged?.();
  };
  const logsLink = (tab: LogPanel) =>
    showLogsLink ? <LogsLink tab={tab} onNavigate={onClose} /> : undefined;

  return (
    <>
      <Dialog open={panel === 'food'} onClose={onClose} label="Log food">
        <FoodForm
          onLogCreated={logCreated}
          aiEnabled={aiEnabled}
          headerAction={logsLink('food')}
        />
      </Dialog>
      <Dialog open={panel === 'body'} onClose={onClose} label="Log body">
        <WeightForm
          metrics={bodyMetrics}
          only={bodyField}
          onLogCreated={logCreated}
          headerAction={logsLink('body')}
        />
      </Dialog>
    </>
  );
}

type LogButtonProps = Omit<LogDialogProps, 'panel' | 'onClose'> &
  Pick<ButtonProps, 'variant' | 'size' | 'className' | 'children'> & {
    panel: LogPanel;
  };

/** Button that opens a log dialog. */
export function LogButton({
  panel,
  variant,
  size,
  className,
  children,
  ...dialogProps
}: LogButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        className={className}
        onClick={() => setOpen(true)}
      >
        {children}
      </Button>
      <LogDialog
        panel={open ? panel : null}
        onClose={() => setOpen(false)}
        {...dialogProps}
      />
    </>
  );
}

type AddLogButtonProps = Omit<LogDialogProps, 'panel' | 'onClose'> & {
  panel: LogPanel;
  /** Accessible name, e.g. "Add food". */
  label: string;
  disabled?: boolean;
};

/** Plus button for a log card that opens the matching log dialog. */
export function AddLogButton({
  panel,
  label,
  disabled,
  ...dialogProps
}: AddLogButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="h-9 w-9 shrink-0"
      >
        <Plus aria-hidden="true" />
      </Button>
      <LogDialog
        panel={open ? panel : null}
        onClose={() => setOpen(false)}
        {...dialogProps}
      />
    </>
  );
}

/** Link button to the matching tab of the Logs page, for past entries. */
function LogsLink({
  tab,
  onNavigate,
}: {
  tab: LogPanel;
  onNavigate: () => void;
}) {
  return (
    <Button
      asChild
      variant="link"
      size="sm"
      className="h-auto self-start px-0"
    >
      <Link href={`/logs?tab=${tab}`} onClick={onNavigate}>
        <List />
        View logs
      </Link>
    </Button>
  );
}
