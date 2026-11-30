import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { Colors, Radios, Spacing } from '../../constants/theme';

// Con require, como en AppHeader (TypeScript no tiene tipos para importar .png).
const logoUCN = require('../../../../shared/assets/logoUCN.png');
const logoFAMED = require('../../../../shared/assets/logoFAMED.png');

/**
 * Marco común del login, la recuperación y el cambio de contraseña: franja blanca con logos, fondo
 * azul institucional, título ResiBreak y una tarjeta con el formulario.
 */
export function MarcoLogin({ titulo, subtitulo, children }: { titulo: string; subtitulo: string; children: ReactNode }) {
  return (
    <View style={estilos.page}>
      <StatusBar style="dark" />

      <View style={estilos.franjaLogos}>
        <Image source={logoFAMED} style={estilos.logoFamed} resizeMode="contain" accessibilityLabel="Logo FAMED" />
        <View style={estilos.separadorLogos} />
        <Image source={logoUCN} style={estilos.logoUcn} resizeMode="contain" accessibilityLabel="Logo institucional UCN" />
      </View>

      <KeyboardAvoidingView style={estilos.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={estilos.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={estilos.header}>
            <Text style={estilos.title} accessibilityRole="header">
              ResiBreak
            </Text>
            <View style={estilos.acento} />
            <Text style={estilos.subtitle}>Sistema de gestión y administración de alimentación</Text>
          </View>

          <View style={estilos.card}>
            <Text style={estilos.cardTitle}>{titulo}</Text>
            <Text style={estilos.cardSubtitle}>{subtitulo}</Text>
            <View style={estilos.form}>{children}</View>
          </View>

          <Text style={estilos.footerText}>Universidad Católica del Norte · Facultad de Medicina</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/** Campo de texto con etiqueta (por ejemplo, el RUT). */
export function CampoTexto({ etiqueta, ...props }: { etiqueta: string } & TextInputProps) {
  const [enfocado, setEnfocado] = useState(false);
  return (
    <View style={estilos.field}>
      <Text style={estilos.label}>{etiqueta}</Text>
      <TextInput
        style={[estilos.input, enfocado && estilos.inputEnfocado]}
        placeholderTextColor={Colors.admin.textoSuave}
        accessibilityLabel={etiqueta}
        {...props}
        onFocus={(e) => {
          setEnfocado(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setEnfocado(false);
          props.onBlur?.(e);
        }}
      />
    </View>
  );
}

/** Campo de contraseña con el botón Mostrar/Ocultar. */
export function CampoClave({ etiqueta, ...props }: { etiqueta: string } & TextInputProps) {
  const [enfocado, setEnfocado] = useState(false);
  const [visible, setVisible] = useState(false);
  return (
    <View style={estilos.field}>
      <Text style={estilos.label}>{etiqueta}</Text>
      <View style={[estilos.passwordWrapper, enfocado && estilos.inputEnfocado]}>
        <TextInput
          style={estilos.passwordInput}
          placeholderTextColor={Colors.admin.textoSuave}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={etiqueta}
          {...props}
          onFocus={(e) => {
            setEnfocado(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setEnfocado(false);
            props.onBlur?.(e);
          }}
        />
        <Pressable
          style={estilos.passwordToggle}
          onPress={() => setVisible(!visible)}
          accessibilityRole="button"
          accessibilityLabel={visible ? `Ocultar ${etiqueta.toLowerCase()}` : `Mostrar ${etiqueta.toLowerCase()}`}
        >
          <Text style={estilos.toggleText}>{visible ? 'Ocultar' : 'Mostrar'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function MensajeError({ texto }: { texto: string }) {
  if (!texto) return null;
  return (
    <View style={estilos.error} accessibilityRole="alert">
      <Text style={estilos.errorText}>{texto}</Text>
    </View>
  );
}

export function MensajeExito({ texto }: { texto: string }) {
  return (
    <View style={estilos.exito} accessibilityLiveRegion="polite">
      <Text style={estilos.exitoText}>{texto}</Text>
    </View>
  );
}

export function Ayuda({ texto }: { texto: string }) {
  return <Text style={estilos.ayuda}>{texto}</Text>;
}

/** Botón naranjo principal. */
export function BotonPrincipal({ texto, onPress, cargando = false }: { texto: string; onPress: () => void; cargando?: boolean }) {
  return (
    <Pressable
      style={({ pressed }) => [estilos.submitButton, pressed && estilos.submitButtonPressed, cargando && estilos.submitButtonDisabled]}
      onPress={onPress}
      disabled={cargando}
      accessibilityRole="button"
      accessibilityState={{ disabled: cargando, busy: cargando }}
    >
      {cargando ? <ActivityIndicator color={Colors.white} /> : <Text style={estilos.submitText}>{texto}</Text>}
    </Pressable>
  );
}

/** Enlace celeste bajo el botón principal ("¿Olvidaste tu contraseña?", "Volver"). */
export function BotonEnlace({ texto, onPress }: { texto: string; onPress: () => void }) {
  return (
    <Pressable
      style={({ pressed }) => [estilos.enlace, pressed && estilos.enlacePresionado]}
      onPress={onPress}
      accessibilityRole="link"
      hitSlop={8}
    >
      <Text style={estilos.enlaceTexto}>{texto}</Text>
    </Pressable>
  );
}

// Mismos colores que las demás pantallas: encabezado blanco con logos, fondo azul institucional,
// tarjetas translúcidas, campos oscuros y botón naranjo.
const estilos = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: Colors.admin.fondo,
  },

  /* Franja de logos */
  franjaLogos: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    paddingTop: 44,
    paddingBottom: 14,
    backgroundColor: Colors.surface,
    borderBottomWidth: 3,
    borderBottomColor: Colors.ucnOrange,
  },
  logoFamed: {
    width: 84,
    height: 62,
  },
  logoUcn: {
    width: 62,
    height: 62,
  },
  separadorLogos: {
    width: 1,
    height: 44,
    backgroundColor: Colors.border,
  },

  keyboard: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.lg,
    paddingHorizontal: 20,
    paddingVertical: 32,
  },

  /* Título */
  header: {
    alignItems: 'center',
    maxWidth: 460,
  },
  title: {
    color: Colors.white,
    fontSize: 30,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  acento: {
    width: 44,
    height: 3,
    marginTop: 10,
    borderRadius: 2,
    backgroundColor: Colors.ucnOrange,
  },
  subtitle: {
    marginTop: 12,
    color: Colors.admin.textoSuave,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },

  /* Tarjeta del formulario */
  card: {
    width: '100%',
    maxWidth: 460,
    padding: 22,
    borderRadius: Radios.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    backgroundColor: Colors.admin.tarjeta,
  },
  cardTitle: {
    color: Colors.white,
    fontSize: 18,
    fontWeight: '800',
  },
  cardSubtitle: {
    marginTop: 4,
    color: Colors.admin.textoSuave,
    fontSize: 13,
    lineHeight: 19,
  },
  form: {
    gap: 18,
    marginTop: 20,
  },
  field: {
    gap: 8,
  },
  label: {
    color: Colors.admin.texto,
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    width: '100%',
    height: 50,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: Radios.md,
    backgroundColor: Colors.admin.tarjetaHover,
    color: Colors.white,
    fontSize: 15,
  },
  inputEnfocado: {
    borderColor: Colors.admin.celeste,
  },
  passwordWrapper: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: Radios.md,
    backgroundColor: Colors.admin.tarjetaHover,
  },
  passwordInput: {
    flex: 1,
    minWidth: 0,
    height: 50,
    paddingLeft: 14,
    paddingRight: 4,
    color: Colors.white,
    fontSize: 15,
  },
  passwordToggle: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  toggleText: {
    color: Colors.admin.celeste,
    fontSize: 12,
    fontWeight: '700',
  },

  /* Mensajes */
  error: {
    padding: 12,
    borderRadius: Radios.md,
    borderWidth: 1,
    borderColor: Colors.admin.rojo,
    backgroundColor: 'rgba(228, 29, 59, 0.12)',
  },
  errorText: {
    color: Colors.white,
    fontSize: 13,
    lineHeight: 19,
  },
  exito: {
    padding: 12,
    borderRadius: Radios.md,
    borderWidth: 1,
    borderColor: Colors.admin.celeste,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  exitoText: {
    color: Colors.white,
    fontSize: 14,
    lineHeight: 20,
  },
  ayuda: {
    marginTop: -6,
    color: Colors.admin.textoSuave,
    fontSize: 12,
    lineHeight: 18,
  },

  /* Botones */
  submitButton: {
    minHeight: 52,
    marginTop: 4,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: Radios.md,
    backgroundColor: Colors.ucnOrange,
  },
  submitButtonPressed: {
    opacity: 0.85,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: '700',
  },
  enlace: {
    alignSelf: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radios.sm,
  },
  enlacePresionado: {
    opacity: 0.7,
  },
  enlaceTexto: {
    color: Colors.admin.celeste,
    fontSize: 14,
    fontWeight: '600',
  },

  footerText: {
    color: Colors.admin.textoSuave,
    fontSize: 11,
    textAlign: 'center',
  },
});
