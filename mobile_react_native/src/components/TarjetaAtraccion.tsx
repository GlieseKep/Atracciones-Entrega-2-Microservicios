import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio } from '../theme';
import type { Atraccion } from '../types';
import { formatoPrecio } from '../utils/dinero';
import { Foto } from './Foto';

interface Props {
  atraccion: Atraccion;
  onPress: (atraccion: Atraccion) => void;
}

function Tarjeta({ atraccion: a, onPress }: Props) {
  const lugar = [a.ciudad, a.duracion].filter(Boolean).join(' · ');
  const precio = formatoPrecio(a.tarifas.adult, a.tarifas.moneda);
  return (
    <Pressable
      onPress={() => onPress(a)}
      disabled={!a.id}
      accessibilityRole="button"
      accessibilityLabel={[a.nombre, lugar, precio].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.tarjeta, pressed && styles.presionada]}
    >
      <Foto uri={a.fotos[0]} alto={170} />
      <View style={styles.cuerpo}>
        <Text style={styles.nombre}>{a.nombre}</Text>
        {lugar ? <Text style={styles.suave}>{lugar}</Text> : null}
        {a.calificacion !== null ? (
          <Text style={styles.suave}>
            ★ {a.calificacion.toFixed(1)} / 10 ({a.opiniones})
          </Text>
        ) : null}
        {a.cancelacionGratuita ? <Text style={styles.exito}>Cancelación gratuita</Text> : null}
        <Text style={styles.precio}>
          {precio}
          {a.tarifas.adult !== null ? <Text style={styles.suave}> por adulto</Text> : null}
        </Text>
      </View>
    </Pressable>
  );
}

/** El sondeo crea objetos nuevos: solo se vuelve a pintar si cambió algo de la atracción. */
export const TarjetaAtraccion = memo(
  Tarjeta,
  (a, b) => a.onPress === b.onPress && (a.atraccion === b.atraccion || JSON.stringify(a.atraccion) === JSON.stringify(b.atraccion)),
);

const styles = StyleSheet.create({
  tarjeta: {
    marginHorizontal: 12,
    marginBottom: 12,
    borderRadius: radio.medio,
    borderWidth: 1,
    borderColor: colores.linea,
    backgroundColor: colores.blanco,
    overflow: 'hidden',
  },
  presionada: { opacity: 0.75 },
  cuerpo: { padding: 14, gap: 4 },
  nombre: { color: colores.texto, fontSize: 17, fontWeight: '700' },
  suave: { color: colores.textoSuave, fontSize: 14, fontWeight: '400' },
  exito: { color: colores.exito, fontSize: 14, fontWeight: '600' },
  precio: { marginTop: 4, color: colores.texto, fontSize: 18, fontWeight: '800' },
});
