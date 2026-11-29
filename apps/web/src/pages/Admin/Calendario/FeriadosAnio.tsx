import { useState, type FormEvent } from 'react';
import {
  cargarFeriadosLegales,
  crearFeriado,
  eliminarFeriado,
  mensajeDeError,
  type Feriado,
} from '../../../services/admin.service';
import { fechaDesdeClave, formatoFechaLarga } from '../../../utils/fechas';

interface Props {
  anio: number;
  feriados: Feriado[];
  /** Solo el admin modifica; el rol consulta solo ve la lista. */
  puedeEditar: boolean;
  /** Mensaje del último cambio correcto (lo guarda Calendario porque al recargar este componente se desmonta). */
  avisoOk: string | null;
  /** Se llama después de cada cambio correcto para recargar el calendario. */
  onCambio: (mensaje: string) => void;
}

/**
 * Feriados del año. Los legales nacionales se cargan con un botón (la API también los carga sola
 * para el año actual y el siguiente); elecciones y feriados regionales se agregan a mano.
 */
function FeriadosAnio({ anio, feriados, puedeEditar, avisoOk, onCambio }: Props) {
  const [fecha, setFecha] = useState('');
  const [nombre, setNombre] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const aviso = error ? { tipo: 'error', texto: error } : avisoOk ? { tipo: 'ok', texto: avisoOk } : null;

  const ejecutar = async (accion: () => Promise<string>) => {
    setOcupado(true);
    setError(null);
    try {
      onCambio(await accion());
    } catch (e) {
      setError(mensajeDeError(e));
      setOcupado(false);
    }
  };

  const cargarLegales = () =>
    ejecutar(async () => {
      const r = await cargarFeriadosLegales(anio);
      return r.agregados === 0
        ? `Los feriados legales de ${anio} ya estaban cargados.`
        : `Se agregaron ${r.agregados} feriados legales de ${anio}.`;
    });

  const agregar = (e: FormEvent) => {
    e.preventDefault();
    if (!fecha || !nombre.trim()) return;
    void ejecutar(async () => {
      await crearFeriado({ fecha, nombre: nombre.trim() });
      return `Feriado agregado: ${nombre.trim()}.`;
    });
  };

  const quitar = (f: Feriado) => {
    const ok = window.confirm(
      `¿Quitar el feriado "${f.nombre}" (${formatoFechaLarga(fechaDesdeClave(f.fecha))})?\n\n` +
        'Ese día volverá a ser un día normal (salvo que sea sábado o domingo).',
    );
    if (!ok) return;
    void ejecutar(async () => {
      await eliminarFeriado(f.id);
      return `Feriado quitado: ${f.nombre}.`;
    });
  };

  return (
    <section className="cal-tarjeta cal-feriados" aria-label={`Feriados ${anio}`}>
      <div className="cal-feriados-encabezado">
        <div>
          <h2 className="cal-detalle-titulo">Feriados {anio}</h2>
          <p className="cal-detalle-vacio">
            Cada feriado es guardia de 24 h. Las elecciones y los feriados regionales se agregan a mano.
          </p>
        </div>
        {puedeEditar && (
          <button type="button" className="cal-boton cal-boton--texto" onClick={cargarLegales} disabled={ocupado}>
            Cargar feriados legales de {anio}
          </button>
        )}
      </div>

      {aviso && (
        <p className={`cal-aviso cal-aviso--${aviso.tipo}`} role={aviso.tipo === 'error' ? 'alert' : 'status'}>
          {aviso.texto}
        </p>
      )}

      {feriados.length === 0 ? (
        <p className="cal-detalle-vacio">No hay feriados cargados para {anio}.</p>
      ) : (
        <ul className="cal-feriados-lista">
          {feriados.map((f) => (
            <li key={f.id}>
              <span className="cal-feriados-fecha">{formatoFechaLarga(fechaDesdeClave(f.fecha))}</span>
              <span className="cal-feriados-nombre">{f.nombre}</span>
              {puedeEditar && (
                <button
                  type="button"
                  className="cal-boton cal-boton--texto"
                  onClick={() => quitar(f)}
                  disabled={ocupado}
                  aria-label={`Quitar feriado ${f.nombre}`}
                >
                  Quitar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {puedeEditar && (
        <form className="cal-feriados-form" onSubmit={agregar}>
          <input
            type="date"
            aria-label="Fecha del feriado"
            value={fecha}
            min={`${anio}-01-01`}
            max={`${anio}-12-31`}
            onChange={(e) => setFecha(e.target.value)}
            required
          />
          <input
            type="text"
            aria-label="Nombre del feriado"
            placeholder="Ej: Elecciones municipales"
            maxLength={100}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            required
          />
          <button type="submit" className="cal-boton cal-boton--texto" disabled={ocupado}>
            Agregar feriado
          </button>
        </form>
      )}
    </section>
  );
}

export default FeriadosAnio;
