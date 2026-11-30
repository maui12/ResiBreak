import { generarClaveTemporal, normalizarClaveTemporal } from './clave-temporal.js';

describe('contraseña temporal', () => {
  it('tiene 10 caracteres sin ambiguos, en dos grupos', () => {
    for (let i = 0; i < 200; i++) {
      const c = generarClaveTemporal();
      expect(c).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
    }
  });

  it('no se repite', () => {
    const claves = new Set(Array.from({ length: 500 }, generarClaveTemporal));
    expect(claves.size).toBe(500);
  });

  it('al ingresarla no importan mayúsculas, espacios ni guiones', () => {
    expect(normalizarClaveTemporal(' abcde-fgh23 ')).toBe('ABCDEFGH23');
    expect(normalizarClaveTemporal('ABCDE FGH23')).toBe('ABCDEFGH23');
  });
});
