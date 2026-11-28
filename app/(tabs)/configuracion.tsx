import React, { useState } from "react";

import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
} from "react-native";

import {
  configurarIP,
  obtenerIP,
  obtenerEstado,
  paradaEmergencia,
  restablecerRobot,
  type EstadoRobot,
} from "../../services/robot";

export default function ConfiguracionScreen() {
  const [ip, setIp] = useState(obtenerIP());
  const [estado, setEstado] = useState<EstadoRobot | null>(null);
  const [cargando, setCargando] = useState(false);
  const [conectado, setConectado] = useState(false);
  const [mensaje, setMensaje] = useState("Robot no conectado");

  // ========================================
  // CONECTAR CON EL ROBOT
  // ========================================

  async function conectar() {
    setCargando(true);

    try {
      configurarIP(ip);

      const respuesta = await obtenerEstado();

      setEstado(respuesta);
      setConectado(respuesta.conectado);

      setMensaje(
        respuesta.conectado
          ? "Comunicacion establecida"
          : "Robot no disponible",
      );
    } catch {
      setConectado(false);
      setEstado(null);

      setMensaje("No se pudo conectar con el ESP32");
    } finally {
      setCargando(false);
    }
  }

  // ========================================
  // PARADA DE EMERGENCIA
  // ========================================

  async function ejecutarEmergencia() {
    setCargando(true);

    try {
      const respuesta = await paradaEmergencia();

      setEstado(respuesta);
      setMensaje("Parada de emergencia activada");
    } catch {
      setConectado(false);
      setEstado(null);

      Alert.alert(
        "Error de comunicacion",
        "No se pudo confirmar la parada del robot.",
      );
    } finally {
      setCargando(false);
    }
  }

  // ========================================
  // RESTABLECER ROBOT
  // ========================================

  async function restablecer() {
    setCargando(true);

    try {
      const respuesta = await restablecerRobot();

      setEstado(respuesta);
      setMensaje("Sistema restablecido");
    } catch {
      setConectado(false);
      setEstado(null);

      Alert.alert("Error", "No se pudo restablecer el robot.");
    } finally {
      setCargando(false);
    }
  }

  // ========================================
  // INTERFAZ
  // ========================================

  return (
    <ScrollView
      style={styles.contenedor}
      contentContainerStyle={styles.contenido}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.titulo}>Configuración</Text>

      <Text style={styles.subtitulo}>Comunicación y estado del robot</Text>

      {/* CONEXION */}

      <View style={styles.tarjeta}>
        <Text style={styles.tituloTarjeta}>Conexión Wi-Fi</Text>

        <Text style={styles.etiqueta}>Dirección IP del ESP32</Text>

        <TextInput
          style={styles.input}
          value={ip}
          onChangeText={(valor) => {
            setIp(valor);
            setConectado(false);
            setEstado(null);
            setMensaje("IP modificada");
          }}
          placeholder="192.168.4.1"
          keyboardType="numbers-and-punctuation"
          autoCorrect={false}
          autoCapitalize="none"
          editable={!cargando}
        />

        <TouchableOpacity
          style={[styles.boton, cargando && styles.botonDeshabilitado]}
          onPress={conectar}
          disabled={cargando}
        >
          {cargando ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.textoBoton}>
              {conectado ? "Actualizar estado" : "Conectar con el robot"}
            </Text>
          )}
        </TouchableOpacity>

        <View style={styles.filaEstado}>
          <View
            style={[
              styles.indicador,
              {
                backgroundColor: conectado ? "#16A34A" : "#DC2626",
              },
            ]}
          />

          <Text style={styles.textoEstado}>
            {conectado ? "Conexión comprobada" : "Desconectado"}
          </Text>
        </View>

        <Text style={styles.mensaje}>{mensaje}</Text>
      </View>

      {/* ESTADO DEL HARDWARE */}

      <View style={styles.tarjeta}>
        <Text style={styles.tituloTarjeta}>Estado del hardware</Text>

        <FilaEstado
          nombre="ESP32"
          valor={conectado ? "Disponible" : "Sin conexión"}
          activo={conectado}
        />

        <FilaEstado
          nombre="PCA9685"
          valor={
            !estado
              ? "Desconocido"
              : estado.pcaDisponible
                ? "Disponible"
                : "No disponible"
          }
          activo={estado?.pcaDisponible ?? false}
        />

        <FilaEstado
          nombre="Servomotores"
          valor={
            !estado
              ? "Desconocido"
              : estado.servosHabilitados
                ? "Habilitados"
                : "Deshabilitados"
          }
          activo={estado?.servosHabilitados ?? false}
        />

        <FilaEstado
          nombre="Vehículo"
          valor={
            !estado
              ? "Desconocido"
              : estado.direccion === "stop"
                ? "Detenido"
                : "En movimiento"
          }
          activo={estado?.direccion === "stop"}
        />

        <FilaEstado
          nombre="Emergencia"
          valor={
            !estado
              ? "Desconocido"
              : estado.emergencia
                ? "Activada"
                : "Desactivada"
          }
          activo={estado?.emergencia === false}
        />
      </View>

      {/* PULSOS DE SERVOMOTORES */}

      <View style={styles.tarjeta}>
        <Text style={styles.tituloTarjeta}>Pulsos de servomotores</Text>

        <FilaPulso nombre="Base" valor={estado?.pulsos.base} />

        <FilaPulso nombre="Hombro" valor={estado?.pulsos.hombro} />

        <FilaPulso nombre="Codo" valor={estado?.pulsos.codo} />

        <FilaPulso nombre="Pinza" valor={estado?.pulsos.pinza} />

        <Text style={styles.nota}>
          Valores ordenados por el ESP32. No representan mediciones físicas de
          la posición del brazo.
        </Text>
      </View>

      {/* SEGURIDAD */}

      <View style={styles.tarjeta}>
        <Text style={styles.tituloTarjeta}>Seguridad</Text>

        <TouchableOpacity
          style={[
            styles.botonEmergencia,
            cargando && styles.botonDeshabilitado,
          ]}
          onPress={ejecutarEmergencia}
          disabled={cargando}
        >
          <Text style={styles.textoBoton}>PARADA DE EMERGENCIA</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.botonRestablecer,
            (!conectado || !estado?.emergencia || cargando) &&
              styles.botonDeshabilitado,
          ]}
          onPress={restablecer}
          disabled={!conectado || !estado?.emergencia || cargando}
        >
          <Text style={styles.textoBoton}>Restablecer sistema</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.pie}>RoboArm Control · ESP32 · HTTP</Text>
    </ScrollView>
  );
}

