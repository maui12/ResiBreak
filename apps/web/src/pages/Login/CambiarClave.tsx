import { useState, type SyntheticEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../utils/api';
import { rutaInicial } from '../../utils/roles';
import { cerrarSesion, debeCambiarClave, guardarSesion, haySesion, obtenerRol } from '../../utils/sesion';
import { CampoClave, LoginMarco } from './LoginMarco';

/** Debe coincidir con LARGO_MINIMO_CLAVE de la API (apps/api/src/auth/dto/usuario.dto.ts). */
const LARGO_MINIMO = 12;

interface RespuestaCambio {
  accessToken: string;
  rol: string;
}

/**
 * Cambio de contraseña. Dos casos:
 * - obligatorio: entró con una contraseña temporal (bienvenida o recuperación) o con la que le puso el
 *   admin. No puede usar la app hasta elegir una propia, y no se le pide la actual;
 * - voluntario: desde "Cambiar contraseña" del menú. Se pide la actual.
 */
function CambiarClave() {
  const navigate = useNavigate();
  const [obligatorio] = useState(debeCambiarClave);
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [listo, setListo] = useState(false);

  if (!haySesion()) return <Navigate to="/login" replace />;
  const inicio = rutaInicial(obtenerRol()) ?? '/login';

  async function guardar(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cargando) return;
    if (!obligatorio && !actual) return setError('Ingresa tu contraseña actual.');
    if (nueva.length < LARGO_MINIMO) return setError(`La contraseña nueva debe tener al menos ${LARGO_MINIMO} caracteres.`);
    if (nueva !== confirmacion) return setError('Las contraseñas no coinciden.');
    if (!obligatorio && nueva === actual) return setError('La contraseña nueva debe ser distinta de la actual.');

    setError('');
    setCargando(true);
    try {
      const r = await api<RespuestaCambio>('/auth/cambiar-clave', {
        method: 'POST',
        body: JSON.stringify({ ...(obligatorio ? {} : { claveActual: actual }), claveNueva: nueva }),
      });
      guardarSesion(r.accessToken, r.rol); // sesión nueva, ya sin el cambio obligatorio
      setActual('');
      setNueva('');
      setConfirmacion('');
      setListo(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error inesperado');
    } finally {
      setCargando(false);
    }
  }

  function salir() {
    cerrarSesion();
    navigate('/login', { replace: true });
  }

  if (listo) {
    return (
      <LoginMarco titulo="Contraseña actualizada" subtitulo="Desde ahora ingresa con tu RUT y tu contraseña nueva.">
        <div className="login-form">
          <button className="login-submit" type="button" onClick={() => navigate(inicio, { replace: true })} autoFocus>
            Continuar
          </button>
        </div>
      </LoginMarco>
    );
  }

  return (
    <LoginMarco
      titulo={obligatorio ? 'Elige tu contraseña' : 'Cambiar contraseña'}
      subtitulo={
        obligatorio
          ? 'Ingresaste con una contraseña temporal. Para continuar, elige una contraseña propia.'
          : 'Ingresa tu contraseña actual y la nueva.'
      }
    >
      <form className="login-form" onSubmit={guardar} noValidate>
        {!obligatorio && (
          <CampoClave id="actual" etiqueta="Contraseña actual" autoComplete="current-password" valor={actual} onCambio={setActual} autoFocus />
        )}
        <CampoClave
          id="nueva"
          etiqueta="Contraseña nueva"
          placeholder={`Al menos ${LARGO_MINIMO} caracteres`}
          autoComplete="new-password"
          valor={nueva}
          onCambio={setNueva}
          autoFocus={obligatorio}
        />
        <CampoClave
          id="confirmacion"
          etiqueta="Repite la contraseña nueva"
          autoComplete="new-password"
          valor={confirmacion}
          onCambio={setConfirmacion}
        />
        <p className="login-ayuda">
          Usa al menos {LARGO_MINIMO} caracteres. Una frase fácil de recordar sirve (por ejemplo, tres o cuatro palabras).
        </p>

        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}

        <button className="login-submit" type="submit" disabled={cargando} aria-busy={cargando}>
          {cargando ? 'Guardando…' : 'Guardar contraseña'}
        </button>

        {obligatorio ? (
          <button className="login-enlace" type="button" onClick={salir}>
            Cerrar sesión
          </button>
        ) : (
          <button className="login-enlace" type="button" onClick={() => navigate(-1)}>
            Volver
          </button>
        )}
      </form>
    </LoginMarco>
  );
}

export default CambiarClave;
