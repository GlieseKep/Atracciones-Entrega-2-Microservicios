import { useRef, useState } from 'react';
import { mensajeDeError } from '../api/errors';
import { useSesion } from '../auth/AuthContext';
import { iniciarSesion } from '../auth/sesion';
import { Boton, Campo, Enlace, Mensaje, PantallaFormulario } from '../components/Formulario';
import { irTrasSesion, type PropsPantalla } from '../navigation/rutas';
import { errorCorreo } from '../utils/validacion';

export default function LoginScreen({ navigation, route }: PropsPantalla<'Login'>) {
  const { destino, correo: inicial, aviso } = route.params ?? {};
  const { expirada } = useSesion();
  const [correo, setCorreo] = useState(inicial ?? '');
  const [password, setPassword] = useState('');
  const [revisar, setRevisar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enviando = useRef(false);

  const errores = { correo: errorCorreo(correo), password: password === '' ? 'Indica tu contraseña.' : null };

  const entrar = async () => {
    setRevisar(true);
    if (enviando.current || errores.correo || errores.password) return;
    enviando.current = true;
    setOcupado(true);
    setError(null);
    try {
      await iniciarSesion(correo, password);
      irTrasSesion(navigation, destino);
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  };

  const info = aviso ?? (expirada ? 'Tu sesión expiró. Inicia sesión de nuevo para continuar.' : destino ? 'Inicia sesión para reservar.' : null);

  return (
    <PantallaFormulario>
      {error ? <Mensaje texto={error} /> : info ? <Mensaje texto={info} tono="info" /> : null}
      <Campo
        etiqueta="Correo electrónico"
        value={correo}
        onChangeText={setCorreo}
        error={revisar ? errores.correo : null}
        editable={!ocupado}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="username"
        maxLength={160}
      />
      <Campo
        etiqueta="Contraseña"
        value={password}
        onChangeText={setPassword}
        error={revisar ? errores.password : null}
        editable={!ocupado}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={() => void entrar()}
      />
      <Boton texto="Iniciar sesión" onPress={() => void entrar()} ocupado={ocupado} />
      <Enlace texto="Crear una cuenta" onPress={() => navigation.replace('Registro', { destino })} deshabilitado={ocupado} />
    </PantallaFormulario>
  );
}
