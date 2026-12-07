import { ControllerFamily } from '../../controllerDisplayMapper';

type FaceButton = 'South' | 'East' | 'West' | 'North';
const facePositions: Record<FaceButton, [number, number]> = {
  North: [8, 3.2],
  East: [12.8, 8],
  South: [8, 12.8],
  West: [3.2, 8]
};
const dpadButtons: Record<string, 'up' | 'down' | 'left' | 'right'> = {
  DpadUp: 'up', DpadDown: 'down', DpadLeft: 'left', DpadRight: 'right'
};
const xboxLetters: Record<FaceButton, string> = { South: 'A', East: 'B', West: 'X', North: 'Y' };
const nintendoLetters: Record<FaceButton, string> = { South: 'B', East: 'A', West: 'Y', North: 'X' };

function isFaceButton(button: string): button is FaceButton {
  return button in facePositions;
}

/** A small symbol for a controller button, drawn in the style of the controller family. Returns null when the button has no symbol. */
export function ControllerButtonGlyph({ button, family, size = 16 }: { button: string; family: ControllerFamily; size?: number }) {
  const direction = dpadButtons[button];
  if (direction) return <svg className="controller-glyph" width={size} height={size} viewBox="0 0 16 16" aria-hidden><DpadGlyph direction={direction} /></svg>;
  if (!isFaceButton(button)) return null;
  return <svg className={`controller-glyph is-${family.toLowerCase()} is-${button.toLowerCase()}`} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
    {family === ControllerFamily.PlayStation ? <PlayStationGlyph button={button} />
      : family === ControllerFamily.Xbox ? <LetterGlyph letter={xboxLetters[button]} filled />
      : family === ControllerFamily.Nintendo ? <LetterGlyph letter={nintendoLetters[button]} />
      : <DiamondGlyph button={button} />}
  </svg>;
}

function PlayStationGlyph({ button }: { button: FaceButton }) {
  const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  if (button === 'South') return <path d="M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5" {...stroke} />;
  if (button === 'East') return <circle cx="8" cy="8" r="5" {...stroke} />;
  if (button === 'West') return <rect x="3.3" y="3.3" width="9.4" height="9.4" {...stroke} />;
  return <path d="M8 2.6 13.4 12.4H2.6Z" {...stroke} />;
}

function LetterGlyph({ letter, filled = false }: { letter: string; filled?: boolean }) {
  return <>
    <circle cx="8" cy="8" r="7" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={filled ? 0 : 1.4} />
    <text x="8" y="8.4" textAnchor="middle" dominantBaseline="middle" fontSize="9" fontWeight="700" fontFamily="var(--gs-font)" fill={filled ? 'var(--gs-glyph-ink, #0b1620)' : 'currentColor'}>{letter}</text>
  </>;
}

function DiamondGlyph({ button }: { button: FaceButton }) {
  return <>{(Object.keys(facePositions) as FaceButton[]).map((position) => {
    const [cx, cy] = facePositions[position];
    return <circle key={position} cx={cx} cy={cy} r="2.6" fill={position === button ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.1" opacity={position === button ? 1 : 0.55} />;
  })}</>;
}

function DpadGlyph({ direction }: { direction: 'up' | 'down' | 'left' | 'right' }) {
  const arms = { up: 'M6 1.5h4v4.5H6Z', down: 'M6 10h4v4.5H6Z', left: 'M1.5 6H6v4H1.5Z', right: 'M10 6h4.5v4H10Z' };
  return <>
    <path d="M6 1.5h4V6h4.5v4H10v4.5H6V10H1.5V6H6Z" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" opacity="0.55" />
    <path d={arms[direction]} fill="currentColor" />
  </>;
}
