import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import EstadoCarga from '../../components/EstadoCarga/EstadoCarga';
import { mensajeDeError } from '../../services/admin.service';
import { NOMBRE_ROL, actualizarCorreo, formatoRut, obtenerMiCuenta } from '../../services/cuenta.service';
import { useCarga } from '../../utils/useCarga';
import './MiCuenta.css';

const esCorreoValido = (valor: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim());

/**
 * "Mi cuenta" (todos los roles): datos de la cuenta, cambiar el correo y acceso a cambiar la
 * contraseña. El correo es el que recibe la recuperación de contraseña.
 */
function MiCuenta() {
  const { datos, error, cargando, recargar, actualizar } = useCarga('mi-cuenta', obtenerMiCuenta);
  const [editando, setEditando] = useState(false);
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [errorCorreo, setErrorCorreo] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);

  function empezar() {
    setCorreo(datos?.email ?? '');
    setClave('');
    setErrorCorreo(null);
    setExito(null);
    setEditando(true);
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (guardando || !datos) return;
    const nuevo = correo.trim().toLowerCase();
    if (!esCorreoValido(nuevo)) return setErrorCorreo('Escribe un correo válido.');
    if (nuevo === datos.email) return setErrorCorreo('Es el mismo correo que ya tienes.');
    if (!clave) return setErrorCorreo('Ingresa tu contraseña actual para confirmar el cambio.');

    setGuardando(true);
    setErrorCorreo(null);
    try {
      const actualizada = await actualizarCorreo(nuevo, clave);
      actualizar(() => actualizada);
      setEditando(false);
      setClave('');
      setExito(`Correo actualizado. Desde ahora los avisos y la recuperación de contraseña llegan a ${actualizada.email}.`);
    } catch (err) {
      setErrorCorreo(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="cuenta">
      <header>
        <h1 className="cuenta-titulo">Mi cuenta</h1>
        <p className="cuenta-subtitulo">Tus datos, tu correo y tu contraseña.</p>
      </header>

      <EstadoCarga cargando={cargando} error={error} onReintentar={recargar}>
        {datos && (
          <>
            <section className="cuenta-tarjeta" aria-labelledby="cuenta-datos">
              <h2 id="cuenta-datos">Datos de la cuenta</h2>
              <dl className="cuenta-datos">
                <dt>Nombre</dt>
                <dd>{datos.nombre ?? '—'}</dd>
                <dt>RUT</dt>
                <dd>{formatoRut(datos.rut)}</dd>
                <dt>Tipo de cuenta</dt>
                <dd>{NOMBRE_ROL[datos.rol]}</dd>
                {datos.especialidad && (
                  <>
                    <dt>Especialidad</dt>
                    <dd>{datos.especialidad}</dd>
                  </>
                )}
              </dl>
              <p className="cuenta-nota">
                {datos.rol === 'residente' ? 'El nombre, el RUT y la especialidad' : 'El nombre y el RUT'} los administra la
                institución. Si hay un error, avísale a administración.
              </p>
            </section>

            <section className="cuenta-tarjeta" aria-labelledby="cuenta-correo">
              <h2 id="cuenta-correo">Correo electrónico</h2>
              <p className="cuenta-nota">Aquí te llegan los avisos y la contraseña temporal si olvidas la tuya.</p>

              {!editando ? (
                <div className="cuenta-fila">
                  <strong className="cuenta-valor">{datos.email ?? 'Sin correo registrado'}</strong>
                  <button type="button" className="cuenta-boton" onClick={empezar}>
                    {datos.email ? 'Cambiar correo' : 'Agregar correo'}
                  </button>
                </div>
              ) : (
                <form className="cuenta-formulario" onSubmit={guardar} noValidate>
                  <label className="cuenta-campo">
                    <span>Correo nuevo</span>
                    <input
                      type="email"
                      value={correo}
                      maxLength={254}
                      autoComplete="email"
                      autoFocus
                      onChange={(e) => setCorreo(e.target.value)}
                    />
                  </label>
                  <label className="cuenta-campo">
                    <span>Tu contraseña actual</span>
                    <input
                      type="password"
                      value={clave}
                      maxLength={72}
                      autoComplete="current-password"
                      onChange={(e) => setClave(e.target.value)}
                    />
                    <small>Por seguridad, para cambiar el correo se pide tu contraseña.</small>
                  </label>
                  {errorCorreo && (
                    <p className="cuenta-error" role="alert">
                      {errorCorreo}
                    </p>
                  )}
                  <div className="cuenta-acciones">
                    <button type="submit" className="cuenta-boton cuenta-boton--principal" disabled={guardando}>
                      {guardando ? 'Guardando…' : 'Guardar correo'}
                    </button>
                    <button type="button" className="cuenta-boton" onClick={() => setEditando(false)} disabled={guardando}>
                      Cancelar
                    </button>
                  </div>
                </form>
              )}
              {exito && (
                <p className="aviso-ok" role="status">
                  {exito}
                </p>
              )}
            </section>

            <section className="cuenta-tarjeta" aria-labelledby="cuenta-clave">
              <h2 id="cuenta-clave">Contraseña</h2>
              <p className="cuenta-nota">Te pediremos tu contraseña actual y la nueva (al menos 12 caracteres).</p>
              <div className="cuenta-acciones">
                <Link to="/cambiar-clave" className="cuenta-boton cuenta-boton--principal">
                  Cambiar contraseña
                </Link>
              </div>
            </section>
          </>
        )}
      </EstadoCarga>
    </div>
  );
}

export default MiCuenta;
