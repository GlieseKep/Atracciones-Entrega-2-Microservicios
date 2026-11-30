import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { colores } from '../theme';

/** Foto de la API; si falta o no carga, lo dice en lugar de poner otra. */
export function Foto({ uri, alto }: { uri: string | undefined; alto: number }) {
  const [fallida, setFallida] = useState<string | null>(null);
  if (!uri || fallida === uri) {
    return (
      <View style={[styles.foto, styles.sinFoto, { height: alto }]}>
        <Text style={styles.texto}>Sin foto</Text>
      </View>
    );
  }
  // `resize`: las fotos originales son muy grandes y Android las decodificaría completas.
  return <Image source={{ uri }} style={[styles.foto, { height: alto }]} resizeMode="cover" resizeMethod="resize" onError={() => setFallida(uri)} />;
}

const styles = StyleSheet.create({
  foto: { width: '100%', backgroundColor: colores.fondoRosa },
  sinFoto: { alignItems: 'center', justifyContent: 'center' },
  texto: { color: colores.textoSuave, fontSize: 14 },
});
