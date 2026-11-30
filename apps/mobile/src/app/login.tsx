import { useState } from 'react';
import { router } from 'expo-router';

import { BotonEnlace, BotonPrincipal, CampoClave, CampoTexto, MarcoLogin, MensajeError } from '../components/login/MarcoLogin';
import { iniciarSesionConRut, mensajeDeLogin } from '../services/auth.service';

export default function Login() {
  const [usuario, setUsuario] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [error, setError] = useState('');
  const [entrando, setEntrando] = useState(false);

  async function handleSubmit() {
    if (entrando) return;

    if (!usuario.trim() || !contrasena) {
      setError('Ingresa tu RUT y contraseña.');
      return;
    }

    setError('');
    setEntrando(true);
    try {
      // Si entró con una contraseña temporal, la ruta es la pantalla de cambio de contraseña.
      const ruta = await iniciarSesionConRut(usuario, contrasena);
      setContrasena('');
      router.replace(ruta);
    } catch (e) {
      setError(mensajeDeLogin(e));
    } finally {
      setEntrando(false);
    }
  }

  return (
    <MarcoLogin titulo="Iniciar sesión" subtitulo="Ingresa con tu RUT y contraseña.">
      <CampoTexto
        etiqueta="RUT"
        placeholder="Ej: 12.345.678-5"
        value={usuario}
        onChangeText={setUsuario}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        returnKeyType="next"
      />

      <CampoClave
        etiqueta="Contraseña"
        placeholder="Ingresa tu contraseña"
        value={contrasena}
        onChangeText={setContrasena}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="done"
        onSubmitEditing={() => void handleSubmit()}
      />

      <MensajeError texto={error} />

      <BotonPrincipal texto="Entrar" onPress={() => void handleSubmit()} cargando={entrando} />

      <BotonEnlace
        texto="¿Olvidaste tu contraseña?"
        onPress={() => router.push({ pathname: '/recuperarClave', params: { rut: usuario.trim() } })}
      />
    </MarcoLogin>
  );
}
