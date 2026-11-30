import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio } from '../theme';

export function Cargando({ texto }: { texto: string }) {
  return (
    <View style={styles.centro}>
      <ActivityIndicator size="large" color={colores.marca} />
      <Text style={styles.mensaje} accessibilityLiveRegion="polite">
        {texto}
      </Text>
    </View>
  );
}

export function BotonReintentar({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.boton, pressed && styles.presionado]}>
      <Text style={styles.botonTexto}>Reintentar</Text>
    </Pressable>
  );
}

/** Estado vacío o de error a pantalla completa, siempre con Reintentar. */
export function Aviso({ mensaje, onReintentar }: { mensaje: string; onReintentar: () => void }) {
  return (
    <View style={styles.centro}>
      <Text style={styles.mensaje} accessibilityLiveRegion="polite">
        {mensaje}
      </Text>
      <BotonReintentar onPress={onReintentar} />
    </View>
  );
}

/** Error con datos en pantalla: informa sin borrarlos. */
export function BandaError({ mensaje, onReintentar }: { mensaje: string; onReintentar: () => void }) {
  return (
    <View style={styles.banda}>
      <Text style={styles.bandaTexto} accessibilityLiveRegion="polite">
        {mensaje}
      </Text>
      <BotonReintentar onPress={onReintentar} />
    </View>
  );
}

const styles = StyleSheet.create({
  centro: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16 },
  mensaje: { color: colores.texto, fontSize: 16, textAlign: 'center' },
  boton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 20, borderRadius: radio.pastilla, backgroundColor: colores.marca },
  presionado: { opacity: 0.7 },
  botonTexto: { color: colores.blanco, fontWeight: '700' },
  banda: { margin: 12, padding: 12, gap: 10, alignItems: 'flex-start', borderRadius: radio.medio, backgroundColor: colores.fondoError },
  bandaTexto: { color: colores.peligro, fontWeight: '600' },
});
