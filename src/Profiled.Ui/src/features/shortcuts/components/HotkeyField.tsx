import { useEffect, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { sendBridgeCommand } from '../../../bridge/webViewBridge';
import { formatHotkey, isClearHotkeyEvent } from '../hotkeys';

export function HotkeyField({
  value,
  onChange,
  isListening,
  onListeningChange,
  disabled = false,
  error = null
}: {
  value: string;
  onChange: (value: string) => boolean;
  isListening: boolean;
  onListeningChange: (value: boolean) => void;
  disabled?: boolean;
  error?: string | null;
}) {
  const { t } = useTranslation();
  const errorId = useId();

  useEffect(() => {
    return () => {
      void sendBridgeCommand('setHotkeyCaptureActive', { active: false }).catch(() => {
        // Ignore bridge teardown errors.
      });
    };
  }, []);

  return (
    <div className={`hotkey-field ${isListening ? 'is-listening' : ''} ${disabled ? 'is-disabled' : ''}`}>
      <div className="hotkey-field-input-wrap">
        <input
          className="hotkey-input"
          value={isListening && !error ? '' : value}
          readOnly
          disabled={disabled}
          placeholder={t(isListening ? 'shortcut.keyboardWaiting' : 'shortcut.keyboardPlaceholder')}
          aria-label={t('shortcut.keyboardLabel')}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={error ? errorId : undefined}
          onMouseDown={() => {
            void sendBridgeCommand('setHotkeyCaptureActive', { active: true }).catch(() => {
              // Bridge may be unavailable (e.g. preview mode); ignore.
            });
          }}
          onFocus={(event) => {
            void sendBridgeCommand('setHotkeyCaptureActive', { active: true }).catch(() => {
              // Bridge may be unavailable (e.g. preview mode); ignore and keep local capture behavior.
            });
            onListeningChange(true);
            event.currentTarget.select();
          }}
          onBlur={() => {
            void sendBridgeCommand('setHotkeyCaptureActive', { active: false }).catch(() => {
              // Ignore bridge sync errors.
            });
            onListeningChange(false);
          }}
          onKeyDown={(event) => {
            if (disabled) {
              return;
            }

            event.preventDefault();
            event.stopPropagation();
            if (isClearHotkeyEvent(event)) {
              if (event.key === 'Escape' || onChange('')) event.currentTarget.blur();
              return;
            }

            const hotkey = formatHotkey(event);
            if (hotkey && onChange(hotkey)) event.currentTarget.blur();
          }}
          onPaste={(event) => event.preventDefault()}
          onDrop={(event) => event.preventDefault()}
        />
      </div>
      {error ? (
        <div id={errorId} className="field-validation-error" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  );
}
