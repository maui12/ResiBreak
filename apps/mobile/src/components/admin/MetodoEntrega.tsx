import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { mensajeDeError } from '@/api';
import { Colors, Radios, Spacing } from '@/constants/theme';
import { actualizarConfiguracion, type Configuracion } from '@/services/admin.service';
import { preguntar } from '@/utils/confirmar';

/** Las dos opciones del método de entrega (requiereConfirmacionResidente). */
const OPCIONES = [
  {
    valor: true,
    titulo: 'Proveedor y residente',
    detalle:
      'Una comida queda repartida cuando el proveedor la marca como entregada y el residente confirma que la recibió. Con una sola de las dos queda «parcialmente repartida».',
  },
  {
    valor: false,
    titulo: 'Solo proveedor',
    detalle: 'Basta con que el proveedor marque la comida como entregada. Los residentes no ven «Confirmar recepción».',
  },
] as const;

interface Props {
  configuracion: Configuracion;
  soloLectura: boolean;
  onGuardada: (nueva: Configuracion) => void;
}

/**
 * Método de entrega: si para que una comida quede "repartida" basta la marca del proveedor o también
 * se exige la confirmación del residente. Se guarda al elegir (con confirmación).
 */
export default function MetodoEntrega({ configuracion, soloLectura, onGuardada }: Props) {
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const actual = configuracion.requiereConfirmacionResidente;

  async function elegir(valor: boolean) {
    if (soloLectura || guardando || valor === actual) return;
    const ok = await preguntar(
      valor ? '¿Exigir la confirmación del residente?' : '¿Usar solo la confirmación del proveedor?',
      valor
        ? 'Los residentes volverán a ver «Confirmar recepción», y las comidas que el proveedor entregó pero el residente no confirmó aparecerán como parcialmente repartidas.'
        : 'Los residentes dejarán de ver «Confirmar recepción», y todas las comidas entregadas por el proveedor (también las de días anteriores) contarán como repartidas.',
      'Cambiar',
    );
    if (!ok) return;
    setGuardando(true);
    setError(null);
    setGuardado(false);
    try {
      onGuardada(await actualizarConfiguracion({ requiereConfirmacionResidente: valor }));
      setGuardado(true);
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <View style={styles.seccion}>
      <Text style={styles.titulo} accessibilityRole="header">
        Método de entrega
      </Text>
      <Text style={styles.descripcion}>
        Define cuándo una comida se considera repartida en Pedidos, el Panel, los Informes y los totales del proveedor.
        Se aplica de inmediato, también a los días anteriores.
      </Text>

      <View accessibilityRole="radiogroup" style={styles.opciones}>
        {OPCIONES.map((o) => {
          const activa = actual === o.valor;
          return (
            <Pressable
              key={String(o.valor)}
              onPress={() => void elegir(o.valor)}
              disabled={soloLectura || guardando}
              accessibilityRole="radio"
              accessibilityState={{ checked: activa, disabled: soloLectura || guardando }}
              style={({ pressed }) => [styles.opcion, activa && styles.opcionActiva, pressed && styles.presionado]}
            >
              <View style={[styles.radio, activa && styles.radioActivo]}>{activa && <View style={styles.radioPunto} />}</View>
              <View style={styles.opcionTextos}>
                <Text style={styles.opcionTitulo}>{o.titulo}</Text>
                <Text style={styles.opcionDetalle}>{o.detalle}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {guardando && <ActivityIndicator color={Colors.white} />}
      {guardado && !guardando && (
        <Text style={styles.exito} accessibilityLiveRegion="polite">
          ✓ Método de entrega actualizado. Ya rige para todo el sistema.
        </Text>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  seccion: {
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radios.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: Colors.admin.tarjeta,
  },
  titulo: {
    color: Colors.white,
    fontSize: 17,
    fontWeight: '800',
  },
  descripcion: {
    marginTop: -8,
    color: Colors.admin.textoSuave,
    fontSize: 12,
    lineHeight: 17,
  },
  opciones: {
    gap: 10,
  },
  opcion: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 12,
    borderRadius: Radios.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  opcionActiva: {
    borderColor: Colors.ucnOrange,
    backgroundColor: 'rgba(172, 109, 51, 0.15)',
  },
  presionado: {
    opacity: 0.8,
  },
  radio: {
    width: 20,
    height: 20,
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 2,
    borderColor: Colors.admin.textoSuave,
  },
  radioActivo: {
    borderColor: Colors.ucnOrange,
  },
  radioPunto: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.ucnOrange,
  },
  opcionTextos: {
    flex: 1,
    gap: 4,
  },
  opcionTitulo: {
    color: Colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
  opcionDetalle: {
    color: Colors.admin.textoSuave,
    fontSize: 12,
    lineHeight: 17,
  },
  exito: {
    color: Colors.white,
    fontSize: 13,
  },
  error: {
    color: '#ff8a9a',
    fontSize: 13,
  },
});
