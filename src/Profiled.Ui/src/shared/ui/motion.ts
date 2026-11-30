export const reducedMotionQuery = '(prefers-reduced-motion: reduce)';

export function motionTiming(
  style: CSSStyleDeclaration,
  duration: '--motion-fast' | '--motion-normal' | '--motion-navigation' | '--motion-preview',
  easing: '--ease-content' | '--ease-preview' = '--ease-content'
) {
  return {
    duration: Number.parseFloat(style.getPropertyValue(duration)),
    easing: style.getPropertyValue(easing).trim()
  };
}
