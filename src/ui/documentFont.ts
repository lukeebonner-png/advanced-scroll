/** Puts the open document's font on <html> while the reader is up; styles.css does the rest. */
import { useInsertionEffect } from 'react';
import { fontStack } from '../lib/fontNames';

export function useDocumentFont(fontFamily: unknown, retain: boolean, matchUi: boolean) {
  const stack = retain ? fontStack(fontFamily) : null;
  // before any layout effect, so the engine measures its labels in the font they will be painted in
  useInsertionEffect(() => {
    if (!stack) return;
    const root = document.documentElement;
    root.style.setProperty('--doc-font', stack);
    root.dataset.docFont = '';
    if (matchUi) root.dataset.uiFont = '';
    return () => {
      root.style.removeProperty('--doc-font');
      delete root.dataset.docFont;
      delete root.dataset.uiFont;
    };
  }, [stack, matchUi]);
}
