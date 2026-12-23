import { useState, type ComponentProps } from 'react';

type InlineTextProps = Omit<ComponentProps<'textarea'>, 'onChange' | 'rows'> & {
  label: string;
  change: (value: string) => void;
  multiline?: boolean;
  displayValue?: string;
};

/** The mirror gives the native control room to wrap without hiding any part of its value. */
export function InlineText({ label, value, change, multiline, displayValue, onFocus, onBlur, placeholder = label, className = '', maxLength = 300, ...props }: InlineTextProps) {
  const [focused,setFocused] = useState(false);
  const shown = focused || displayValue === undefined ? value : displayValue;
  return <label className={'bill-inline-text ' + className}>
    <span aria-hidden="true" className="bill-text-mirror">{String(shown || placeholder)}{'\u200b'}</span>
    <textarea {...props} data-bill-inline="" aria-label={label} value={shown} placeholder={placeholder} rows={1} maxLength={maxLength}
      onFocus={event => { if (displayValue !== undefined) setFocused(true); onFocus?.(event); }}
      onBlur={event => { if (focused) setFocused(false); onBlur?.(event); }}
      onChange={event => change(multiline ? event.target.value : event.target.value.replace(/\r?\n/g, ' '))} />
  </label>;
}
