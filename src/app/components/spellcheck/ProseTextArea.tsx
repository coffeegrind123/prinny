import { ComponentProps, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { TextArea } from 'folds';
import { alignMirror, createTextAreaAdapter } from '../../spellcheck/textAreaAdapter';
import { useSpellcheckField } from '../../spellcheck/useSpellcheckField';
import { SpellcheckMenu } from './SpellcheckMenu';
import * as css from './ProseTextArea.css';

/** A `TextArea` for things people write, as opposed to code, with spellchecking. */
export function ProseTextArea({ ref, ...props }: ComponentProps<typeof TextArea>) {
  const { value, readOnly, disabled } = props;
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => textAreaRef.current!, []);

  const editable = !readOnly && !disabled;
  const getTarget = useCallback(() => {
    const textArea = textAreaRef.current;
    const mirror = mirrorRef.current;
    if (!editable || !textArea || !mirror) return undefined;
    return { element: textArea, adapter: createTextAreaAdapter(textArea, mirror) };
  }, [editable]);
  const controls = useSpellcheckField(getTarget);
  const { refresh, spellCheck } = controls;

  useEffect(refresh, [refresh, value]);

  useEffect(() => {
    const textArea = textAreaRef.current;
    const mirror = mirrorRef.current;
    if (!textArea || !mirror) return undefined;
    const align = () => alignMirror(textArea, mirror);
    const observer = new ResizeObserver(align);
    observer.observe(textArea);
    textArea.addEventListener('scroll', align);
    textArea.addEventListener('input', refresh);
    const { form } = textArea;
    form?.addEventListener('reset', refresh);
    return () => {
      observer.disconnect();
      textArea.removeEventListener('scroll', align);
      textArea.removeEventListener('input', refresh);
      form?.removeEventListener('reset', refresh);
    };
  }, [refresh]);

  return (
    <div className={css.Container}>
      <TextArea spellCheck={spellCheck} {...props} ref={textAreaRef} />
      <div ref={mirrorRef} className={css.Mirror} aria-hidden />
      <SpellcheckMenu controls={controls} />
    </div>
  );
}
