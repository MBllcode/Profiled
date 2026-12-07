import { ControllerFamily, getControllerButtonDisplayName } from '../../../controllerDisplayMapper';
import { ControllerButtonGlyph } from '../../../shared/ui/ControllerButtonGlyph';
import { formatControllerShortcutButtons } from '../controllers';

export function ControllerKeycaps({ buttons, family, hasError = false }: { buttons: string[]; family: ControllerFamily; hasError?: boolean }) {
  if (buttons.length === 0) {
    return null;
  }

  return (
    <div className={`controller-keycaps ${hasError ? 'is-invalid' : ''}`} aria-label={`Kombinacja: ${formatControllerShortcutButtons(buttons, family)}`}>
      {buttons.map((button) => <span className="controller-keycap" key={button}>
        <ControllerButtonGlyph button={button} family={family} />
        <span>{getControllerButtonDisplayName(button, family)}</span>
      </span>)}
    </div>
  );
}
