import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';

import { mensajeDeError } from '@/api';
import { Boton, Campo, Tarjeta } from '@/components/admin/usuarios/Controles';
import { e } from '@/components/admin/usuarios/estilos';
import SelectorBuscable from '@/components/admin/usuarios/SelectorBuscable';
import EstadoCarga from '@/components/EstadoCarga';
import ScreenLayout from '@/components/ScreenLayout';
import { MENU_ADMIN } from '@/constants/menus';
import { Colors } from '@/constants/theme';
import {
  actualizarUsuario,
  eliminarUsuario,
  enviarBienvenida,
  esCorreoValido,
  esTipoUsuario,
  formatoRut,
  LARGO_MINIMO_CLAVE,
  listarEspecialidades,
  NOMBRE_ROL,
  normalizar,
  obtenerUsuario,
  TIPOS,
  type CambiosUsuario,
  type TipoUsuario,
  type VistaUsuario,
} from '@/services/usuarios.service';
import { idUsuarioSesion } from '@/sesion';
import { preguntar } from '@/utils/confirmar';

/** Editar un usuario: nombre, correo, especialidad (residentes), permisos (administradores), estado y contraseña. */
export default function EditarUsuarioScreen() {
  const { tipo, id } = useLocalSearchParams<{ tipo: string; id: string }>();
  if (!esTipoUsuario(tipo) || !Number(id)) return <Redirect href="/admin/usuarios" />;
  return <Editor key={id} tipo={tipo} id={Number(id)} />;
}

interface Formulario {
  nombre: string;
  email: string;
  especialidad: string;
  rol: 'admin' | 'consulta';
  activo: boolean;
  password: string;
}

const desdeUsuario = (u: VistaUsuario): Formulario => ({
  nombre: u.nombre ?? '',
  email: u.email ?? '',
  especialidad: u.especialidad ?? '',
  rol: u.rol === 'consulta' ? 'consulta' : 'admin',
  activo: u.activo,
  password: '',
});

