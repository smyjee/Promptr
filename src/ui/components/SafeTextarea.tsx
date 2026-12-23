/**
 * Every text field in the app goes through this component, so the privacy
 * attributes are never forgotten:
 *  - spellcheck off: some browsers' enhanced spellcheck sends text to a cloud service
 *  - autocomplete/autocorrect/autocapitalize off
 *  - opt-out hints for Grammarly / LanguageTool style extensions (advisory only:
 *    an installed extension can still read the page, see docs/THREAT_MODEL.md)
 */
import { forwardRef, type TextareaHTMLAttributes } from "react";

export const PRIVACY_ATTRS = {
  autoComplete: "off",
  autoCorrect: "off",
  autoCapitalize: "off",
  spellCheck: false,
  "data-gramm": "false",
  "data-gramm_editor": "false",
  "data-enable-grammarly": "false",
  "data-lt-active": "false",
} as const;

export const SafeTextarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function SafeTextarea(props, ref) {
    return <textarea ref={ref} {...props} {...PRIVACY_ATTRS} />;
  },
);
