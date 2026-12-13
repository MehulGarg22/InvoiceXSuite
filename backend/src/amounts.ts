import { asScaled, type LineItem } from './contracts';

const round = (amount: bigint, divisor: bigint) => (amount + divisor / 2n) / divisor;
export const decimalAmount = (cents: bigint) => (cents / 100n).toString() + '.' + (cents % 100n).toString().padStart(2, '0');

export function lineAmount(item: LineItem) {
  const explicit = item.amount === null ? null : asScaled(item.amount, 2);
  const units = item.quantity === null ? null : asScaled(item.quantity, 4);
  const price = item.unitPrice === null ? null : asScaled(item.unitPrice, 2);
  const base = explicit ?? (units === null || price === null ? null : round(units * price, 10_000n));
  if (base === null) return null;
  const discount = asScaled(item.discount ?? '0', 2) ?? 0n;
  const rate = asScaled(item.taxRate ?? '0', 4) ?? 0n;
  const net = discount <= base ? base - discount : 0n;
  const tax = round(net * rate, 1_000_000n);
  return { base, discount: base - net, net, tax, total: net + tax };
}

export function totals(items: LineItem[]) {
  const result = { subtotal: 0n, discount: 0n, tax: 0n, total: 0n, missing: 0 };
  for (const item of items) {
    const line = lineAmount(item);
    if (!line) { result.missing++; continue; }
    result.subtotal += line.base;
    result.discount += line.discount;
    result.tax += line.tax;
    result.total += line.total;
  }
  return result;
}

const small = [
  'Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];
const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const scales = {
  indian: [[10_000_000n, 'Crore'], [100_000n, 'Lakh'], [1000n, 'Thousand']],
  international: [[1_000_000_000_000n, 'Trillion'], [1_000_000_000n, 'Billion'], [1_000_000n, 'Million'], [1000n, 'Thousand']],
} as const;
export function numberToWords(value: bigint, system: keyof typeof scales = 'indian'): string {
  if (value < 0n) return 'Minus ' + numberToWords(-value, system);
  for (const [divisor, unit] of scales[system]) {
    if (value >= divisor) {
      const tail = value % divisor;
      return numberToWords(value / divisor, system) + ' ' + unit + (tail ? ' ' + numberToWords(tail, system) : '');
    }
  }
  const n = Number(value);
  if (n >= 100) return small[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + numberToWords(BigInt(n % 100), system) : '');
  if (n >= 20) return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + small[n % 10] : '');
  return small[n];
}

export function amountToWords(cents: bigint, system: keyof typeof scales, currency: string) {
  const whole = numberToWords(cents / 100n, system);
  const minor = cents % 100n;
  if (!minor) return whole + ' Only';
  const units: Record<string, string> = { INR: 'Paise', USD: 'Cents', EUR: 'Cents', GBP: 'Pence' };
  return whole + ' and ' + numberToWords(minor, system) + ' ' + (units[currency] ?? 'Minor Units') + ' Only';
}