function Editor({ tipo, id }: { tipo: TipoUsuario; id: number }) {
  const config = TIPOS[tipo];
  const esResidente = tipo === 'residentes';
  const [usuario, setUsuario] = useState<VistaUsuario | null>(null);
  const [form, setForm] = useState<Formulario | null>(null);
  const [especialidades, setEspecialidades] = useState<string[]>([]);
  const [errores, setErrores] = useState<Partial<Record<keyof Formulario, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [intento, setIntento] = useState(0);
  const [enviandoCorreo, setEnviandoCorreo] = useState(false);
  const [errorCorreo, setErrorCorreo] = useState<string | null>(null);
  const [exitoCorreo, setExitoCorreo] = useState<string | null>(null);
  const [eliminando, setEliminando] = useState(false);
  const [errorEliminar, setErrorEliminar] = useState<string | null>(null);

  useEffect(() => {
    let activo = true;
    obtenerUsuario(id)
      .then((u) => {
        if (!activo) return;
        setUsuario(u);
        setForm(desdeUsuario(u));
        setErrorCarga(null);
      })
      .catch((err: unknown) => activo && setErrorCarga(mensajeDeError(err)));
    if (esResidente) listarEspecialidades().then((l) => activo && setEspecialidades(l)).catch(() => undefined);
    return () => {
      activo = false;
    };
  }, [id, esResidente, intento]);

  const titulo = `Editar ${config.singular}`;
  if (!usuario || !form) {
    return (
      <ScreenLayout titulo={titulo} subtitulo="Administrar usuarios" menu={MENU_ADMIN}>
        <View style={e.contenido}>
          <EstadoCarga
            cargando={!errorCarga}
            error={errorCarga}
            onReintentar={() => {
              setErrorCarga(null);
              setIntento((n) => n + 1);
            }}
          >
            {null}
          </EstadoCarga>
        </View>
      </ScreenLayout>
    );
  }

  const original = desdeUsuario(usuario);
  const cambios: CambiosUsuario = {};
  if (form.nombre.trim() !== original.nombre) cambios.nombre = form.nombre.trim();
  if (form.email.trim().toLowerCase() !== original.email) cambios.email = form.email.trim().toLowerCase() || null;
  if (esResidente && normalizar(form.especialidad) !== normalizar(original.especialidad)) {
    cambios.especialidad = form.especialidad.trim();
  }
  if (tipo === 'administradores' && form.rol !== original.rol) cambios.rol = form.rol;
  if (form.activo !== original.activo) cambios.activo = form.activo;
  if (form.password) cambios.password = form.password;
  const hayCambios = Object.keys(cambios).length > 0;

  const cambiar = <K extends keyof Formulario>(campo: K, valor: Formulario[K]) => {
    setForm((f) => f && { ...f, [campo]: valor });
    setErrores((x) => ({ ...x, [campo]: undefined }));
    setExito(null);
  };

  async function guardar() {
    const x: typeof errores = {};
    if (!form!.nombre.trim()) x.nombre = 'El nombre no puede quedar vacío.';
    if (form!.email.trim() && !esCorreoValido(form!.email)) x.email = 'Escribe un correo válido (o déjalo vacío).';
    if (esResidente && !form!.especialidad.trim()) x.especialidad = 'Elige o crea una especialidad.';
    if (form!.password && form!.password.length < LARGO_MINIMO_CLAVE) {
      x.password = `Debe tener al menos ${LARGO_MINIMO_CLAVE} caracteres.`;
    }
    setErrores(x);
    if (Object.keys(x).length > 0 || !hayCambios) return;

    const nombre = usuario!.nombre ?? formatoRut(usuario!.rut);
    if (cambios.activo === false) {
      const ok = await preguntar('¿Desactivar la cuenta?', `${nombre} no podrá iniciar sesión hasta que se reactive.`, 'Desactivar', true);
      if (!ok) return;
    }

    setGuardando(true);
    setError(null);
    try {
      const actualizado = await actualizarUsuario(id, cambios);
      setUsuario(actualizado);
      setForm(desdeUsuario(actualizado));
      setExito('Cambios guardados.');
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  const nombreUsuario = usuario.nombre ?? formatoRut(usuario.rut);
  /** La propia cuenta no se puede eliminar (la API también lo impide). */
  const esYo = usuario.id === idUsuarioSesion();

  async function eliminar() {
    const ok = await preguntar(
      '¿Eliminar esta cuenta?',
      `Una vez eliminada, se borrarán los datos de la cuenta de ${nombreUsuario} (acceso, correo y contraseña) y no se puede deshacer. Sus pedidos y registros anteriores seguirán guardados a su nombre.\n\n¿Es esto lo que quieres en vez de desactivar la cuenta? Desactivarla también impide que entre, pero se puede revertir.`,
      'Sí, eliminar',
      true,
    );
    if (!ok) return;
    setEliminando(true);
    setErrorEliminar(null);
    try {
      await eliminarUsuario(id);
      router.replace(`/admin/usuarios/${tipo}`);
    } catch (err) {
      setErrorEliminar(mensajeDeError(err));
      setEliminando(false);
    }
  }

  async function reenviarBienvenida() {
    const ok = await preguntar(
      '¿Enviar el correo de bienvenida?',
      `Se enviará una contraseña temporal nueva a ${usuario!.email}. Si había una anterior, deja de funcionar. Si ya tiene contraseña propia, esa sigue funcionando.`,
      'Enviar',
    );
    if (!ok) return;
    setEnviandoCorreo(true);
    setErrorCorreo(null);
    setExitoCorreo(null);
    try {
      const r = await enviarBienvenida(id);
      setUsuario(r);
      setExitoCorreo(
        r.correoConfigurado
          ? `Correo enviado a ${r.email}.`
          : 'El envío de correos no está configurado en el servidor: el correo solo quedó registrado en el log.',
      );
    } catch (err) {
      setErrorCorreo(mensajeDeError(err));
    } finally {
      setEnviandoCorreo(false);
    }
  }

  return (
    <ScreenLayout titulo={titulo} subtitulo={usuario.nombre ?? formatoRut(usuario.rut)} menu={MENU_ADMIN}>
      <View style={e.contenido}>
        <Tarjeta>
          <Text style={e.filaDetalle}>
            RUT {formatoRut(usuario.rut)} · {NOMBRE_ROL[usuario.rol]}
          </Text>
          {usuario.sinClave && <Text style={[e.chip, e.chipAlerta]}>Sin contraseña</Text>}

          <Campo
            etiqueta="Nombre completo"
            value={form.nombre}
            onChangeText={(v) => cambiar('nombre', v)}
            maxLength={120}
            autoCapitalize="words"
            error={errores.nombre}
          />
          {esResidente && (
            <SelectorBuscable
              etiqueta="Especialidad"
              opciones={especialidades}
              valor={form.especialidad}
              onCambiar={(v) => cambiar('especialidad', v)}
              permitirCrear
              error={errores.especialidad}
            />
          )}
          {/* El rol "Solo consulta" ya no se ofrece: las cuentas antiguas con ese rol pueden pasar a acceso total. */}
          {tipo === 'administradores' && usuario.rol === 'consulta' && (
            <View style={{ gap: 8 }}>
              <Text style={e.alerta}>
                {form.rol === 'admin'
                  ? 'Al guardar, esta cuenta tendrá acceso total de administrador.'
                  : 'Esta cuenta es de «Solo consulta» (puede ver, pero no modificar).'}
              </Text>
              {form.rol !== 'admin' && <Boton texto="Dar acceso total" secundario onPress={() => cambiar('rol', 'admin')} />}
            </View>
          )}
          <Campo
            etiqueta="Correo electrónico"
            value={form.email}
            onChangeText={(v) => cambiar('email', v)}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={254}
            error={errores.email}
          />
          {!form.email.trim() && (
            <Text style={e.alerta}>⚠ Sin correo: no podrá recibir el mensaje de bienvenida ni recuperar su contraseña.</Text>
          )}

          <View style={styles.interruptor}>
            <View style={{ flex: 1 }}>
              <Text style={e.filaNombre}>Cuenta activa</Text>
              <Text style={e.nota}>Desactivada no puede iniciar sesión{esResidente ? ' ni agendar comidas' : ''}.</Text>
            </View>
            <Switch
              value={form.activo}
              onValueChange={(v) => cambiar('activo', v)}
              trackColor={{ true: Colors.ucnOrange, false: 'rgba(255,255,255,0.2)' }}
              accessibilityLabel="Cuenta activa"
            />
          </View>

          <Campo
            etiqueta={usuario.sinClave ? 'Asignar contraseña temporal (opcional)' : 'Nueva contraseña temporal (opcional)'}
            value={form.password}
            onChangeText={(v) => cambiar('password', v)}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={`Mínimo ${LARGO_MINIMO_CLAVE} caracteres`}
            error={errores.password}
          />
          {form.password ? (
            <Text style={e.nota}>Deberá cambiarla en su próximo ingreso. Comunícasela por un medio seguro.</Text>
          ) : null}

          {error && <Text style={e.error}>{error}</Text>}
          {exito && (
            <Text style={e.exito} accessibilityLiveRegion="polite">
              ✓ {exito}
            </Text>
          )}
          <View style={e.acciones}>
            <Boton texto={guardando ? 'Guardando…' : 'Guardar cambios'} onPress={() => void guardar()} disabled={!hayCambios || guardando} />
            <Boton texto="Descartar cambios" secundario onPress={() => setForm(original)} disabled={!hayCambios} />
            <Boton texto="Volver a la lista" secundario onPress={() => router.back()} />
          </View>
        </Tarjeta>

        <Tarjeta titulo="Correo de bienvenida">
          <Text style={e.nota}>
            {usuario.bienvenidaEnviadaEn
              ? `Último envío: ${new Date(usuario.bienvenidaEnviadaEn).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' })}.`
              : 'Todavía no se ha enviado.'}{' '}
            Envía una contraseña temporal nueva (vence en 7 días) para que pueda ingresar y elegir la suya.
          </Text>
          {!usuario.email ? (
            <Text style={e.alerta}>⚠ Primero registra un correo y guarda los cambios.</Text>
          ) : !usuario.activo ? (
            <Text style={e.alerta}>⚠ La cuenta está desactivada.</Text>
          ) : null}
          {errorCorreo && <Text style={e.error}>{errorCorreo}</Text>}
          {exitoCorreo && (
            <Text style={e.exito} accessibilityLiveRegion="polite">
              ✓ {exitoCorreo}
            </Text>
          )}
          <View style={e.acciones}>
            <Boton
              texto={
                enviandoCorreo
                  ? 'Enviando…'
                  : usuario.bienvenidaEnviadaEn
                    ? 'Reenviar correo de bienvenida'
                    : 'Enviar correo de bienvenida'
              }
              onPress={() => void reenviarBienvenida()}
              disabled={!usuario.email || !usuario.activo || enviandoCorreo}
            />
          </View>
        </Tarjeta>

        {/* Zona de peligro: al final y en rojo. */}
        <View style={styles.peligro}>
          <Text style={styles.peligroTitulo} accessibilityRole="header">
            Eliminar cuenta
          </Text>
          <Text style={styles.peligroTexto}>
            {esYo
              ? 'No puedes eliminar tu propia cuenta.'
              : `Borra definitivamente la cuenta de ${nombreUsuario}: ya no podrá iniciar sesión y se eliminan su acceso y su correo. Sus pedidos y registros anteriores se conservan a su nombre. Si solo quieres impedir que entre, mejor desactiva la cuenta (se puede reactivar).`}
          </Text>
          {errorEliminar && <Text style={e.error}>{errorEliminar}</Text>}
          <Pressable
            onPress={() => void eliminar()}
            disabled={esYo || eliminando}
            accessibilityRole="button"
            accessibilityState={{ disabled: esYo || eliminando }}
            style={({ pressed }) => [styles.botonPeligro, (esYo || eliminando) && e.deshabilitado, pressed && e.presionado]}
          >
            <Text style={styles.botonPeligroTexto}>{eliminando ? 'Eliminando…' : 'Eliminar cuenta'}</Text>
          </Pressable>
        </View>
      </View>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  peligro: {
    gap: 12,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.admin.rojo,
    backgroundColor: 'rgba(228, 29, 59, 0.1)',
  },
  peligroTitulo: {
    color: '#ff8a9a',
    fontSize: 17,
    fontWeight: '800',
  },
  peligroTexto: {
    color: Colors.admin.texto,
    fontSize: 13,
    lineHeight: 19,
  },
  botonPeligro: {
    alignItems: 'center',
    paddingVertical: 13,
    borderRadius: 10,
    backgroundColor: Colors.admin.rojo,
  },
  botonPeligroTexto: {
    color: Colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
  interruptor: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
});
