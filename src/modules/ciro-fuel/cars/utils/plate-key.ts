/**
 * Arabic plate letters and the Latin letters printed on the same plate (KSA).
 * Two spellings of one plate must map to one key (B-18).
 */
const ARABIC_TO_LATIN: Record<string, string> = {
  أ: 'A',
  ا: 'A',
  ب: 'B',
  ح: 'J',
  د: 'D',
  ر: 'R',
  س: 'S',
  ص: 'X',
  ط: 'T',
  ع: 'E',
  ق: 'G',
  ك: 'K',
  ل: 'L',
  م: 'Z',
  ن: 'N',
  ه: 'H',
  و: 'U',
  ى: 'V',
  ي: 'V',
};

const ARABIC_INDIC_ZERO = 0x0660;

/** Upper-case, no spaces, Latin letters, ASCII digits. */
export function toPlateKey(plate: string): string {
  let out = '';
  for (const ch of plate.replace(/\s+/g, '').toUpperCase()) {
    const code = ch.charCodeAt(0);
    if (code >= ARABIC_INDIC_ZERO && code <= ARABIC_INDIC_ZERO + 9) {
      out += String(code - ARABIC_INDIC_ZERO);
    } else {
      out += ARABIC_TO_LATIN[ch] ?? ch;
    }
  }
  return out;
}
