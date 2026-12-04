import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MotionDialog } from '../../shared/ui/MotionDialog';

export function EditProfileDialog({ open, name, onCancel, onSave }: {
  open: boolean;
  name: string;
  onCancel: () => void;
  onSave: (name: string) => Promise<string | null>;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const nameId = useId();
  const errorId = useId();
  const [draftName, setDraftName] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const panel = useDialogFocus(open, isSaving ? () => {} : onCancel);

  useEffect(() => {
    if (!open) return;
    setDraftName(name);
    setError(null);
  }, [open, name]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    const result = await onSave(draftName);
    setIsSaving(false);
    setError(result);
  }

  return <MotionDialog open={open} titleId={titleId}>
    <form ref={panel} className="pd-dialog" onSubmit={event => void submit(event)}>
      <h3 id={titleId}>{t('dashboard.editDialog.title')}</h3>
      <label className="pd-field-label" htmlFor={nameId}>{t('dashboard.editDialog.nameLabel')}</label>
      <input id={nameId} className="text-input pd-name-input" type="text" value={draftName} autoComplete="off" spellCheck={false}
        aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
        onChange={event => { setDraftName(event.target.value); setError(null); }} />
      {error ? <p id={errorId} className="field-validation-error" role="alert">{error}</p> : null}
      <div className="dialog-actions">
        <button className="secondary-button" type="button" disabled={isSaving} onClick={onCancel}>{t('dashboard.dialogCancel')}</button>
        <button className="primary-button" type="submit" disabled={isSaving || !draftName.trim()}>
          {isSaving ? t('dashboard.editDialog.saving') : t('dashboard.editDialog.save')}
        </button>
      </div>
    </form>
  </MotionDialog>;
}

// MotionDialog is a styled overlay, so it needs its own focus entry and Escape handling.
function useDialogFocus(open: boolean, onClose: () => void) {
  const panel = useRef<HTMLFormElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => {
      panel.current?.querySelector<HTMLElement>('input:checked, input[type="text"], button')?.focus();
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); close.current(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      previous?.focus();
    };
  }, [open]);

  return panel;
}
