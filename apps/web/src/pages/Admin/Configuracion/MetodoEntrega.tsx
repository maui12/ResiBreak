import { useState } from 'react';
import { actualizarConfiguracion, mensajeDeError, type Configuracion } from '../../../services/admin.service';

/** Las dos opciones del método de entrega (requiereConfirmacionResidente). */
const OPCIONES = [
  {
    valor: true,
    titulo: 'Proveedor y residente',
    detalle:
      'Una comida queda repartida cuando el proveedor la marca como entregada y el residente confirma en su cuenta que la recibió. Con una sola de las dos queda «parcialmente repartida».',
  },
  {
    valor: false,
    titulo: 'Solo proveedor',
    detalle:
      'Basta con que el proveedor marque la comida como entregada. Los residentes no ven la opción «Confirmar recepción».',
  },
] as const;

interface Props {
  configuracion: Configuracion;
  soloLectura: boolean;
  onGuardada: (nueva: Configuracion) => void;
}

/**
 * Método de entrega: si para que una comida quede "repartida" basta la marca del proveedor o también
 * se exige la confirmación del residente. Se guarda al elegir (con confirmación), aparte de los
 * campos numéricos.
 */
function MetodoEntrega({ configuracion, soloLectura, onGuardada }: Props) {
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const actual = configuracion.requiereConfirmacionResidente;

  async function elegir(valor: boolean) {
    if (soloLectura || guardando || valor === actual) return;
    const ok = window.confirm(
      valor
        ? '¿Exigir la confirmación del residente?\n\nLos residentes volverán a ver «Confirmar recepción», y las comidas que el proveedor entregó pero el residente no confirmó aparecerán como parcialmente repartidas.'
        : '¿Usar solo la confirmación del proveedor?\n\nLos residentes dejarán de ver «Confirmar recepción», y todas las comidas entregadas por el proveedor (también las de días anteriores) contarán como repartidas.',
    );
    if (!ok) return;
    setGuardando(true);
    setError(null);
    setGuardado(false);
    try {
      onGuardada(await actualizarConfiguracion({ requiereConfirmacionResidente: valor }));
      setGuardado(true);
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <fieldset className="config-tarjeta config-metodo" disabled={soloLectura || guardando}>
      <legend className="config-leyenda">Método de entrega</legend>
      <p className="config-descripcion">
        Define cuándo una comida se considera repartida en Pedidos, el Panel, los Informes y los totales del proveedor.
        Se aplica de inmediato, también a los días anteriores.
      </p>
      <div className="config-opciones" role="radiogroup" aria-label="Método de entrega">
        {OPCIONES.map((o) => (
          <label key={String(o.valor)} className={`config-opcion ${actual === o.valor ? 'config-opcion--activa' : ''}`}>
            <input
              type="radio"
              name="metodoEntrega"
              checked={actual === o.valor}
              onChange={() => void elegir(o.valor)}
            />
            <span>
              <strong>{o.titulo}</strong>
              <small>{o.detalle}</small>
            </span>
          </label>
        ))}
      </div>
      {guardando && <p className="config-mensaje">Guardando…</p>}
      {guardado && !guardando && (
        <p className="aviso-ok" role="status">
          Método de entrega actualizado. Ya rige para todo el sistema.
        </p>
      )}
      {error && (
        <p className="config-mensaje config-mensaje--error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export default MetodoEntrega;
