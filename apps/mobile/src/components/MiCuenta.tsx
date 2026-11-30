import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { mensajeDeError } from '@/api';
import { Boton, Campo, Tarjeta } from '@/components/admin/usuarios/Controles';
import { e } from '@/components/admin/usuarios/estilos';
import EstadoCarga from '@/components/EstadoCarga';
import ScreenLayout from '@/components/ScreenLayout';
import type { MenuSidebar } from '@/constants/menus';
import { Colors } from '@/constants/theme';
import { NOMBRE_ROL, actualizarCorreo, obtenerMiCuenta, type MiCuenta as DatosCuenta } from '@/services/cuenta.service';
import { formatoRut } from '@/services/usuarios.service';

const esCorreoValido = (valor: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim());

/**
 * "Mi cuenta" (todos los roles): datos de la cuenta, cambiar el correo y acceso a cambiar la
 * contraseña. Cada sección (admin, becado, proveedor) la muestra con su propio menú.
 */
export default function MiCuenta({ menu }: { menu: MenuSidebar }) {
  const [datos, setDatos] = useState<DatosCuenta | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);

  const cargar = useCallback(() => {
    let activo = true;
    obtenerMiCuenta()
      .then((d) => {
        if (!activo) return;
        setDatos(d);
        setErrorCarga(null);
      })
      .catch((err: unknown) => activo && setErrorCarga(mensajeDeError(err)));
    return () => {
      activo = false;
    };
  }, []);
  useFocusEffect(cargar);

  function empezar() {
    setCorreo(datos?.email ?? '');
    setClave('');
    setError(null);
    setExito(null);
    setEditando(true);
  }

  async function guardar() {
    if (guardando || !datos) return;
    const nuevo = correo.trim().toLowerCase();
    if (!esCorreoValido(nuevo)) return setError('Escribe un correo válido.');
    if (nuevo === datos.email) return setError('Es el mismo correo que ya tienes.');
    if (!clave) return setError('Ingresa tu contraseña actual para confirmar el cambio.');

    setGuardando(true);
    setError(null);
    try {
      const actualizada = await actualizarCorreo(nuevo, clave);
      setDatos(actualizada);
      setEditando(false);
      setClave('');
      setExito(`Correo actualizado. Desde ahora los avisos y la recuperación de contraseña llegan a ${actualizada.email}.`);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <ScreenLayout titulo="Mi cuenta" subtitulo="Tus datos, tu correo y tu contraseña" menu={menu}>
      <View style={e.contenido}>
        <EstadoCarga cargando={!datos && !errorCarga} error={!datos ? errorCarga : null} onReintentar={cargar}>
          {datos && (
            <>
              <Tarjeta titulo="Datos de la cuenta">
                <Dato etiqueta="Nombre" valor={datos.nombre ?? '—'} />
                <Dato etiqueta="RUT" valor={formatoRut(datos.rut)} />
                <Dato etiqueta="Tipo de cuenta" valor={NOMBRE_ROL[datos.rol]} />
                {datos.especialidad ? <Dato etiqueta="Especialidad" valor={datos.especialidad} /> : null}
                <Text style={e.nota}>
                  {datos.rol === 'residente' ? 'El nombre, el RUT y la especialidad' : 'El nombre y el RUT'} los administra la
                  institución. Si hay un error, avísale a administración.
                </Text>
              </Tarjeta>

              <Tarjeta titulo="Correo electrónico">
                <Text style={e.nota}>Aquí te llegan los avisos y la contraseña temporal si olvidas la tuya.</Text>
                {!editando ? (
                  <>
                    <Text style={styles.valor}>{datos.email ?? 'Sin correo registrado'}</Text>
                    <Boton texto={datos.email ? 'Cambiar correo' : 'Agregar correo'} secundario onPress={empezar} />
                  </>
                ) : (
                  <>
                    <Campo
                      etiqueta="Correo nuevo"
                      value={correo}
                      onChangeText={setCorreo}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="email"
                      maxLength={254}
                    />
                    <Campo
                      etiqueta="Tu contraseña actual"
                      value={clave}
                      onChangeText={setClave}
                      secureTextEntry
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="current-password"
                      maxLength={72}
                    />
                    <Text style={e.nota}>Por seguridad, para cambiar el correo se pide tu contraseña.</Text>
                    {error && <Text style={e.error}>{error}</Text>}
                    <View style={e.acciones}>
                      <Boton texto={guardando ? 'Guardando…' : 'Guardar correo'} onPress={() => void guardar()} disabled={guardando} />
                      <Boton texto="Cancelar" secundario onPress={() => setEditando(false)} disabled={guardando} />
                    </View>
                  </>
                )}
                {exito && (
                  <Text style={e.exito} accessibilityLiveRegion="polite">
                    ✓ {exito}
                  </Text>
                )}
              </Tarjeta>

              <Tarjeta titulo="Contraseña">
                <Text style={e.nota}>Te pediremos tu contraseña actual y la nueva (al menos 12 caracteres).</Text>
                <Boton texto="Cambiar contraseña" onPress={() => router.push('/cambiarClave')} />
              </Tarjeta>
            </>
          )}
        </EstadoCarga>
      </View>
    </ScreenLayout>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <View style={styles.dato}>
      <Text style={styles.datoEtiqueta}>{etiqueta}</Text>
      <Text style={styles.datoValor}>{valor}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  dato: { gap: 2 },
  datoEtiqueta: { color: Colors.admin.textoSuave, fontSize: 12 },
  datoValor: { color: Colors.white, fontSize: 15, fontWeight: '600' },
  valor: { color: Colors.white, fontSize: 15, fontWeight: '700' },
});
