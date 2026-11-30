import { useState, type SyntheticEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, ApiError } from '../../utils/api';
import { LoginMarco } from './LoginMarco';

/**
 * "¿Olvidaste tu contraseña?": pide el RUT y el backend envía una contraseña temporal al correo de
 * la cuenta. La respuesta es siempre la misma, exista o no el RUT.
 */
function RecuperarClave() {
  const { state } = useLocation() as { state: { rut?: string } | null };
  const [rut, setRut] = useState(state?.rut ?? '');
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  async function enviar(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cargando) return;
    if (!rut.trim()) {
      setError('Ingresa tu RUT.');
      return;
    }
    setError('');
    setCargando(true);
    try {
      const r = await api<{ mensaje: string }>('/auth/olvide-clave', {
        method: 'POST',
        body: JSON.stringify({ rut: rut.trim() }),
      });
      setMensaje(r.mensaje);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 400 ? 'Revisa el RUT: no es válido.' : e instanceof Error ? e.message : 'Error inesperado');
    } finally {
      setCargando(false);
    }
  }

  return (
    <LoginMarco
      titulo="Recuperar contraseña"
      subtitulo="Te enviaremos una contraseña temporal al correo registrado en tu cuenta."
    >
      {mensaje ? (
        <div className="login-form">
          <p className="login-exito" role="status">
            {mensaje}
          </p>
          <p className="login-ayuda">
            Ingresa con tu RUT y la contraseña temporal del correo. Vence en 1 hora y luego tendrás que
            elegir una contraseña nueva.
          </p>
          <Link className="login-submit login-submit--enlace" to="/login" replace>
            Volver a iniciar sesión
          </Link>
        </div>
      ) : (
        <form className="login-form" onSubmit={enviar} noValidate>
          <div className="login-field">
            <label htmlFor="rut">RUT</label>
            <input
              id="rut"
              name="rut"
              type="text"
              placeholder="Ej: 12.345.678-5"
              autoComplete="username"
              autoFocus
              value={rut}
              onChange={(e) => setRut(e.target.value)}
            />
          </div>

          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}

          <button className="login-submit" type="submit" disabled={cargando} aria-busy={cargando}>
            {cargando ? 'Enviando…' : 'Enviar contraseña temporal'}
          </button>

          <Link className="login-enlace" to="/login" replace>
            Volver a iniciar sesión
          </Link>
        </form>
      )}
    </LoginMarco>
  );
}

export default RecuperarClave;
