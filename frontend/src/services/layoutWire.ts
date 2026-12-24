import { blockLayoutsSchema, type Design } from '../models/invoice';
import { wireFont } from './fontWire';

export const cloudLayoutEnabled = process.env.REACT_APP_LAYOUT_CONTROLS_ENABLED === 'true';

export function wireDesign<T extends { design: Design }>(record: T): T {
  const font = wireFont(record.design.font);
  const stripLayout = !cloudLayoutEnabled && !!record.design.blockLayouts;
  if (!stripLayout && font === record.design.font) return record;
  const design = {...record.design,font};
  if (stripLayout) delete design.blockLayouts;
  return {...record,design};
}

const layoutKey = (owner: string, invoice: string) => 'invoice-ledger:layout:' + JSON.stringify([owner,invoice]);
export type BlockLayouts = Design['blockLayouts'];

export function readLocalLayout(owner: string, invoice: string): BlockLayouts {
  try {
    const result = blockLayoutsSchema.safeParse(JSON.parse(localStorage.getItem(layoutKey(owner,invoice)) ?? 'null'));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

export function writeLocalLayout(owner: string, invoice: string, value: BlockLayouts) {
  const key = layoutKey(owner,invoice);
  if (value === undefined) localStorage.removeItem(key);
  else localStorage.setItem(key,JSON.stringify(value));
}

export function withLayout<T extends { design: Design }>(snapshot: T, value: BlockLayouts): T {
  return {...snapshot, design:{...snapshot.design,blockLayouts:value && Object.keys(value).length ? value : undefined}};
}
