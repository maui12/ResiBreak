import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';

import { mensajeDeError } from '@/api';
import {
  crearResidente,
  crearUsuario,
  esCorreoValido,
  esRutValido,
  formatoRut,
  listarEspecialidades,
  normalizar,
  normalizarRut,
  TIPOS,
  type TipoUsuario,
  type UsuarioCreado,
} from '@/services/usuarios.service';
import { preguntar } from '@/utils/confirmar';

import { Boton, Campo, Tarjeta } from './Controles';
import { e } from './estilos';
import SelectorBuscable from './SelectorBuscable';

interface Datos {
  nombre: string;
  rut: string;
  especialidad: string;
  email: string;
}

const VACIO: Datos = { nombre: '', rut: '', especialidad: '', email: '' };

/** Resultado del correo de bienvenida después de crear la cuenta. */
function AvisoBienvenida({ creado }: { creado: UsuarioCreado }) {
  const b = creado.bienvenida;
  if (!b || b.estado === 'sin-correo') return null;
  if (!b.correoConfigurado) {
    return (
      <Text style={e.alerta}>
        ⚠ El envío de correos no está configurado en el servidor: el correo de bienvenida no salió. Configúralo y
        reenvíalo desde la ficha de la cuenta.
      </Text>
    );
  }
  if (b.estado === 'fallido') {
    return (
      <Text style={e.alerta}>
        ⚠ La cuenta se creó, pero no se pudo enviar el correo de bienvenida. Puedes reenviarlo desde la ficha de la cuenta.
      </Text>
    );
  }
  return <Text style={e.nota}>Se envió el correo de bienvenida con la contraseña temporal a {creado.email}.</Text>;
}

/** Alta manual de un residente, administrador o proveedor, con confirmación final. */
export default function FormularioAlta({ tipo }: { tipo: TipoUsuario }) {
  const config = TIPOS[tipo];
  const esResidente = tipo === 'residentes';
  const [datos, setDatos] = useState<Datos>(VACIO);
  const [errores, setErrores] = useState<Partial<Record<keyof Datos, string>>>({});
  const [especialidades, setEspecialidades] = useState<string[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creado, setCreado] = useState<UsuarioCreado | null>(null);

  useEffect(() => {
    if (!esResidente) return;
    listarEspecialidades()
      .then(setEspecialidades)
      .catch(() => setError('No se pudieron cargar las especialidades. Igual puedes escribir una nueva.'));
  }, [esResidente]);

  const cambiar = <K extends keyof Datos>(campo: K, valor: Datos[K]) => {
    setDatos((d) => ({ ...d, [campo]: valor }));
    setErrores((x) => ({ ...x, [campo]: undefined }));
  };

  function validar(): boolean {
    const x: typeof errores = {};
    if (!datos.nombre.trim()) x.nombre = 'Escribe el nombre completo.';
    if (!esRutValido(datos.rut)) x.rut = 'RUT inválido (ej: 12.345.678-5).';
    if (esResidente && !datos.especialidad.trim()) x.especialidad = 'Elige o crea una especialidad.';
    if (!esCorreoValido(datos.email)) x.email = 'Escribe un correo válido.';
    setErrores(x);
    return Object.keys(x).length === 0;
  }

  async function enviar() {
    setError(null);
    if (!validar()) return;
    const rut = normalizarRut(datos.rut);
    const email = datos.email.trim().toLowerCase();
    const nueva = esResidente && !especialidades.some((x) => normalizar(x) === normalizar(datos.especialidad));
    const lineas = [
      `Nombre: ${datos.nombre.trim()}`,
      `RUT: ${formatoRut(rut)}`,
      ...(esResidente ? [`Especialidad: ${datos.especialidad.trim()}${nueva ? ' (nueva)' : ''}`] : []),
      `Correo: ${email}`,
    ];
    const ok = await preguntar(
      `¿Agregar este ${config.singular}?`,
      `${lineas.join('\n')}\n\nSe enviará un correo de bienvenida con una contraseña temporal (vence en 7 días) a ${email}. ` +
        'En su primer ingreso tendrá que elegir una propia.',
    );
    if (!ok) return;

    setGuardando(true);
    try {
      const base = { nombre: datos.nombre.trim(), rut, email };
      setCreado(
        esResidente
          ? await crearResidente({ ...base, especialidad: datos.especialidad.trim() })
          : // Los administradores nuevos tienen acceso total (el rol "consulta" ya no se ofrece).
            await crearUsuario({ ...base, rol: tipo === 'proveedores' ? 'proveedor' : 'admin' }),
      );
      setDatos(VACIO);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  if (creado) {
    return (
      <Tarjeta titulo={`${config.singular[0].toUpperCase()}${config.singular.slice(1)} creado`}>
        <Text style={e.exito} accessibilityLiveRegion="polite">
          Se creó la cuenta de {creado.nombre} ({formatoRut(creado.rut)}).
        </Text>
        <AvisoBienvenida creado={creado} />
        <View style={e.acciones}>
          <Boton
            texto={`Ver ${config.titulo.toLowerCase()}`}
            secundario
            onPress={() => router.replace(`/admin/usuarios/${tipo}`)}
          />
          <Boton texto={`Agregar otro ${config.singular}`} onPress={() => setCreado(null)} />
        </View>
      </Tarjeta>
    );
  }

  return (
    <Tarjeta titulo={`Agregar ${config.singular}`}>
      <Campo
        etiqueta="Nombre completo"
        value={datos.nombre}
        onChangeText={(v) => cambiar('nombre', v)}
        maxLength={120}
        autoCapitalize="words"
        error={errores.nombre}
      />
      <Campo
        etiqueta="RUT"
        value={datos.rut}
        onChangeText={(v) => cambiar('rut', v)}
        onBlur={() => esRutValido(datos.rut) && cambiar('rut', formatoRut(normalizarRut(datos.rut)))}
        placeholder="12.345.678-5"
        maxLength={12}
        autoCapitalize="characters"
        autoCorrect={false}
        error={errores.rut}
      />
      {esResidente && (
        <SelectorBuscable
          etiqueta="Especialidad"
          opciones={especialidades}
          valor={datos.especialidad}
          onCambiar={(v) => cambiar('especialidad', v)}
          permitirCrear
          placeholder="Busca o crea una especialidad"
          error={errores.especialidad}
        />
      )}
      <Campo
        etiqueta="Correo electrónico"
        value={datos.email}
        onChangeText={(v) => cambiar('email', v)}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={254}
        error={errores.email}
      />

      {error && <Text style={e.error}>{error}</Text>}
      <View style={e.acciones}>
        <Boton texto={guardando ? 'Guardando…' : `Agregar ${config.singular}`} onPress={() => void enviar()} disabled={guardando} />
      </View>
    </Tarjeta>
  );
}
