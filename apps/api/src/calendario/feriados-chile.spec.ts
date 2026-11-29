import { domingoDePascua, feriadosLegalesChile } from './feriados-chile.js';

const fechas = (anio: number) => feriadosLegalesChile(anio).map((f) => f.fecha);

describe('feriadosLegalesChile', () => {
  it('calcula el Domingo de Pascua', () => {
    expect(domingoDePascua(2024)).toBe('2024-03-31');
    expect(domingoDePascua(2026)).toBe('2026-04-05');
    expect(domingoDePascua(2027)).toBe('2027-03-28');
  });

  it('coincide con el calendario oficial 2026 (16 feriados)', () => {
    expect(fechas(2026)).toEqual([
      '2026-01-01', '2026-04-03', '2026-04-04', '2026-05-01', '2026-05-21', '2026-06-21',
      '2026-06-29', '2026-07-16', '2026-08-15', '2026-09-18', '2026-09-19', '2026-10-12',
      '2026-10-31', '2026-11-01', '2026-12-08', '2026-12-25',
    ]);
  });

  it('coincide con el calendario oficial 2027 (17 feriados, con viernes 17 de septiembre)', () => {
    expect(fechas(2027)).toEqual([
      '2027-01-01', '2027-03-26', '2027-03-27', '2027-05-01', '2027-05-21', '2027-06-21',
      '2027-06-28', '2027-07-16', '2027-08-15', '2027-09-17', '2027-09-18', '2027-09-19',
      '2027-10-11', '2027-10-31', '2027-11-01', '2027-12-08', '2027-12-25',
    ]);
  });

  it('usa el solsticio en hora de Chile para el Día de los Pueblos Indígenas', () => {
    expect(fechas(2025)).toContain('2025-06-20'); // 21-jun 02:42 UTC = 20-jun en Chile
    expect(fechas(2026)).toContain('2026-06-21');
  });

  it('traslada San Pedro y San Pablo, Encuentro de Dos Mundos e Iglesias Evangélicas', () => {
    const f2023 = fechas(2023);
    expect(f2023).toContain('2023-06-26'); // 29-jun jueves → lunes 26
    expect(f2023).toContain('2023-10-09'); // 12-oct jueves → lunes 9
    expect(f2023).toContain('2023-10-27'); // 31-oct martes → viernes 27
    expect(fechas(2029)).toContain('2029-11-02'); // 31-oct miércoles → viernes 2-nov
    expect(fechas(2029)).toContain('2029-07-02'); // 29-jun viernes → lunes 2-jul
  });

  it('agrega los feriados condicionales de enero y septiembre', () => {
    expect(fechas(2023)).toContain('2023-01-02'); // 1-ene domingo
    expect(fechas(2024)).toContain('2024-09-20'); // 18-sep miércoles
    expect(fechas(2029)).toContain('2029-09-17'); // 18-sep martes
    expect(fechas(2026)).not.toContain('2026-09-17');
    expect(fechas(2026)).not.toContain('2026-01-02');
  });

  it('no repite fechas', () => {
    for (let anio = 2020; anio <= 2040; anio++) {
      expect(new Set(fechas(anio)).size).toBe(fechas(anio).length);
    }
  });
});
