import type { ReactNode } from 'react';

export function MotionDialog({ open, titleId, children }: { open: boolean; titleId: string; children: ReactNode }) {
  return <div className="dialog-backdrop" role="presentation" data-open={open} inert={!open}>
    <div className="dialog-panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>{children}</div>
  </div>;
}
