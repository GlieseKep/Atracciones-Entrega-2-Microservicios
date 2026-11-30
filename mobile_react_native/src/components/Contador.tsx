import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio } from '../theme';

interface Props {
  nombre: string;
  detalle: string;
  valor: number;
  minimo: number;
  puedeSumar: boolean;
  onCambio: (valor: number) => void;
}

/** Contador −/+ de un tipo de boleto. */
export function Contador({ nombre, detalle, valor, minimo, puedeSumar, onCambio }: Props) {
  return (
    <View style={styles.fila}>
      <View style={styles.textos}>
        <Text style={styles.nombre}>{nombre}</Text>
        <Text style={styles.detalle}>{detalle}</Text>
      </View>
      <Boton signo="−" etiqueta={`Quitar ${nombre}`} activo={valor > minimo} onPress={() => onCambio(valor - 1)} />
      <Text style={styles.valor} accessibilityLabel={`${nombre}: ${valor}`} accessibilityLiveRegion="polite">
        {valor}
      </Text>
      <Boton signo="+" etiqueta={`Agregar ${nombre}`} activo={puedeSumar} onPress={() => onCambio(valor + 1)} />
    </View>
  );
}

function Boton({ signo, etiqueta, activo, onPress }: { signo: string; etiqueta: string; activo: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!activo}
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      accessibilityState={{ disabled: !activo }}
      style={({ pressed }) => [styles.boton, (!activo || pressed) && styles.apagado]}
    >
      <Text style={styles.signo}>{signo}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 4 },
  textos: { flex: 1 },
  nombre: { color: colores.texto, fontSize: 16, fontWeight: '600' },
  detalle: { color: colores.textoSuave, fontSize: 13 },
  boton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colores.marca, borderRadius: radio.pastilla },
  apagado: { opacity: 0.35 },
  signo: { color: colores.marca, fontSize: 22, fontWeight: '700' },
  valor: { minWidth: 36, textAlign: 'center', color: colores.texto, fontSize: 17, fontWeight: '700' },
});
