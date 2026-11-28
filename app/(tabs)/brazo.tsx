import Slider from "@react-native-community/slider";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  KeyboardAvoidingView,
  Platform,
} from "react-native";

import Joystick, { type JoystickValue } from "@/components/Joystick";
import {
  guardarProgramaPulsos,
  type MovimientoPulso,
} from "@/database/database";

import {
  deshabilitarBrazo,
  detenerBrazo,
  habilitarBrazo,
  latidoBrazo,
  moverServo,
  moverElevacion,
  obtenerEstado,
  paradaEmergencia,
  posicionarServo,
  type EstadoRobot,
  type Pulsos,
} from "../../services/robot";

type Servo = keyof Pulsos;

const CENTRO: JoystickValue = { x: 0, y: 0 };
const INTERVALO_MS = 50;
const LIMITES: Record<Servo, [number, number]> = {
  base: [500, 2500],
  hombro: [1040, 1960],
  codo: [1040, 1960],
  pinza: [600, 1960],
};

const SERVOS: { id: Servo; nombre: string }[] = [
  { id: "base", nombre: "Base" },
  { id: "hombro", nombre: "Hombro" },
  { id: "codo", nombre: "Codo" },
  { id: "pinza", nombre: "Pinza" },
];

export default function BrazoScreen() {
  const { width } = useWindowDimensions();
  const joystickSize = Math.min(150, Math.max(90, (width - 76) / 2));
  const [estado, setEstado] = useState<EstadoRobot | null>(null);
  const [mensaje, setMensaje] = useState("Consultando ESP32...");
  const [inicial, setInicial] = useState({
    base: "",
    hombro: "",
    codo: "",
    pinza: "",
  });
  const [velocidad, setVelocidad] = useState(50);
  const [grabando, setGrabando] = useState(false);
  const [movimientos, setMovimientos] = useState<MovimientoPulso[]>([]);
  const [nombrePrograma, setNombrePrograma] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const guardandoRef = useRef(false);
  const pulsosRef = useRef<Pulsos | null>(null);
  const [finalizando, setFinalizando] = useState(false);
  const finalizandoRef = useRef(false);
  const estadoRef = useRef<EstadoRobot | null>(null);
  const joystickIzquierdo = useRef<JoystickValue>({ ...CENTRO });
  const joystickDerecho = useRef<JoystickValue>({ ...CENTRO });
  const velocidadRef = useRef(50);
  const grabandoRef = useRef(false);
  const inicioGrabacion = useRef(0);
  const activo = useRef(false);
  const bloqueado = useRef(true);
  const pendiente = useRef<Promise<void> | null>(null);
  const generacion = useRef(0);
  const indice = useRef(0);
  const ultimoSondeo = useRef(0);
  const stopPendiente = useRef(false);
  const [edicion, setEdicion] = useState<Record<Servo, string> | null>(null);
  const edicionRef = useRef<Record<Servo, string> | null>(null);
  const [posicionando, setPosicionando] = useState(false);
  const posicionandoRef = useRef(false);
  const limpiarEdicion = useCallback(() => {
    edicionRef.current = null;
    setEdicion(null);
  }, []);

  const detenerMandos = useCallback(() => {
    joystickIzquierdo.current = { ...CENTRO };
    joystickDerecho.current = { ...CENTRO };
    stopPendiente.current = true;
  }, []);

  const aplicar = useCallback(
    (e: EstadoRobot) => {
      estadoRef.current = e;
      setEstado(e);
      setMensaje(
        e.emergencia ? "Emergencia activa" : "Comunicación establecida",
      );
      const anterior = pulsosRef.current;
      const n = { ...e.pulsos };
      pulsosRef.current = n;
      if (grabandoRef.current) {
        if (e.emergencia || !e.servosHabilitados) {
          grabandoRef.current = false;
          setGrabando(false);
          setMovimientos([]);
        } else if (
          !anterior ||
          SERVOS.some(({ id }) => n[id] !== anterior[id])
        ) {
          const tiempo_ms = Math.round(
            performance.now() - inicioGrabacion.current,
          );
          setMovimientos((prev) => [...prev, { tiempo_ms, pulsos: n }]);
        }
      }
      if (e.emergencia || !e.servosHabilitados) detenerMandos();
    },
    [detenerMandos],
  );

  const fallo = useCallback(() => {
    detenerMandos();
    bloqueado.current = true;
    estadoRef.current = null;
    setEstado(null);
    setMensaje(
      "Conexión perdida. Parada no confirmada. Pulsa Actualizar estado.",
    );
    if (grabandoRef.current) {
      grabandoRef.current = false;
      setGrabando(false);
      setMovimientos([]);
    }
  }, [detenerMandos]);

  const ejecutar = useCallback(
    (accion: () => Promise<EstadoRobot>) => {
      if (pendiente.current) return;
      const g = generacion.current;
      setOcupado(true);
      pendiente.current = (async () => {
        try {
          const e = await accion();
          if (g === generacion.current) aplicar(e);
        } catch {
          if (g === generacion.current) fallo();
        } finally {
          pendiente.current = null;
          setOcupado(false);
        }
      })();
    },
    [aplicar, fallo],
  );

  const parar = useCallback(async () => {
    detenerMandos();
    limpiarEdicion();
    const g = ++generacion.current;
    if (pendiente.current) await pendiente.current;
    if (g !== generacion.current) return;
    stopPendiente.current = false;
    ejecutar(detenerBrazo);
  }, [detenerMandos, ejecutar, limpiarEdicion]);

  const actualizar = useCallback(() => {
    if (pendiente.current || posicionandoRef.current) return;
    limpiarEdicion();
    detenerMandos();
    bloqueado.current = false;
    ejecutar(detenerBrazo);
  }, [detenerMandos, ejecutar, limpiarEdicion]);

  useFocusEffect(
    useCallback(() => {
      activo.current = AppState.currentState === "active";
      bloqueado.current = false;
      void parar();
      const timer = setInterval(() => {
        if (
          !activo.current ||
          bloqueado.current ||
          pendiente.current ||
          finalizandoRef.current ||
          posicionandoRef.current ||
          edicionRef.current !== null
        )
          return;
        const e = estadoRef.current;
        const l = joystickIzquierdo.current,
          r = joystickDerecho.current;
        const valores = [l.x, l.y, r.x];
        if (stopPendiente.current) {
          stopPendiente.current = false;
          if (e?.servosHabilitados) ejecutar(detenerBrazo);
          return;
        }
        if (e?.servosHabilitados && !e.emergencia) {
          for (let k = 0; k < 3; k++) {
            const i = (indice.current + k) % 3;
            const v = valores[i];

            if (Math.abs(v) < 0.12) continue;

            indice.current = (i + 1) % 3;

            const delta =
              Math.sign(v) *
              Math.max(
                1,
                Math.round((Math.abs(v) * 20 * velocidadRef.current) / 100),
              );

            if (i === 0) {
              ejecutar(() => moverServo("base", delta));
            } else if (i === 1) {
              ejecutar(() => moverElevacion(delta));
            } else if (i === 2) {
              ejecutar(() => moverServo("pinza", delta));
            }

            return;
          }
        }

        if (
          Date.now() - ultimoSondeo.current >=
          (grabandoRef.current ? 100 : 500)
        ) {
          ultimoSondeo.current = Date.now();
          ejecutar(obtenerEstado);
        }
      }, INTERVALO_MS);
      const sub = AppState.addEventListener("change", (s) => {
        activo.current = s === "active";
        bloqueado.current = !activo.current;
        void parar();
      });
      return () => {
        activo.current = false;
        bloqueado.current = true;
        clearInterval(timer);
        sub.remove();
        if (grabandoRef.current) {
          grabandoRef.current = false;
          setGrabando(false);
          setMovimientos([]);
        }
        void parar();
      };
    }, [ejecutar, parar]),
  );

  const cambiarVelocidad = (v: number) => {
    velocidadRef.current = v;
    setVelocidad(v);
  };
  const habilitar = () => {
    const p = {} as Pulsos;
    for (const { id } of SERVOS) {
      const v = Number(inicial[id]);
      if (
        !/^\d+$/.test(inicial[id]) ||
        !Number.isInteger(v) ||
        v < LIMITES[id][0] ||
        v > LIMITES[id][1]
      ) {
        Alert.alert(
          "Pulso inválido",
          `${id}: ${LIMITES[id][0]}–${LIMITES[id][1]} µs`,
        );
        return;
      }
      p[id] = v;
    }
    Alert.alert(
      "Habilitar brazo",
      "Confirma que los cuatro pulsos corresponden a la postura física actual comprobada. Sostén el brazo y mantén accesible el interruptor.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Habilitar",
          onPress: () => {
            if (!activo.current || pendiente.current) return;
            detenerMandos();
            bloqueado.current = false;
            ejecutar(() => habilitarBrazo(p));
          },
        },
      ],
    );
  };
  const emergencia = async () => {
    limpiarEdicion();
    detenerMandos();
    bloqueado.current = true;
    ++generacion.current;
    try {
      aplicar(await paradaEmergencia());
    } catch {
      fallo();
      Alert.alert(
        "Parada no confirmada",
        "Usa el interruptor físico si es necesario; sostén el brazo antes de cortar energía.",
      );
    }
  };
  const deshabilitar = () =>
    Alert.alert("Deshabilitar", "Sostén el brazo: perderá torque.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Deshabilitar",
        onPress: async () => {
          detenerMandos();
          bloqueado.current = true;
          ++generacion.current;
          if (pendiente.current) await pendiente.current;
          ejecutar(deshabilitarBrazo);
        },
      },
    ]);
  const moverJoystick = (lado: "izq" | "der", v: JoystickValue) => {
    if (
      !activo.current ||
      bloqueado.current ||
      finalizandoRef.current ||
      posicionandoRef.current ||
      edicionRef.current !== null ||
      !estadoRef.current?.servosHabilitados ||
      estadoRef.current.emergencia
    )
      return;
    const ref = lado === "izq" ? joystickIzquierdo : joystickDerecho;

    const anterior = ref.current;

    const nuevo = {
      x: v.x,
      y: lado === "izq" ? v.y : 0,
    };

    ref.current = nuevo;

    if (
      (Math.abs(anterior.x) >= 0.12 && Math.abs(nuevo.x) < 0.12) ||
      (Math.abs(anterior.y) >= 0.12 && Math.abs(nuevo.y) < 0.12)
    ) {
      stopPendiente.current = true;
    }
  };

  const editarPulso = (id: Servo, valor?: string) => {
    const e = estadoRef.current;
    if (
      !activo.current ||
      bloqueado.current ||
      !e?.servosHabilitados ||
      e.emergencia ||
      grabandoRef.current ||
      finalizandoRef.current ||
      posicionandoRef.current
    )
      return;
    const actual = edicionRef.current ?? {
      base: String(e.pulsos.base),
      hombro: String(e.pulsos.hombro),
      codo: String(e.pulsos.codo),
      pinza: String(e.pulsos.pinza),
    };
    const siguiente =
      valor === undefined
        ? actual
        : { ...actual, [id]: valor.replace(/[^0-9]/g, "") };
    detenerMandos();
    edicionRef.current = siguiente;
    setEdicion(siguiente);
    // Stop any outstanding joystick target before editing.
    if (!pendiente.current) ejecutar(detenerBrazo);
  };

  const aplicarPosicion = async () => {
    const borrador = edicionRef.current;
    if (
      !borrador ||
      posicionandoRef.current ||
      !activo.current ||
      bloqueado.current ||
      grabandoRef.current ||
      finalizandoRef.current
    )
      return;
    const destino = {} as Pulsos;
    for (const { id, nombre } of SERVOS) {
      const n = Number(borrador[id]);
      if (
        !/^\d+$/.test(borrador[id]) ||
        !Number.isInteger(n) ||
        n < LIMITES[id][0] ||
        n > LIMITES[id][1]
      ) {
        Alert.alert(
          "Pulso inválido",
          `${nombre}: ${LIMITES[id][0]}–${LIMITES[id][1]} µs`,
        );
        return;
      }
      destino[id] = n;
    }
    posicionandoRef.current = true;
    setPosicionando(true);
    limpiarEdicion();
    detenerMandos();
    const g = ++generacion.current;
    const vigente = () =>
      g === generacion.current && activo.current && !bloqueado.current;
    const comprobar = (e: EstadoRobot) => {
      if (
        !vigente() ||
        e.emergencia ||
        !e.servosHabilitados ||
        e.direccion !== "stop"
      )
        throw new Error("Movimiento cancelado o robot no disponible");
      aplicar(e);
    };
    const porcentaje = velocidadRef.current;
    if (pendiente.current) await pendiente.current;
    if (!vigente()) {
      posicionandoRef.current = false;
      setPosicionando(false);
      return;
    }
    setOcupado(true);
    pendiente.current = (async () => {
      try {
        let e = await detenerBrazo();
        comprobar(e);
        stopPendiente.current = false;
        // Validate both joint orders against the same provisional firmware table.
        const h = [1040, 1260, 1500, 1760, 1960];
        const lo = [1560, 1380, 1040, 1040, 1040];
        const hi = [1960, 1960, 1760, 1800, 1660];
        const valida = (a: number, b: number) => {
          for (let j = 0; j < 4; j++)
            if (a >= h[j] && a <= h[j + 1]) {
              const d = h[j + 1] - h[j],
                x = a - h[j];
              return (
                b >= Math.ceil((lo[j] * (d - x) + lo[j + 1] * x) / d) &&
                b <= Math.floor((hi[j] * (d - x) + hi[j + 1] * x) / d)
              );
            }
          return false;
        };
        const tramo = (a: Pulsos, orden: Servo[]) => {
          const p = { ...a };
          for (const id of orden) {
            for (
              let v = Math.min(p[id], destino[id]);
              v <= Math.max(p[id], destino[id]);
              v++
            ) {
              if (
                !valida(
                  id === "hombro" ? v : p.hombro,
                  id === "codo" ? v : p.codo,
                )
              )
                return false;
            }
            p[id] = destino[id];
          }
          return true;
        };
        const hc: Servo[] = ["hombro", "codo"],
          ch: Servo[] = ["codo", "hombro"];
        const articulaciones = tramo(e.pulsos, hc)
          ? hc
          : tramo(e.pulsos, ch)
            ? ch
            : null;
        if (!articulaciones)
          throw new Error(
            "Trayectoria no permitida. Usa una posición intermedia con los joysticks.",
          );
        const orden: Servo[] = ["base", ...articulaciones, "pinza"];
        for (const id of orden) {
          if (!vigente()) return;
          if (e.pulsos[id] === destino[id]) continue;
          e = await posicionarServo(id, destino[id], porcentaje);
          comprobar(e);
          const inicio = Date.now();
          let ultimoCambio = inicio,
            anterior = e.pulsos[id];
          while (e.pulsos[id] !== destino[id]) {
            await new Promise<void>((resolve) => setTimeout(resolve, 100));
            if (!vigente()) return;
            e = await latidoBrazo();
            comprobar(e);
            if (e.pulsos[id] !== anterior) {
              anterior = e.pulsos[id];
              ultimoCambio = Date.now();
            }
            if (Date.now() - ultimoCambio > 1200 || Date.now() - inicio > 20000)
              throw new Error("El servo no alcanzó el pulso solicitado");
          }
        }
        if (vigente()) setMensaje("Posición solicitada alcanzada (pulsos)");
      } catch (error) {
        if (vigente()) {
          try {
            aplicar(await detenerBrazo());
          } catch {
            fallo();
          }
          if (vigente())
            Alert.alert(
              "Posicionamiento detenido",
              error instanceof Error ? error.message : "Error de comunicación",
            );
        }
      } finally {
        pendiente.current = null;
        posicionandoRef.current = false;
        setPosicionando(false);
        setOcupado(false);
      }
    })();
  };

  const iniciarGrabacion = async () => {
    if (
      guardandoRef.current ||
      grabandoRef.current ||
      posicionandoRef.current ||
      edicionRef.current !== null ||
      finalizandoRef.current ||
      !estadoRef.current?.servosHabilitados ||
      bloqueado.current ||
      estadoRef.current.emergencia
    )
      return;
    finalizandoRef.current = true;
    setFinalizando(true);
    detenerMandos();
    const g = ++generacion.current;
    try {
      if (pendiente.current) await pendiente.current;
      if (g !== generacion.current || !activo.current) return;
      const e = await detenerBrazo();
      if (g !== generacion.current || !activo.current) return;
      aplicar(e);
      if (!e.servosHabilitados || e.emergencia) return;
      stopPendiente.current = false;
      setNombrePrograma("");
      inicioGrabacion.current = performance.now();
      setMovimientos([{ tiempo_ms: 0, pulsos: { ...e.pulsos } }]);
      grabandoRef.current = true;
      setGrabando(true);
    } catch {
      if (g === generacion.current) fallo();
    } finally {
      finalizandoRef.current = false;
      setFinalizando(false);
    }
  };

  const detenerGrabacion = async () => {
    if (!grabandoRef.current || finalizandoRef.current) return;
    finalizandoRef.current = true;
    setFinalizando(true);
    detenerMandos();
    const g = ++generacion.current;
    try {
      if (pendiente.current) await pendiente.current;
      if (g !== generacion.current || !activo.current) return;
      const e = await detenerBrazo();
      if (g !== generacion.current || !activo.current) return;
      aplicar(e);
      if (!grabandoRef.current || e.emergencia || !e.servosHabilitados) return;
      grabandoRef.current = false;
      setGrabando(false);
      stopPendiente.current = false;
      const tiempo_ms = Math.max(
        1,
        Math.round(performance.now() - inicioGrabacion.current),
      );
      setMovimientos((prev) => [
        ...prev,
        { tiempo_ms, pulsos: { ...e.pulsos } },
      ]);
    } catch {
      if (g === generacion.current) fallo();
    } finally {
      finalizandoRef.current = false;
      setFinalizando(false);
    }
  };

  const guardarGrabacion = async () => {
    if (guardandoRef.current || grabandoRef.current) return;

    const nombre = nombrePrograma.trim();

    if (!nombre) {
      Alert.alert("Nombre requerido", "Ingresa un nombre para el programa.");
      return;
    }

    if (movimientos.length < 2) {
      Alert.alert("Grabación inválida", "No existen suficientes registros.");
      return;
    }

    guardandoRef.current = true;
    setGuardando(true);

    try {
      const id = await guardarProgramaPulsos(nombre, movimientos);

      console.log("Programa guardado. ID:", id);

      setMovimientos([]);
      setNombrePrograma("");

      Alert.alert("Programa guardado", `"${nombre}" se guardó correctamente.`);
    } catch (error) {
      console.error("Error al guardar:", error);

      Alert.alert(
        "Error",
        "No se pudo guardar el programa. Intenta nuevamente.",
      );
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  };

  const descartarGrabacion = () => {
    if (guardandoRef.current) return;

    Alert.alert(
      "Descartar grabación",
      "Los movimientos grabados se perderán.",
      [
        {
          text: "Cancelar",
          style: "cancel",
        },
        {
          text: "Descartar",
          style: "destructive",
          onPress: () => {
            if (guardandoRef.current) return;

            setMovimientos([]);
            setNombrePrograma("");
          },
        },
      ],
    );
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        scrollEnabled={true}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Control del brazo</Text>

            <Text style={styles.subtitle}>4 servomotores MG90S</Text>
          </View>

          <View
            style={[
              styles.connectionBadge,
              estado?.conectado && { backgroundColor: "#DCFCE7" },
            ]}
          >
            <Text
              style={[
                styles.connectionText,
                estado?.conectado && { color: "#15803D" },
              ]}
            >
              {estado?.conectado ? "Conectado" : "Desconectado"}
            </Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.subtitle}>{mensaje}</Text>
          <Pressable
            style={styles.homeButton}
            onPress={actualizar}
            disabled={ocupado}
          >
            <Text style={styles.homeText}>Actualizar estado</Text>
          </Pressable>
          {estado && !estado.servosHabilitados && !estado.emergencia && (
            <View style={{ gap: 8, marginTop: 10 }}>
              <Text style={styles.cardTitle}>
                Pulsos iniciales comprobados (µs)
              </Text>
              {SERVOS.map(({ id, nombre }) => (
                <View key={id}>
                  <Text style={styles.subtitle}>{nombre}</Text>
                  <TextInput
                    style={styles.nameInput}
                    keyboardType="number-pad"
                    value={inicial[id]}
                    onChangeText={(v) =>
                      setInicial((prev) => ({ ...prev, [id]: v }))
                    }
                  />
                </View>
              ))}
              <Pressable
                style={styles.actionButton}
                onPress={habilitar}
                disabled={ocupado || !estado.pcaDisponible}
              >
                <Text style={styles.buttonText}>Habilitar brazo</Text>
              </Pressable>
            </View>
          )}
          <Pressable
            style={[
              styles.recordButtonActive,
              {
                padding: 14,
                borderRadius: 12,
                marginTop: 10,
                alignItems: "center",
              },
            ]}
            onPress={emergencia}
          >
            <Text style={styles.buttonText}>PARADA DE EMERGENCIA</Text>
          </Pressable>
          {estado?.servosHabilitados && (
            <Pressable style={styles.homeButton} onPress={deshabilitar}>
              <Text style={styles.homeText}>Deshabilitar servos</Text>
            </Pressable>
          )}
        </View>
        {/* Indicadores de pulsos */}
        <View style={styles.angleGrid}>
          {SERVOS.map((servo) => (
            <View key={servo.id} style={styles.angleCard}>
              <Text style={styles.angleLabel}>{servo.nombre} (µs)</Text>

              <TextInput
                style={[
                  styles.angleValue,
                  { textAlign: "center", width: "100%", padding: 0 },
                ]}
                keyboardType="number-pad"
                maxLength={4}
                selectTextOnFocus
                editable={true}
                value={
                  edicion?.[servo.id] ??
                  (estado?.servosHabilitados
                    ? String(estado.pulsos[servo.id])
                    : "—")
                }
                onFocus={() => editarPulso(servo.id)}
                onChangeText={(v) => editarPulso(servo.id, v)}
              />
            </View>
          ))}
        </View>

        <View style={styles.buttonRow}>
          <Pressable
            style={[
              styles.actionButton,
              (!edicion || posicionando) && styles.disabledButton,
            ]}
            disabled={!edicion || posicionando || grabando || finalizando}
            onPress={() => void aplicarPosicion()}
          >
            <Text style={styles.buttonText}>
              {posicionando ? "Posicionando..." : "Aplicar posición"}
            </Text>
          </Pressable>
          {(edicion || posicionando) && (
            <Pressable style={styles.homeButton} onPress={() => void parar()}>
              <Text style={styles.homeText}>Cancelar</Text>
            </Pressable>
          )}
        </View>

        {/* Velocidad */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Velocidad de movimiento</Text>

            <Text style={styles.speedValue}>{velocidad}%</Text>
          </View>

          <Slider
            style={styles.slider}
            minimumValue={10}
            maximumValue={100}
            step={5}
            value={velocidad}
            onValueChange={cambiarVelocidad}
            disabled={posicionando}
            minimumTrackTintColor="#0284C7"
            maximumTrackTintColor="#CBD5E1"
            thumbTintColor="#0284C7"
          />
        </View>

        {/* Joysticks */}
        <View style={styles.card}>
          <View style={styles.joystickRow}>
            <View style={styles.joystickColumn}>
              <Text style={styles.axisLabel}>↑ Hombro</Text>

              <Joystick
                size={joystickSize}
                label="Izquierdo"
                onMove={(valor) => {
                  moverJoystick("izq", valor);
                }}
              />

              <Text style={styles.axisLabel}>↓ Hombro</Text>

              <Text style={styles.axisHorizontal}>← Base →</Text>
            </View>

            <View style={styles.joystickColumn}>
              <Text style={styles.axisLabel}>↑ Codo</Text>

              <Joystick
                size={joystickSize}
                label="Derecho"
                onMove={(valor) => {
                  moverJoystick("der", valor);
                }}
              />

              <Text style={styles.axisLabel}>↓ Codo</Text>

              <Text style={styles.axisHorizontal}>← Pinza →</Text>
            </View>
          </View>
        </View>

        <Text style={styles.subtitle}>
          Límites calibrados provisionales: usa los joysticks con movimientos
          cortos. Los límites de pulso no evitan colisiones.
        </Text>

        {/* Grabación */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Grabación de movimientos</Text>

            <View
              style={[styles.recordBadge, grabando && styles.recordBadgeActive]}
            >
              <Text
                style={[
                  styles.recordBadgeText,
                  grabando && styles.recordTextActive,
                ]}
              >
                {grabando ? "● REC" : "Inactiva"}
              </Text>
            </View>
          </View>

          <View style={styles.recordInfo}>
            <Text style={styles.subtitle}>Registros capturados</Text>

            <Text style={styles.count}>{movimientos.length}</Text>
          </View>

          {(grabando || movimientos.length === 0) && (
            <Pressable
              style={[
                styles.recordButton,
                grabando && styles.recordButtonActive,
              ]}
              onPress={grabando ? detenerGrabacion : iniciarGrabacion}
              disabled={
                finalizando ||
                posicionando ||
                edicion !== null ||
                (!grabando && (!estado?.servosHabilitados || estado.emergencia))
              }
            >
              <Text style={styles.buttonText}>
                {finalizando
                  ? "Procesando..."
                  : grabando
                    ? "■ Detener grabación"
                    : "● Iniciar grabación"}
              </Text>
            </Pressable>
          )}

          {!grabando && movimientos.length > 0 && (
            <View style={styles.finishedContainer}>
              <Text style={styles.finishedText}>Grabación finalizada</Text>

              <View style={styles.summaryRow}>
                <View style={styles.summaryCard}>
                  <Text style={styles.subtitle}>Duración</Text>

                  <Text style={styles.summaryValue}>
                    {(
                      movimientos[movimientos.length - 1].tiempo_ms / 1000
                    ).toFixed(2)}{" "}
                    s
                  </Text>
                </View>

                <View style={styles.summaryCard}>
                  <Text style={styles.subtitle}>Registros</Text>

                  <Text style={styles.summaryValue}>{movimientos.length}</Text>
                </View>
              </View>

              <Text style={styles.inputLabel}>Nombre del programa</Text>

              <TextInput
                style={styles.nameInput}
                placeholder="Ej. Recoger pieza 01"
                placeholderTextColor="#94A3B8"
                value={nombrePrograma}
                onChangeText={setNombrePrograma}
                editable={!guardando}
                maxLength={60}
                autoCapitalize="sentences"
              />

              <Pressable
                style={[styles.saveButton, guardando && styles.disabledButton]}
                onPress={guardarGrabacion}
                disabled={guardando}
              >
                <Text style={styles.buttonText}>
                  {guardando ? "Guardando..." : "Guardar programa"}
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.discardButton,
                  guardando && styles.disabledButton,
                ]}
                onPress={descartarGrabacion}
                disabled={guardando}
              >
                <Text style={styles.discardText}>Descartar grabación</Text>
              </Pressable>
            </View>
          )}
        </View>

        <Text style={styles.footer}>
          Control físico · ESP32 · Grabación y reproducción en µs
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F1F5F9",
  },
  content: {
    padding: 12,
    gap: 12,
    paddingBottom: 40,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#0F172A",
  },
  subtitle: {
    fontSize: 12,
    color: "#64748B",
  },
  connectionBadge: {
    backgroundColor: "#FEE2E2",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  connectionText: {
    color: "#B91C1C",
    fontSize: 11,
    fontWeight: "600",
  },
  angleGrid: {
    flexDirection: "row",
    gap: 8,
  },
  angleCard: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    elevation: 2,
  },
  angleLabel: {
    fontSize: 11,
    color: "#64748B",
  },
  angleValue: {
    fontSize: 23,
    fontWeight: "bold",
    color: "#0284C7",
    marginTop: 4,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 12,
    elevation: 2,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: "#0F172A",
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  speedValue: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#0284C7",
  },
  slider: {
    width: "100%",
    height: 36,
  },
  joystickRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    gap: 8,
  },
  joystickColumn: {
    flex: 1,
    alignItems: "center",
    gap: 6,
  },
  axisLabel: {
    fontSize: 11,
    color: "#64748B",
  },
  axisHorizontal: {
    fontSize: 13,
    color: "#0284C7",
    fontWeight: "600",
  },
  buttonRow: {
    flexDirection: "row",
    gap: 10,
  },
  actionButton: {
    flex: 1,
    backgroundColor: "#0F172A",
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "bold",
  },
  homeButton: {
    borderWidth: 1,
    borderColor: "#0284C7",
    padding: 12,
    borderRadius: 12,
    alignItems: "center",
  },
  homeText: {
    color: "#0284C7",
    fontWeight: "600",
  },
  recordBadge: {
    backgroundColor: "#E2E8F0",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  recordBadgeActive: {
    backgroundColor: "#FEE2E2",
  },
  recordBadgeText: {
    fontSize: 11,
    color: "#64748B",
    fontWeight: "600",
  },
  recordTextActive: {
    color: "#DC2626",
  },
  recordInfo: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginVertical: 12,
  },
  count: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#0F172A",
  },
  recordButton: {
    backgroundColor: "#0284C7",
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  recordButtonActive: {
    backgroundColor: "#DC2626",
  },
  finishedContainer: {
    marginTop: 12,
    gap: 8,
  },
  finishedText: {
    color: "#15803D",
    fontWeight: "600",
  },
  discardButton: {
    borderWidth: 1,
    borderColor: "#DC2626",
    borderRadius: 10,
    padding: 10,
    alignItems: "center",
  },
  discardText: {
    color: "#DC2626",
    fontWeight: "600",
  },
  footer: {
    textAlign: "center",
    fontSize: 11,
    color: "#94A3B8",
  },

  summaryRow: {
    flexDirection: "row",
    gap: 10,
    marginVertical: 4,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: "#F1F5F9",
    borderRadius: 12,
    padding: 12,
    alignItems: "center",
  },
  summaryValue: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#0284C7",
    marginTop: 4,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#0F172A",
    marginTop: 4,
  },
  nameInput: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: "#0F172A",
  },
  saveButton: {
    backgroundColor: "#0284C7",
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  disabledButton: {
    opacity: 0.5,
  },
});
