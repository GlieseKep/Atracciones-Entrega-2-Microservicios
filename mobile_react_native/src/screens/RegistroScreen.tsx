import { useRef, useState } from 'react';
import type { TextInputProps } from 'react-native';
import { registrar } from '../api/auth';
import { aApiError, errorDeCampo } from '../api/errors';
import { iniciarSesion } from '../auth/sesion';
import { Boton, Campo, Enlace, Mensaje, PantallaFormulario } from '../components/Formulario';
import { irTrasSesion, type PropsPantalla } from '../navigation/rutas';
import { errorCorreo, errorDocumento, errorPassword, errorTelefonoOpcional, errorTexto } from '../utils/validacion';

const VACIO = { nombre: '', apellido: '', documento: '', correo: '', telefono: '', password: '', repetir: '' };
type Nombre = keyof typeof VACIO;

const CAMPOS: ({ nombre: Nombre; etiqueta: string } & TextInputProps)[] = [
  { nombre: 'nombre', etiqueta: 'Nombre', autoComplete: 'given-name', autoCapitalize: 'words', maxLength: 120 },
  { nombre: 'apellido', etiqueta: 'Apellido', autoComplete: 'family-name', autoCapitalize: 'words', maxLength: 120 },
  { nombre: 'documento', etiqueta: 'Cédula o pasaporte', autoCapitalize: 'characters', autoCorrect: false, maxLength: 10 },
  { nombre: 'correo', etiqueta: 'Correo electrónico', keyboardType: 'email-address', autoCapitalize: 'none', autoCorrect: false, autoComplete: 'email', maxLength: 160 },
  { nombre: 'telefono', etiqueta: 'Teléfono (opcional)', keyboardType: 'phone-pad', autoComplete: 'tel', maxLength: 16 },
  { nombre: 'password', etiqueta: 'Contraseña', secureTextEntry: true, autoCapitalize: 'none', autoCorrect: false, autoComplete: 'new-password' },
  { nombre: 'repetir', etiqueta: 'Repite la contraseña', secureTextEntry: true, autoCapitalize: 'none', autoCorrect: false, autoComplete: 'new-password' },
];

export default function RegistroScreen({ navigation, route }: PropsPantalla<'Registro'>) {
  const destino = route.params?.destino;
  const [datos, setDatos] = useState(VACIO);
  const [revisar, setRevisar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState<unknown>(null);
  const enviando = useRef(false);

  const locales: Record<Nombre, string | null> = {
    nombre: errorTexto(datos.nombre, 'nombre'),
    apellido: errorTexto(datos.apellido, 'apellido'),
    documento: errorDocumento(datos.documento),
    correo: errorCorreo(datos.correo),
    telefono: errorTelefonoOpcional(datos.telefono),
    password: errorPassword(datos.password),
    repetir: datos.repetir === datos.password ? null : 'Las contraseñas no coinciden.',
  };

  const crear = async () => {
    setRevisar(true);
    if (enviando.current || Object.values(locales).some(Boolean)) return;
    enviando.current = true;
    setOcupado(true);
    setFallo(null);
    const correo = datos.correo.trim();
    try {
      await registrar({
        correo,
        password: datos.password,
        nombre: datos.nombre.trim(),
        apellido: datos.apellido.trim(),
        documento: datos.documento.trim().toUpperCase(),
        ...(datos.telefono.trim() ? { telefono: datos.telefono.trim() } : {}),
      });
    } catch (e) {
      setFallo(e);
      enviando.current = false;
      setOcupado(false);
      return;
    }
    try {
      await iniciarSesion(correo, datos.password);
      irTrasSesion(navigation, destino);
    } catch {
      // La cuenta ya existe: repetir el registro fallaría.
      navigation.replace('Login', { destino, correo, aviso: 'Tu cuenta se creó. Inicia sesión para continuar.' });
    }
  };

  const error = fallo === null ? null : aApiError(fallo);
  // Sin respuesta no se sabe si la cuenta llegó a crearse.
  const mensaje = error && (error.tipo === 'timeout' || error.tipo === 'red') ? `${error.message} Si al reintentar el correo ya existe, inicia sesión.` : error?.message;

  return (
    <PantallaFormulario>
      {CAMPOS.map(({ nombre, etiqueta, ...resto }) => (
        <Campo
          key={nombre}
          {...resto}
          etiqueta={etiqueta}
          value={datos[nombre]}
          onChangeText={(v) => setDatos((d) => ({ ...d, [nombre]: v }))}
          error={(revisar ? locales[nombre] : null) ?? (error ? errorDeCampo(error, nombre) : null)}
          editable={!ocupado}
        />
      ))}
      {mensaje ? <Mensaje texto={mensaje} /> : null}
      <Boton texto="Crear cuenta" onPress={() => void crear()} ocupado={ocupado} />
      <Enlace texto="Ya tengo una cuenta" onPress={() => navigation.replace('Login', { destino })} deshabilitado={ocupado} />
    </PantallaFormulario>
  );
}
