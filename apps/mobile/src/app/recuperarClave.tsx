import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';

import { ApiError, mensajeDeError } from '../api';
import { Ayuda, BotonEnlace, BotonPrincipal, CampoTexto, MarcoLogin, MensajeError, MensajeExito } from '../components/login/MarcoLogin';
import { solicitarClaveTemporal } from '../services/auth.service';

/**
 * "¿Olvidaste tu contraseña?": pide el RUT y el backend envía una contraseña temporal al correo de
 * la cuenta. La respuesta es siempre la misma, exista o no el RUT.
 */
export default function RecuperarClave() {
  const params = useLocalSearchParams<{ rut?: string }>();
  const [rut, setRut] = useState(typeof params.rut === 'string' ? params.rut : '');
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar() {
    if (enviando) return;
    if (!rut.trim()) {
      setError('Ingresa tu RUT.');
      return;
    }
    setError('');
    setEnviando(true);
    try {
      setMensaje(await solicitarClaveTemporal(rut));
    } catch (e) {
      setError(e instanceof ApiError && e.status === 400 ? 'Revisa el RUT: no es válido.' : mensajeDeError(e));
    } finally {
      setEnviando(false);
    }
  }

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/login'));

  return (
    <MarcoLogin
      titulo="Recuperar contraseña"
      subtitulo="Te enviaremos una contraseña temporal al correo registrado en tu cuenta."
    >
      {mensaje ? (
        <>
          <MensajeExito texto={mensaje} />
          <Ayuda texto="Ingresa con tu RUT y la contraseña temporal del correo. Vence en 1 hora y luego tendrás que elegir una contraseña nueva." />
          <BotonPrincipal texto="Volver a iniciar sesión" onPress={volver} />
        </>
      ) : (
        <>
          <CampoTexto
            etiqueta="RUT"
            placeholder="Ej: 12.345.678-5"
            value={rut}
            onChangeText={setRut}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="username"
            textContentType="username"
            returnKeyType="send"
            onSubmitEditing={() => void enviar()}
          />
          <MensajeError texto={error} />
          <BotonPrincipal texto="Enviar contraseña temporal" onPress={() => void enviar()} cargando={enviando} />
          <BotonEnlace texto="Volver a iniciar sesión" onPress={volver} />
        </>
      )}
    </MarcoLogin>
  );
}
