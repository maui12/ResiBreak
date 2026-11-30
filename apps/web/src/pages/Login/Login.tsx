import { useState, type SyntheticEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../utils/api';
import { rutaInicial } from '../../utils/roles';
import { cerrarSesion, guardarSesion } from '../../utils/sesion';
import { CampoClave, LoginMarco } from './LoginMarco';

interface RespuestaLogin {
  accessToken: string;
  rol: string;
  /** true => entró con una contraseña temporal: debe elegir una propia antes de seguir. */
  debeCambiarClave?: boolean;
}

/** Inicio de sesión con el mismo diseño de la app móvil (app/login.tsx). */
function Login() {
  const navigate = useNavigate();

  const [usuario, setUsuario] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  async function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cargando) return;
    if (!usuario.trim() || !contrasena) {
      setError('Ingresa tu RUT y contraseña.');
      return;
    }
    setError('');
    setCargando(true);

    try {
      // El backend espera { rut, password } y normaliza el RUT: acepta "12.345.678-5" o "12345678-5".
      const { accessToken, rol, debeCambiarClave } = await api<RespuestaLogin>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ rut: usuario.trim(), password: contrasena }),
      });

      const destino = rutaInicial(rol);
      if (!destino) {
        cerrarSesion();
        setError('Tu usuario no tiene una vista habilitada.');
        return;
      }

      guardarSesion(accessToken, rol);
      setContrasena('');
      navigate(debeCambiarClave ? '/cambiar-clave' : destino, { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error inesperado');
    } finally {
      setCargando(false);
    }
  }

  return (
    <LoginMarco titulo="Iniciar sesión" subtitulo="Ingresa con tu RUT y contraseña.">
      <form className="login-form" onSubmit={handleSubmit} noValidate>
        <div className="login-field">
          <label htmlFor="usuario">RUT</label>
          <input
            id="usuario"
            name="usuario"
            type="text"
            placeholder="Ej: 12.345.678-5"
            autoComplete="username"
            value={usuario}
            onChange={(event) => setUsuario(event.target.value)}
          />
        </div>

        <CampoClave
          id="contrasena"
          etiqueta="Contraseña"
          placeholder="Ingresa tu contraseña"
          autoComplete="current-password"
          valor={contrasena}
          onCambio={setContrasena}
        />

        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}

        <button className="login-submit" type="submit" disabled={cargando} aria-busy={cargando}>
          {cargando ? 'Ingresando…' : 'Entrar'}
        </button>

        <Link className="login-enlace" to="/recuperar-clave" state={{ rut: usuario.trim() }}>
          ¿Olvidaste tu contraseña?
        </Link>
      </form>
    </LoginMarco>
  );
}

export default Login;
