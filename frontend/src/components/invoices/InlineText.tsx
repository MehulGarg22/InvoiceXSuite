import type { ComponentProps } from 'react';

type InlineTextProps = Omit<ComponentProps<'textarea'>, 'onChange' | 'rows'> & {
  label: string;
  change: (value: string) => void;
  multiline?: boolean;
};

/** The mirror gives the native control room to wrap without hiding any part of its value. */
export function InlineText({ label, value, change, multiline, placeholder = label, className = '', maxLength = 300, ...props }: InlineTextProps) {
  return <label className={'bill-inline-text ' + className}>
    <span aria-hidden="true" className="bill-text-mirror">{String(value || placeholder)}{'\u200b'}</span>
    <textarea {...props} data-bill-inline="" aria-label={label} value={value} placeholder={placeholder} rows={1} maxLength={maxLength}
      onChange={event => change(multiline ? event.target.value : event.target.value.replace(/\r?\n/g, ' '))} />
  </label>;
}
