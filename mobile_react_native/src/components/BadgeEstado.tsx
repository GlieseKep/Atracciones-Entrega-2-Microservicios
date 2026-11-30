import { StyleSheet, Text, View } from 'react-native';
import { colores, radio } from '../theme';
import { estadoVisible } from '../utils/reservas';

export function BadgeEstado({ estado }: { estado: string }) {
  const { texto, color } = estadoVisible(estado);
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <Text style={[styles.texto, { color }]}>{texto}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 4, borderWidth: 1, borderRadius: radio.pastilla, backgroundColor: colores.blanco },
  texto: { fontSize: 13, fontWeight: '700' },
});
