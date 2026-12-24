import { CheckCircle2, CircleAlert } from 'lucide-react';
import { snapshotSchema, type Snapshot } from '../../models/invoice';
import { decimalAmount } from '../../models/amounts';
import { billTotal } from './documentLayout';

function luminance(color: string) {
  const values = color.slice(1).match(/.{2}/g)?.map(channel => parseInt(channel, 16) / 255) ?? [];
  const [r, g, b] = values.map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
}
export function Checks({ snapshot: s, blankPages }: { snapshot: Snapshot; blankPages: number[] }) {
  const warnings: string[] = [];
  const { issuer, recipient, metadata, lineItems, design } = s;
  if (!(issuer.businessName || issuer.name).trim()) warnings.push('Add the issuer name.');
  if (!(recipient.clientName || recipient.name || recipient.organization).trim()) warnings.push('Add the recipient name or organization.');
  if (metadata.issueDate && metadata.dueDate && metadata.dueDate < metadata.issueDate) warnings.push('Due date is before issue date.');
  if (!lineItems.length) warnings.push('Add at least one bill entry.');
  for (const [i, row] of lineItems.entries()) {
    if (!row.particular.trim() && !row.partyName.trim()) warnings.push('Item ' + (i + 1) + ' has no description or party.');
    if ([row.amount, row.unitPrice, row.discount, row.quantity, row.taxRate].some(value => value !== null && /^\s*-/.test(value))) {
      warnings.push('Item ' + (i + 1) + ' has a negative numeric value.');
    }
  }
  const {summary:sum,total} = billTotal(s);
  if (sum.missing) warnings.push(sum.missing + ' bill entries need a valid amount or both quantity and unit price.');
  const stated = s.total === null ? null : total;
  if (stated !== null && !sum.missing && stated !== sum.total) warnings.push('The total override differs from the calculated total.');
  if (s.fields.amountInWords && !(metadata.amountInWords || s.amountInWords) && (sum.missing || !lineItems.length) && stated === null) {
    warnings.push('Amount in words is visible. Add a valid total or enter the wording.');
  }
  for (const [label, color] of [['Text', design.ink], ['Accent', design.accent]]) {
    if (1.05 / (luminance(color) + .05) < 4.5) warnings.push(label + ' does not meet 4.5:1 contrast against white.');
  }
  if (blankPages.length) warnings.push('PDF blank pages: ' + blankPages.join(', ') + '.');
  const schema = snapshotSchema.safeParse(s);
  if (!schema.success) warnings.push(...schema.error.issues.map(issue => issue.path.join('.') + ': ' + issue.message));
  return <section className="stack">
    <dl className="checks-totals">
      <div><dt>Subtotal</dt><dd>{decimalAmount(sum.subtotal)}</dd></div>
      <div><dt>Discount</dt><dd>{decimalAmount(sum.discount)}</dd></div>
      <div><dt>Tax</dt><dd>{decimalAmount(sum.tax)}</dd></div>
      <div><dt>Calculated total</dt><dd>{decimalAmount(sum.total)}</dd></div>
      {stated !== null && snapshotSchema.in.shape.total.safeParse(s.total).success
        && <div><dt>Bill total</dt><dd>{decimalAmount(stated)}</dd></div>}
    </dl>
    {warnings.length ? <ul className="check-list">{[...new Set(warnings)].map(message =>
      <li key={message}><CircleAlert size={17} aria-hidden="true" />{message}</li>)}</ul>
      : <p className="notice"><CheckCircle2 size={17} />No document issues found.</p>}
  </section>;
}
