import { toPlateKey } from './plate-key';

describe('toPlateKey (B-18)', () => {
  it('upper-cases and drops spaces', () => {
    expect(toPlateKey('abc 1234')).toBe('ABC1234');
  });

  it('maps the Arabic form of a plate to its Latin form', () => {
    // ا ب ح 1234 prints as A B J 1234
    expect(toPlateKey('ا ب ح ١٢٣٤')).toBe('ABJ1234');
    expect(toPlateKey('أ ب ح 1234')).toBe(toPlateKey('ABJ 1234'));
  });

  it('maps every KSA plate letter', () => {
    expect(toPlateKey('أبحدرسصطعقكلمنهوىي')).toBe('ABJDRSXTEGKLZNHUVV');
  });

  it('maps Arabic-Indic digits', () => {
    expect(toPlateKey('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
  });

  it('keeps Latin letters and ASCII digits', () => {
    expect(toPlateKey('XYZ9')).toBe('XYZ9');
  });
});
