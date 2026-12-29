'use client';

import {useState} from 'react';
import Link from 'next/link';
import {List, PersonStanding, Plus, Utensils} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Dialog} from '@/components/ui/dialog';
import {FoodForm} from '@/components/food-form';
import {WeightForm} from '@/components/weight-form';
import type {TrackedMetric} from '@/lib/body-metrics';

type QuickLogProps = {
  aiEnabled?: boolean;
  /** Active body metrics, logged in the body panel. */
  bodyMetrics?: TrackedMetric[];
};

/** Logs food or the body in a dialog; exercise has its own page in the menu. */
export function QuickLog({aiEnabled, bodyMetrics}: QuickLogProps) {
  const [panel, setPanel] = useState<LogPanel | null>(null);

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Button
          className="h-11 px-2"
          aria-label="Log food"
          onClick={() => setPanel('food')}
        >
          <Utensils />
          Food
        </Button>
        <Button
          variant="outline"
          className="h-11 px-2"
          aria-label="Log body"
          onClick={() => setPanel('body')}
        >
          <PersonStanding />
          Body
        </Button>
      </div>

      <LogDialog
        panel={panel}
        onClose={() => setPanel(null)}
        aiEnabled={aiEnabled}
        bodyMetrics={bodyMetrics}
        showLogsLink
      />
    </>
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
