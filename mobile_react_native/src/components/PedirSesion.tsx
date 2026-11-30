import { StyleSheet, Text, View } from 'react-native';
import { colores } from '../theme';
import { Boton } from './Formulario';

/** Pantalla que necesita sesión, sin ella. */
export function PedirSesion({ mensaje, onEntrar }: { mensaje: string; onEntrar: () => void }) {
  return (
    <View style={styles.centro}>
      <Text style={styles.texto}>{mensaje}</Text>
      <Boton texto="Iniciar sesión" onPress={onEntrar} />
    </View>
  );
}

const styles = StyleSheet.create({
  centro: { flex: 1, justifyContent: 'center', padding: 32, gap: 16, backgroundColor: colores.fondo },
  texto: { color: colores.texto, fontSize: 16, textAlign: 'center' },
});
