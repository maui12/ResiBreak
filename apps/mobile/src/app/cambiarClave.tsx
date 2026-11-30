import { useState } from 'react';
import { Redirect, router, type Href } from 'expo-router';

import { mensajeDeError } from '../api';
import { Ayuda, BotonEnlace, BotonPrincipal, CampoClave, MarcoLogin, MensajeError } from '../components/login/MarcoLogin';
import { reiniciarNotificaciones } from '../hooks/use-notificaciones';
import { cambiarClave, debeCambiarClave, LARGO_MINIMO_CLAVE } from '../services/auth.service';
import { cerrarSesion, obtenerSesion } from '../sesion';

/**
 * Cambio de contraseña. Dos casos:
 * - obligatorio: entró con una contraseña temporal (bienvenida o recuperación) o con la que le puso el
 *   admin. No puede usar la app hasta elegir una propia, y no se le pide la actual;
 * - voluntario: desde "Cambiar contraseña" del menú. Se pide la actual.
 */
export default function CambiarClave() {
  const [obligatorio] = useState(debeCambiarClave);
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [destino, setDestino] = useState<Href | null>(null);

  if (!obtenerSesion()) return <Redirect href="/login" />;

  async function guardar() {
    if (guardando) return;
    if (!obligatorio && !actual) return setError('Ingresa tu contraseña actual.');
    if (nueva.length < LARGO_MINIMO_CLAVE) {
      return setError(`La contraseña nueva debe tener al menos ${LARGO_MINIMO_CLAVE} caracteres.`);
    }
    if (nueva !== confirmacion) return setError('Las contraseñas no coinciden.');
    if (!obligatorio && nueva === actual) return setError('La contraseña nueva debe ser distinta de la actual.');

    setError('');
    setGuardando(true);
    try {
      setDestino(await cambiarClave(nueva, obligatorio ? undefined : actual));
      setActual('');
      setNueva('');
      setConfirmacion('');
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  }

  function salir() {
    reiniciarNotificaciones();
    cerrarSesion();
    router.replace('/login');
  }

  if (destino) {
    return (
      <MarcoLogin titulo="Contraseña actualizada" subtitulo="Desde ahora ingresa con tu RUT y tu contraseña nueva.">
        <BotonPrincipal texto="Continuar" onPress={() => router.replace(destino)} />
      </MarcoLogin>
    );
  }

  return (
    <MarcoLogin
      titulo={obligatorio ? 'Elige tu contraseña' : 'Cambiar contraseña'}
      subtitulo={
        obligatorio
          ? 'Ingresaste con una contraseña temporal. Para continuar, elige una contraseña propia.'
          : 'Ingresa tu contraseña actual y la nueva.'
      }
    >
      {!obligatorio && (
        <CampoClave
          etiqueta="Contraseña actual"
          value={actual}
          onChangeText={setActual}
          autoComplete="current-password"
          textContentType="password"
        />
      )}
      <CampoClave
        etiqueta="Contraseña nueva"
        placeholder={`Al menos ${LARGO_MINIMO_CLAVE} caracteres`}
        value={nueva}
        onChangeText={setNueva}
        autoComplete="new-password"
        textContentType="newPassword"
      />
      <CampoClave
        etiqueta="Repite la contraseña nueva"
        value={confirmacion}
        onChangeText={setConfirmacion}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
        onSubmitEditing={() => void guardar()}
      />
      <Ayuda
        texto={`Usa al menos ${LARGO_MINIMO_CLAVE} caracteres. Una frase fácil de recordar sirve (por ejemplo, tres o cuatro palabras).`}
      />

      <MensajeError texto={error} />

      <BotonPrincipal texto="Guardar contraseña" onPress={() => void guardar()} cargando={guardando} />

      {obligatorio ? (
        <BotonEnlace texto="Cerrar sesión" onPress={salir} />
      ) : (
        <BotonEnlace texto="Volver" onPress={() => (router.canGoBack() ? router.back() : router.replace('/login'))} />
      )}
    </MarcoLogin>
  );
}
