import { useHeaderHeight } from '@react-navigation/elements';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colores, radio } from '../theme';

/** Contenido desplazable que no queda bajo el teclado (en Android la ventana ya no se encoge sola). */
export function PantallaFormulario({ children }: { children: ReactNode }) {
  const alto = useHeaderHeight();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={alto} style={styles.pantalla}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.contenido, { paddingBottom: insets.bottom + 24 }]}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

interface CampoProps extends Omit<TextInputProps, 'style'> {
  etiqueta: string;
  error?: string | null;
}

export function Campo({ etiqueta, error, editable = true, ...resto }: CampoProps) {
  const [visible, setVisible] = useState(false);
  const secreto = resto.secureTextEntry === true;
  return (
    <View style={styles.campo}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      <View style={[styles.caja, error ? styles.cajaError : null]}>
        <TextInput
          {...resto}
          editable={editable}
          secureTextEntry={secreto && !visible}
          accessibilityLabel={etiqueta}
          placeholderTextColor={colores.textoSuave}
          style={styles.entrada}
        />
        {secreto ? (
          <Pressable onPress={() => setVisible((v) => !v)} accessibilityRole="button" style={styles.ver}>
            <Text style={styles.verTexto}>{visible ? 'Ocultar' : 'Mostrar'}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Selección única con botones; las opciones vienen de la API o del contrato. */
export function Opciones<T extends string>({
  etiqueta,
  opciones,
  valor,
  onCambio,
  error,
  deshabilitado = false,
}: {
  etiqueta: string;
  opciones: { valor: T; texto: string }[];
  valor: T | null;
  onCambio: (valor: T) => void;
  error?: string | null;
  deshabilitado?: boolean;
}) {
  return (
    <View style={styles.campo} accessibilityRole="radiogroup" accessibilityLabel={etiqueta}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      <View style={styles.opciones}>
        {opciones.map((o) => {
          const activa = o.valor === valor;
          return (
            <Pressable
              key={o.valor}
              onPress={() => onCambio(o.valor)}
              disabled={deshabilitado}
              accessibilityRole="radio"
              accessibilityLabel={o.texto}
              accessibilityState={{ checked: activa, disabled: deshabilitado }}
              style={[styles.opcion, activa && styles.opcionActiva, deshabilitado && styles.apagado]}
            >
              <Text style={[styles.etiqueta, activa && styles.verTexto]}>{o.texto}</Text>
            </Pressable>
          );
        })}
      </View>
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function Boton({ texto, onPress, ocupado = false, deshabilitado = false }: { texto: string; onPress: () => void; ocupado?: boolean; deshabilitado?: boolean }) {
  const inactivo = ocupado || deshabilitado;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactivo}
      accessibilityRole="button"
      accessibilityLabel={texto}
      accessibilityState={{ disabled: inactivo, busy: ocupado }}
      style={({ pressed }) => [styles.boton, (inactivo || pressed) && styles.apagado]}
    >
      {ocupado ? <ActivityIndicator color={colores.blanco} /> : <Text style={styles.botonTexto}>{texto}</Text>}
    </Pressable>
  );
}

export function Enlace({ texto, onPress, deshabilitado = false }: { texto: string; onPress: () => void; deshabilitado?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={deshabilitado} accessibilityRole="button" style={styles.enlace}>
      <Text style={styles.verTexto}>{texto}</Text>
    </Pressable>
  );
}

export function Mensaje({ texto, tono = 'error' }: { texto: string; tono?: 'error' | 'info' }) {
  return (
    <Text style={[styles.mensaje, tono === 'info' && styles.info]} accessibilityLiveRegion="assertive">
      {texto}
    </Text>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 20, gap: 14 },
  campo: { gap: 6 },
  etiqueta: { color: colores.texto, fontSize: 15, fontWeight: '600' },
  caja: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colores.linea, borderRadius: radio.medio, backgroundColor: colores.blanco },
  cajaError: { borderColor: colores.peligro },
  entrada: { flex: 1, minHeight: 48, paddingHorizontal: 14, color: colores.texto, fontSize: 16 },
  ver: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 14 },
  verTexto: { color: colores.marca, fontWeight: '700' },
  error: { color: colores.peligro, fontSize: 14 },
  opciones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opcion: { minHeight: 46, justifyContent: 'center', paddingHorizontal: 16, borderWidth: 1, borderColor: colores.linea, borderRadius: radio.medio, backgroundColor: colores.blanco },
  opcionActiva: { borderColor: colores.marca, backgroundColor: colores.fondoRosa },
  boton: { minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: radio.pastilla, backgroundColor: colores.marca },
  apagado: { opacity: 0.6 },
  botonTexto: { color: colores.blanco, fontSize: 16, fontWeight: '700' },
  enlace: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  mensaje: { padding: 12, borderRadius: radio.medio, backgroundColor: colores.fondoError, color: colores.peligro, fontWeight: '600' },
  info: { backgroundColor: colores.fondoRosa, color: colores.texto },
});
