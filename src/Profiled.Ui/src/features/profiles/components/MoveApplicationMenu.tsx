import { useEffect, useId, useRef, useState, type DragEventHandler, type ReactNode } from 'react';

export function MoveApplicationMenu({ label, name, title, targets, disabled, onMove, onDragStart, onDragEnd, children }: {
  label: string;
  name: string;
  title: string;
  targets: { id: string; name: string }[];
  disabled: boolean;
  onMove: (id: string) => void;
  onDragStart: DragEventHandler<HTMLElement>;
  onDragEnd: DragEventHandler<HTMLElement>;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  if (!targets.length) {
    return <span className="setup-app-identity" title={title} draggable={!disabled} onDragStart={onDragStart} onDragEnd={onDragEnd}>{children}</span>;
  }

  return <div ref={root} className="app-move-menu" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }}>
    <button ref={trigger} className="setup-app-identity" type="button" title={title} disabled={disabled} draggable={!disabled}
      aria-label={`${name}, ${label}`} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
      onDragStart={event => { setOpen(false); onDragStart(event); }} onDragEnd={onDragEnd}
      onClick={() => setOpen(value => !value)} onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); } }}>{children}</button>
    {open ? <div ref={menu} id={id} role="menu" aria-label={label} className="app-move-options" onKeyDown={event => {
      const buttons = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
      else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next]?.focus();
      }
    }}>{targets.map(target => <button key={target.id} type="button" role="menuitem" onClick={() => { setOpen(false); trigger.current?.focus(); onMove(target.id); }}>{target.name}</button>)}</div> : null}
  </div>;
}