// ========================================
// COMPONENTES AUXILIARES
// ========================================

function FilaEstado({
  nombre,
  valor,
  activo,
}: {
  nombre: string;
  valor: string;
  activo: boolean;
}) {
  return (
    <View style={styles.fila}>
      <Text style={styles.nombreFila}>{nombre}</Text>

      <Text
        style={[
          styles.valorFila,
          {
            color: activo ? "#16A34A" : "#64748B",
          },
        ]}
      >
        {valor}
      </Text>
    </View>
  );
}

function FilaPulso({ nombre, valor }: { nombre: string; valor?: number }) {
  return (
    <View style={styles.fila}>
      <Text style={styles.nombreFila}>{nombre}</Text>

      <Text style={styles.valorPulso}>
        {valor !== undefined ? `${valor} µs` : "---"}
      </Text>
    </View>
  );
}

// ========================================
// ESTILOS
// ========================================

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
    backgroundColor: "#F1F5F9",
  },

  contenido: {
    padding: 16,
    paddingBottom: 40,
  },

  titulo: {
    fontSize: 28,
    fontWeight: "bold",
    color: "#0F172A",
  },

  subtitulo: {
    fontSize: 14,
    color: "#64748B",
    marginTop: 4,
    marginBottom: 20,
  },

  tarjeta: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    elevation: 2,
  },

  tituloTarjeta: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#0F172A",
    marginBottom: 16,
  },

  etiqueta: {
    fontSize: 14,
    color: "#475569",
    marginBottom: 8,
  },

  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    padding: 13,
    fontSize: 17,
    color: "#0F172A",
    backgroundColor: "#F8FAFC",
    marginBottom: 14,
  },

  boton: {
    backgroundColor: "#0284C7",
    padding: 15,
    borderRadius: 10,
    alignItems: "center",
  },

  textoBoton: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "bold",
  },

  botonDeshabilitado: {
    opacity: 0.45,
  },

  filaEstado: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 18,
    gap: 8,
  },

  indicador: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },

  textoEstado: {
    fontSize: 15,
    fontWeight: "600",
    color: "#0F172A",
  },

  mensaje: {
    color: "#64748B",
    fontSize: 13,
    marginTop: 8,
  },

  fila: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },

  nombreFila: {
    fontSize: 15,
    color: "#334155",
  },

  valorFila: {
    fontSize: 14,
    fontWeight: "600",
  },

  valorPulso: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#0284C7",
  },

  nota: {
    color: "#64748B",
    fontSize: 12,
    marginTop: 14,
    lineHeight: 18,
  },

  botonEmergencia: {
    backgroundColor: "#DC2626",
    padding: 17,
    borderRadius: 10,
    alignItems: "center",
    marginBottom: 12,
  },

  botonRestablecer: {
    backgroundColor: "#334155",
    padding: 15,
    borderRadius: 10,
    alignItems: "center",
  },

  pie: {
    textAlign: "center",
    fontSize: 12,
    color: "#94A3B8",
    marginTop: 8,
  },
});
