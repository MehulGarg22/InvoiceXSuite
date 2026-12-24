import type { Design } from '../models/invoice';

export const cloudFontsEnabled = process.env.REACT_APP_EXTENDED_FONTS_ENABLED === 'true';
type Font = Design['font'];
type Scope = 'invoice' | 'preset' | 'revision';

export function isExtendedFont(font: unknown): font is 'EB Garamond' | 'Libre Baskerville' {
  return font === 'EB Garamond' || font === 'Libre Baskerville';
}

const fallbackFont: Font = 'Noto Serif';
const key = (owner: string, scope: Scope, id: string) => 'invoice-ledger:font:' + JSON.stringify([owner,scope,id]);

export function wireFont(font: Font): Font {
  return !cloudFontsEnabled && isExtendedFont(font) ? fallbackFont : font;
}

export function withFont<T extends { design: Design }>(value: T, font: Font): T {
  return value.design.font === font ? value : {...value,design:{...value.design,font}};
}

export function fontOnDevice<T extends { design: Design }>(value: T, owner: string, scope: Scope, id: string): T {
  if (value.design.font !== fallbackFont) return value;
  try {
    const font = localStorage.getItem(key(owner,scope,id));
    return isExtendedFont(font) ? withFont(value,font) : value;
  } catch {
    return value;
  }
}

export function rememberFont(owner: string, scope: Scope, id: string, font?: Font) {
  const storageKey = key(owner,scope,id);
  try {
    if (!cloudFontsEnabled && isExtendedFont(font)) localStorage.setItem(storageKey,font);
    else if (localStorage.getItem(storageKey) !== null) localStorage.removeItem(storageKey);
    return true;
  } catch {
    return false;
  }
}
