#include <WiFi.h>
#include <WebServer.h>
#include <Wire.h>
#include <Adafruit_PWMServoDriver.h>

// ========================================
// CONFIGURACION WIFI
// ========================================

const char* ssid = "RoboArm-Control";
const char* password = "RoboArm123";

WebServer server(80);

// ========================================
// PINES L298N
// ========================================

const int IN1 = 16;
const int IN2 = 17;
const int IN3 = 18;
const int IN4 = 19;

const int ENA = 27;
const int ENB = 32;

// ========================================
// PINES PCA9685
// ========================================

const int SDA_PIN = 13;
const int SCL_PIN = 22;
const int OE = 23;

Adafruit_PWMServoDriver pca(0x40);

// ========================================
// LUCES
// ========================================

const int LED_IZQUIERDA = 25;
const int LED_DERECHA = 26;
const int LED_REVERSA = 33;

// ========================================
// CONFIGURACION PWM MOTORES
// ========================================

const int PWM_FREQ = 1000;
const int PWM_RES = 8;

// Limite provisional de velocidad
const int VELOCIDAD_MAX = 50;

// ========================================
// CONFIGURACION SERVOMOTORES
// ========================================

const int NUM_SERVOS = 4;

const char* nombres[] = {
  "base",
  "hombro",
  "codo",
  "pinza"
};

const int canales[] = {
  0, 1, 2, 3
};

// Limites provisionales medidos; pendientes de validacion conjunta.

int pulsoMin[] = {
  500, 1040, 1040, 600
};

int pulsoMax[] = {
  2500, 1960, 1960, 1960
};

// Referencia de montaje comprobada.
// NO se aplican automaticamente al arrancar.

int pulsoActual[] = {
  1500, 1500, 1500, 1500
};

int pulsoObjetivo[] = {
  1500, 1500, 1500, 1500
};

const int PASO_SERVO = 40;
const int INTERVALO_SERVO = 20;
const int MAX_INCREMENTO = 30;
int velocidadPosicion = 50;
bool posicionamientoManual = false;

bool servosHabilitados = false;
bool pcaDisponible = false;

unsigned long ultimoServo = 0;

// ========================================
// VARIABLES GENERALES
// ========================================

String direccion = "stop";

int velocidad = 0;

bool emergencia = false;
bool estadoParpadeo = false;

unsigned long ultimoParpadeo = 0;
unsigned long ultimoComandoMotor = 0;
unsigned long ultimoComandoBrazo = 0;

const unsigned long TIMEOUT_MOTOR = 700;
const unsigned long TIMEOUT_BRAZO = 1000;

const unsigned long INTERVALO_LUCES = 500;

// ========================================
// CONTROL DE MOTORES
// ========================================

void motorIzquierdo(int potencia) {

  potencia = constrain(-potencia, -255, 255);

  ledcWrite(ENA, 0);

  if (potencia > 0) {
    digitalWrite(IN1, HIGH);
    digitalWrite(IN2, LOW);
  } else if (potencia < 0) {
    digitalWrite(IN1, LOW);
    digitalWrite(IN2, HIGH);
  } else {
    digitalWrite(IN1, LOW);
    digitalWrite(IN2, LOW);
  }

  ledcWrite(ENA, abs(potencia));
}

void motorDerecho(int potencia) {

  potencia = constrain(potencia, -255, 255);

  ledcWrite(ENB, 0);

  if (potencia > 0) {
    digitalWrite(IN3, HIGH);
    digitalWrite(IN4, LOW);
  } else if (potencia < 0) {
    digitalWrite(IN3, LOW);
    digitalWrite(IN4, HIGH);
  } else {
    digitalWrite(IN3, LOW);
    digitalWrite(IN4, LOW);
  }

  ledcWrite(ENB, abs(potencia));
}

// ========================================
// DETENER VEHICULO
// ========================================

void detenerVehiculo() {

  motorIzquierdo(0);
  motorDerecho(0);

  direccion = "stop";
  velocidad = 0;

  digitalWrite(LED_IZQUIERDA, LOW);
  digitalWrite(LED_DERECHA, LOW);
  digitalWrite(LED_REVERSA, LOW);
}

// ========================================
// MOVIMIENTO DEL VEHICULO
// ========================================

void moverVehiculo(String movimiento, int porcentaje) {

  if (emergencia) {
    detenerVehiculo();
    return;
  }

  porcentaje = constrain(
    porcentaje, 0, VELOCIDAD_MAX);

  int pwm = map(porcentaje, 0, 100, 0, 255);

  if (direccion != movimiento) {
    detenerVehiculo();
    estadoParpadeo = true;
    ultimoParpadeo = millis();
  }

  direccion = movimiento;
  velocidad = porcentaje;

  if (movimiento == "forward") {

    motorIzquierdo(pwm);
    motorDerecho(pwm);
  } else if (movimiento == "backward") {

    motorIzquierdo(-pwm);
    motorDerecho(-pwm);
  } else if (movimiento == "left") {

    motorIzquierdo(-pwm);
    motorDerecho(pwm);
  } else if (movimiento == "right") {

    motorIzquierdo(pwm);
    motorDerecho(-pwm);
  } else {

    detenerVehiculo();
  }

  ultimoComandoMotor = millis();
}

// ========================================
// LUCES AUTOMATICAS
// ========================================

void actualizarLuces() {

  if (millis() - ultimoParpadeo >= INTERVALO_LUCES) {

    ultimoParpadeo = millis();
    estadoParpadeo = !estadoParpadeo;
  }

  digitalWrite(
    LED_IZQUIERDA,
    direccion == "left" && estadoParpadeo);

  digitalWrite(
    LED_DERECHA,
    direccion == "right" && estadoParpadeo);

  digitalWrite(
    LED_REVERSA,
    direccion == "backward");
}

// ========================================
// CONTROL PROGRESIVO DE SERVOS
// ========================================

// Interpolacion provisional: redondeo hacia el interior del rango.
const int tablaH[] = { 1040, 1260, 1500, 1760, 1960 };
const int tablaMinC[] = { 1560, 1380, 1040, 1040, 1040 };
const int tablaMaxC[] = { 1960, 1960, 1760, 1800, 1660 };

bool parejaValida(int h, int c) {
  if (h < tablaH[0] || h > tablaH[4]) return false;
  for (int j = 0; j < 4; j++) {
    if (h <= tablaH[j + 1]) {
      long d = tablaH[j + 1] - tablaH[j];
      long x = h - tablaH[j];
      long lo = tablaMinC[j] * (d - x) + tablaMinC[j + 1] * x;
      long hi = tablaMaxC[j] * (d - x) + tablaMaxC[j + 1] * x;
      return c >= (lo + d - 1) / d && c <= hi / d;
    }
  }
  return false;
}

// Comprueba cada microsegundo de la trayectoria de una articulacion.
bool trayectoriaValida(int indice, int destino) {
  if (indice != 1 && indice != 2) return true;
  int origen = pulsoActual[indice];
  int paso = destino >= origen ? 1 : -1;
  for (int p = origen;; p += paso) {
    int h = indice == 1 ? p : pulsoActual[1];
    int c = indice == 2 ? p : pulsoActual[2];
    if (!parejaValida(h, c)) return false;
    if (p == destino) return true;
  }
}

bool trayectoriaCoordinadaValida(int h, int c, int incremento) {

  int sentido = incremento >= 0 ? 1 : -1;

  for (int i = 0; i <= abs(incremento); i++) {

    int nuevoH = h + i * sentido;
    int nuevoC = c - i * sentido;

    if (nuevoH < pulsoMin[1] || nuevoH > pulsoMax[1])
      return false;

    if (nuevoC < pulsoMin[2] || nuevoC > pulsoMax[2])
      return false;

    if (!parejaValida(nuevoH, nuevoC))
      return false;

    // Validar también el estado intermedio de escritura.
    if (i > 0 && !parejaValida(nuevoH, nuevoC + sentido))
      return false;
  }

  return true;
}

// Reproduccion local: memoria fija, transferencia por registros.
struct RegistroPrograma {
  uint32_t t;
  int p[4];
};
const int MAX_REGISTROS = 2000;
RegistroPrograma registros[MAX_REGISTROS];
int totalPrograma = 0, recibidos = 0, indicePrograma = 0;
uint32_t tiempoPrograma = 0, inicioPrograma = 0, ultimoLatido = 0;
String estadoPrograma = "vacio";
const uint32_t TIMEOUT_PROGRAMA = 1500;
bool programaActivo() {
  return estadoPrograma == "reproduciendo" || estadoPrograma == "pausado";
}
void cancelarPrograma() {
  posicionamientoManual = false;
  if (programaActivo()) estadoPrograma = "detenido";
  for (int i = 0; i < 4; i++) pulsoObjetivo[i] = pulsoActual[i];
}
// Comprueba el recorrido en el mismo orden de escritura del PCA.
bool validarTramo(const int* a, const int* b) {
  for (int i = 0; i < 4; i++)
    if (b[i] < pulsoMin[i] || b[i] > pulsoMax[i]) return false;
  for (int h = min(a[1], b[1]); h <= max(a[1], b[1]); h++)
    if (!parejaValida(h, a[2])) return false;
  for (int c = min(a[2], b[2]); c <= max(a[2], b[2]); c++)
    if (!parejaValida(b[1], c)) return false;
  return true;
}
void actualizarPrograma() {
  if (!programaActivo()) return;
  if (emergencia || !servosHabilitados || millis() - ultimoLatido > TIMEOUT_PROGRAMA) {
    cancelarPrograma();
    return;
  }
  if (estadoPrograma != "reproduciendo") return;
  tiempoPrograma = millis() - inicioPrograma;
  if (indicePrograma + 1 < totalPrograma && tiempoPrograma >= registros[indicePrograma + 1].t) {
    // No saltar registros ni acelerar para recuperar retrasos.
    if (tiempoPrograma - registros[indicePrograma + 1].t > 100) {
      cancelarPrograma();
      return;
    }
    const RegistroPrograma& r = registros[indicePrograma + 1];
    if (!validarTramo(pulsoActual, r.p)) {
      cancelarPrograma();
      return;
    }
    for (int i = 0; i < 4; i++) {
      if (pulsoActual[i] != r.p[i]) pca.writeMicroseconds(canales[i], r.p[i]);
      pulsoActual[i] = pulsoObjetivo[i] = r.p[i];
    }
    indicePrograma++;
  }
  if (indicePrograma == totalPrograma - 1) {
    tiempoPrograma = registros[indicePrograma].t;
    estadoPrograma = "finalizado";
  }
}

void actualizarServos() {

  if (programaActivo()) return;
  if (!servosHabilitados || emergencia) return;

  if (millis() - ultimoServo < INTERVALO_SERVO) return;

  ultimoServo = millis();

  int paso = PASO_SERVO;

  if (posicionamientoManual) {
    paso = max(1, PASO_SERVO * velocidadPosicion / 100);
  }

  int diferenciaH = pulsoObjetivo[1] - pulsoActual[1];
  int diferenciaC = pulsoObjetivo[2] - pulsoActual[2];

  if (!posicionamientoManual && diferenciaH != 0 && diferenciaH == -diferenciaC) {

    int incremento = constrain(diferenciaH, -paso, paso);

    int destino[4] = {
      pulsoActual[0],
      pulsoActual[1] + incremento,
      pulsoActual[2] - incremento,
      pulsoActual[3]
    };

    if (trayectoriaCoordinadaValida(
          pulsoActual[1], pulsoActual[2], incremento)
        && validarTramo(pulsoActual, destino)) {

      pca.writeMicroseconds(canales[1], destino[1]);
      pca.writeMicroseconds(canales[2], destino[2]);

      pulsoActual[1] = destino[1];
      pulsoActual[2] = destino[2];

    } else {

      pulsoObjetivo[1] = pulsoActual[1];
      pulsoObjetivo[2] = pulsoActual[2];
    }
  }


  for (int i = 0; i < NUM_SERVOS; i++) {

    int diferencia = pulsoObjetivo[i] - pulsoActual[i];

    if (diferencia == 0) continue;

    int siguiente = pulsoActual[i] + constrain(diferencia, -paso, paso);

    if (!trayectoriaValida(i, siguiente)) {
      pulsoObjetivo[i] = pulsoActual[i];
      continue;
    }

    pulsoActual[i] = siguiente;

    pca.writeMicroseconds(canales[i], siguiente);
  }

  bool movimientoPendiente = false;

  for (int i = 0; i < NUM_SERVOS; i++) {
    if (pulsoActual[i] != pulsoObjetivo[i]) {
      movimientoPendiente = true;
    }
  }

  if (!movimientoPendiente) {
    posicionamientoManual = false;
  }
}

// ========================================
// DETENER MOVIMIENTO DEL BRAZO
// Conserva la posicion y el torque.
// ========================================

void detenerBrazo() {
  posicionamientoManual = false;
  cancelarPrograma();

  for (int i = 0; i < NUM_SERVOS; i++) {

    pulsoObjetivo[i] = pulsoActual[i];
  }
}

// ========================================
// PARADA DE EMERGENCIA
// ========================================

void paradaEmergencia() {

  emergencia = true;

  detenerVehiculo();
  detenerBrazo();

  Serial.println("PARADA DE EMERGENCIA");
}

// ========================================
// WATCHDOG DE COMUNICACION
// ========================================

void verificarComunicacion() {

  unsigned long ahora = millis();

  if (direccion != "stop") {

    if (ahora - ultimoComandoMotor > TIMEOUT_MOTOR) {

      detenerVehiculo();
    }
  }

  if (servosHabilitados && !programaActivo()) {

    if (ahora - ultimoComandoBrazo > TIMEOUT_BRAZO) {

      detenerBrazo();
    }
  }
}

// ========================================
// VALIDAR ARGUMENTOS NUMERICOS
// ========================================

bool leerEntero(const char* nombre, int& valor) {

  if (!server.hasArg(nombre)) return false;

  String dato = server.arg(nombre);

  if (dato.length() == 0 || dato.length() > 6) {
    return false;
  }

  int inicio = dato[0] == '-' ? 1 : 0;

  if (inicio == dato.length()) return false;

  for (int i = inicio; i < dato.length(); i++) {

    if (!isDigit(dato[i])) return false;
  }

  valor = dato.toInt();

  return true;
}

// ========================================
// RESPUESTAS HTTP
// ========================================

void responder(int codigo, String mensaje) {

  server.send(
    codigo,
    "application/json",
    mensaje);
}

// ========================================
// ESTADO GENERAL
// ========================================

void enviarEstado() {

  String json = "{";

  json += "\"conectado\":true,";

  json += "\"emergencia\":";
  json += emergencia ? "true," : "false,";

  json += "\"servosHabilitados\":";
  json += servosHabilitados ? "true," : "false,";

  json += "\"pcaDisponible\":";
  json += pcaDisponible ? "true," : "false,";

  json += "\"direccion\":\"";
  json += direccion;
  json += "\",";

  json += "\"velocidad\":";
  json += String(velocidad);
  json += ",";

  json += "\"pulsos\":{";

  for (int i = 0; i < NUM_SERVOS; i++) {

    json += "\"";
    json += nombres[i];
    json += "\":";
    json += String(pulsoActual[i]);

    if (i < NUM_SERVOS - 1) json += ",";
  }

  json += "},\"programa\":{\"estado\":\"" + estadoPrograma + "\",";
  json += "\"total\":" + String(totalPrograma) + ",\"recibidos\":" + String(recibidos);
  json += ",\"indice\":" + String(indicePrograma) + ",\"tiempo_ms\":" + String(tiempoPrograma) + "}}";

  responder(200, json);
}

// ========================================
// CONFIGURACION DE RUTAS HTTP
// ========================================

void configurarServidor() {

  server.on("/", HTTP_GET, []() {
    server.send(
      200,
      "text/plain",
      "ROBOARM OPERATIVO");
  });

  server.on("/estado", HTTP_GET, enviarEstado);

  // --------------------------------------
  // VEHICULO
  // --------------------------------------

  server.on("/vehiculo", HTTP_POST, []() {
    if (programaActivo() && server.arg("direccion") != "stop") {
      responder(409, "{\"error\":\"Programa activo\"}");
      return;
    }

    if (emergencia) {

      responder(409, "{\"error\":\"Emergencia activa\"}");
      return;
    }

    String dir = server.arg("direccion");

    int vel;

    if (!leerEntero("velocidad", vel)) {

      responder(400, "{\"error\":\"Velocidad invalida\"}");
      return;
    }

    if (dir != "forward" && dir != "backward" && dir != "left" && dir != "right" && dir != "stop") {

      responder(400, "{\"error\":\"Direccion invalida\"}");
      return;
    }

    moverVehiculo(dir, vel);

    enviarEstado();
  });

  // --------------------------------------
  // HABILITAR BRAZO
  // Requiere indicar una posicion conocida
  // y fisicamente comprobada.
  // --------------------------------------

  server.on("/brazo/habilitar", HTTP_POST, []() {
    if (emergencia || !pcaDisponible) {

      responder(409, "{\"error\":\"Brazo no disponible\"}");
      return;
    }

    if (servosHabilitados) {

      responder(409, "{\"error\":\"Brazo ya habilitado\"}");
      return;
    }

    int inicial[NUM_SERVOS];

    for (int i = 0; i < NUM_SERVOS; i++) {

      if (!leerEntero(nombres[i], inicial[i])) {

        responder(400, "{\"error\":\"Faltan pulsos iniciales\"}");
        return;
      }

      if (inicial[i] < pulsoMin[i] || inicial[i] > pulsoMax[i]) {

        responder(400, "{\"error\":\"Pulso fuera de rango\"}");
        return;
      }
    }

    if (!parejaValida(inicial[1], inicial[2])) {
      responder(400, "{\"error\":\"Combinacion hombro codo fuera de rango\"}");
      return;
    }

    digitalWrite(OE, HIGH);

    for (int i = 0; i < NUM_SERVOS; i++) {

      pulsoActual[i] = inicial[i];
      pulsoObjetivo[i] = inicial[i];

      pca.writeMicroseconds(
        canales[i],
        inicial[i]);
    }

    digitalWrite(OE, LOW);

    servosHabilitados = true;
    ultimoComandoBrazo = millis();

    enviarEstado();
  });

  // --------------------------------------
  // MOVIMIENTO DEL BRAZO
  // Incrementos pequenos para calibracion.
  // --------------------------------------

  server.on("/brazo", HTTP_POST, []() {
    if (programaActivo()) {
      responder(409, "{\"error\":\"Programa activo\"}");
      return;
    }

    if (!servosHabilitados || emergencia) {

      responder(409, "{\"error\":\"Brazo deshabilitado\"}");
      return;
    }

    if (posicionamientoManual) {
      responder(409, "{\"error\":\"Posicionamiento en curso\"}");
      return;
    }

    String servo = server.arg("servo");

    int incremento;

    if (!leerEntero("incremento", incremento)) {

      responder(400, "{\"error\":\"Incremento invalido\"}");
      return;
    }

    incremento = constrain(
      incremento,
      -MAX_INCREMENTO,
      MAX_INCREMENTO);

    int indice = -1;

    for (int i = 0; i < NUM_SERVOS; i++) {

      if (servo == nombres[i]) {
        indice = i;
        break;
      }
    }

    if (indice < 0) {

      responder(400, "{\"error\":\"Servo invalido\"}");
      return;
    }

    int destino = constrain(
      pulsoActual[indice] + incremento,
      pulsoMin[indice],
      pulsoMax[indice]);
    // No mover automaticamente la otra articulacion.
    while (destino != pulsoActual[indice] && !trayectoriaValida(indice, destino)) {
      destino += destino > pulsoActual[indice] ? -1 : 1;
    }
    pulsoObjetivo[indice] = destino;
    ultimoComandoBrazo = millis();

    enviarEstado();
  });

  // --------------------------------------
  // DETENER BRAZO
  // --------------------------------------

  server.on("/brazo/elevacion", HTTP_POST, []() {
    if (programaActivo() || emergencia || !servosHabilitados || posicionamientoManual || !pcaDisponible) {

      responder(409, "{\"error\":\"Brazo no disponible\"}");
      return;
    }

    int incremento;

    if (!leerEntero("incremento", incremento)) {
      responder(400, "{\"error\":\"Incremento invalido\"}");
      return;
    }

    incremento = constrain(
      incremento,
      -MAX_INCREMENTO,
      MAX_INCREMENTO);

    int h = pulsoActual[1];
    int c = pulsoActual[2];

    while (incremento != 0) {

      int destino[4] = {
        pulsoActual[0],
        h + incremento,
        c - incremento,
        pulsoActual[3]
      };

      if (trayectoriaCoordinadaValida(h, c, incremento) && validarTramo(pulsoActual, destino)) {
        break;
      }

      incremento += incremento > 0 ? -1 : 1;
    }

    pulsoObjetivo[1] = h + incremento;
    pulsoObjetivo[2] = c - incremento;

    ultimoComandoBrazo = millis();

    enviarEstado();
  });

  server.on("/brazo/posicion", HTTP_POST, []() {
    if (programaActivo() || emergencia || !servosHabilitados) {
      responder(409, "{\"error\":\"Brazo no disponible\"}");
      return;
    }

    String servo = server.arg("servo");
    int destino;
    int indice = -1;

    if (!leerEntero("pulso", destino)) {
      responder(400, "{\"error\":\"Pulso invalido\"}");
      return;
    }

    for (int i = 0; i < NUM_SERVOS; i++) {
      if (servo == nombres[i]) {
        indice = i;
        break;
      }
    }

    if (indice == -1) {
      responder(400, "{\"error\":\"Servo invalido\"}");
      return;
    }

    if (destino < pulsoMin[indice] || destino > pulsoMax[indice]) {
      responder(400, "{\"error\":\"Pulso fuera de rango\"}");
      return;
    }

    for (int i = 0; i < NUM_SERVOS; i++) {
      if (pulsoObjetivo[i] != pulsoActual[i]) {
        responder(409, "{\"error\":\"Movimiento en curso\"}");
        return;
      }
    }

    if (!trayectoriaValida(indice, destino)) {
      responder(400, "{\"error\":\"Trayectoria no permitida\"}");
      return;
    }

    int porcentaje;

    if (!leerEntero("velocidad", porcentaje)) {
      responder(400, "{\"error\":\"Velocidad invalida\"}");
      return;
    }

    velocidadPosicion = constrain(porcentaje, 10, 100);
    posicionamientoManual = true;

    pulsoObjetivo[indice] = destino;
    ultimoComandoBrazo = millis();

    enviarEstado();
  });

  server.on("/brazo/latido", HTTP_POST, []() {
    if (emergencia || !servosHabilitados || programaActivo()) {
      responder(409, "{\"error\":\"Brazo no disponible\"}");
      return;
    }

    if (posicionamientoManual) {
      ultimoComandoBrazo = millis();
    }

    enviarEstado();
  });

  server.on("/brazo/detener", HTTP_POST, []() {
    detenerBrazo();

    enviarEstado();
  });

  // --------------------------------------
  // DESHABILITAR SERVOS
  // Sostener el brazo antes de ejecutar.
  // --------------------------------------

  server.on("/brazo/deshabilitar", HTTP_POST, []() {
    detenerBrazo();

    digitalWrite(OE, HIGH);

    servosHabilitados = false;

    enviarEstado();
  });

  // --------------------------------------
  // EMERGENCIA
  // --------------------------------------

  server.on("/emergencia", HTTP_POST, []() {
    paradaEmergencia();

    enviarEstado();
  });

  // --------------------------------------
  // RESTABLECER EMERGENCIA
  // No reinicia movimientos.
  // --------------------------------------

  server.on("/restablecer", HTTP_POST, []() {
    detenerVehiculo();
    detenerBrazo();

    emergencia = false;

    enviarEstado();
  });

  server.on("/programa/cargar", HTTP_POST, []() {
    int n;
    if (programaActivo() || emergencia || direccion != "stop") {
      responder(409, "{\"error\":\"Robot ocupado\"}");
      return;
    }
    if (!leerEntero("total", n) || n < 2 || n > MAX_REGISTROS) {
      responder(400, "{\"error\":\"Cantidad invalida\"}");
      return;
    }
    detenerBrazo();
    totalPrograma = n;
    recibidos = 0;
    indicePrograma = 0;
    tiempoPrograma = 0;
    estadoPrograma = "cargando";
    enviarEstado();
  });
  server.on("/programa/registro", HTTP_POST, []() {
    int orden, t, p[4];
    if (estadoPrograma != "cargando" || emergencia || recibidos >= totalPrograma) {
      responder(409, "{\"error\":\"Carga no disponible\"}");
      return;
    }
    if (!leerEntero("orden", orden) || orden != recibidos || !leerEntero("tiempo_ms", t) || t < 0 || t > 600000 || (orden == 0 && t != 0)) {
      responder(400, "{\"error\":\"Orden o tiempo invalido\"}");
      return;
    }
    for (int i = 0; i < 4; i++)
      if (!leerEntero(nombres[i], p[i]) || p[i] < pulsoMin[i] || p[i] > pulsoMax[i]) {
        responder(400, "{\"error\":\"Pulso invalido\"}");
        return;
      }
    bool valido = parejaValida(p[1], p[2]);
    if (orden > 0) {
      const RegistroPrograma& prev = registros[orden - 1];
      valido = valido && t > (int)prev.t && validarTramo(prev.p, p);
      // Limite de salto por registro: rechazar secuencias demasiado dispersas.
      for (int i = 0; i < 4; i++)
        if (abs(p[i] - prev.p[i]) > PASO_SERVO || (long)abs(p[i] - prev.p[i]) * INTERVALO_SERVO > (long)(t - prev.t) * PASO_SERVO) valido = false;
    }
    if (!valido) {
      estadoPrograma = "error";
      responder(400, "{\"error\":\"Trayectoria o velocidad invalida\"}");
      return;
    }
    registros[orden].t = t;
    for (int i = 0; i < 4; i++) registros[orden].p[i] = p[i];
    recibidos++;
    if (recibidos == totalPrograma) estadoPrograma = "listo";
    enviarEstado();
  });
  server.on("/programa/iniciar", HTTP_POST, []() {
    if ((estadoPrograma != "listo" && estadoPrograma != "finalizado" && estadoPrograma != "detenido") || recibidos != totalPrograma || totalPrograma < 2 || emergencia || !servosHabilitados || direccion != "stop") {
      responder(409, "{\"error\":\"Programa no disponible\"}");
      return;
    }
    for (int i = 0; i < 4; i++)
      if (pulsoActual[i] != registros[0].p[i] || pulsoObjetivo[i] != pulsoActual[i]) {
        responder(409, "{\"error\":\"Alinear brazo con posicion inicial\"}");
        return;
      }
    indicePrograma = 0;
    tiempoPrograma = 0;
    inicioPrograma = ultimoLatido = millis();
    estadoPrograma = "reproduciendo";
    enviarEstado();
  });
  server.on("/programa/latido", HTTP_POST, []() {
    ultimoLatido = millis();
    enviarEstado();
  });
  server.on("/programa/pausar", HTTP_POST, []() {
    if (estadoPrograma != "reproduciendo") {
      responder(409, "{\"error\":\"Programa no activo\"}");
      return;
    }
    tiempoPrograma = millis() - inicioPrograma;
    estadoPrograma = "pausado";
    ultimoLatido = millis();
    enviarEstado();
  });
  server.on("/programa/reanudar", HTTP_POST, []() {
    if (estadoPrograma != "pausado" || emergencia || !servosHabilitados) {
      responder(409, "{\"error\":\"No se puede reanudar\"}");
      return;
    }
    inicioPrograma = millis() - tiempoPrograma;
    ultimoLatido = millis();
    estadoPrograma = "reproduciendo";
    enviarEstado();
  });
  server.on("/programa/detener", HTTP_POST, []() {
    cancelarPrograma();
    enviarEstado();
  });
  server.onNotFound([]() {
    responder(404, "{\"error\":\"Ruta no encontrada\"}");
  });

  server.begin();
}

// ========================================
// SETUP
// ========================================

void setup() {

  Serial.begin(115200);

  pinMode(OE, OUTPUT);
  digitalWrite(OE, HIGH);

  const int pines[] = {

    IN1, IN2, IN3, IN4,
    ENA, ENB,
    LED_IZQUIERDA,
    LED_DERECHA,
    LED_REVERSA
  };

  for (int pin : pines) {

    pinMode(pin, OUTPUT);
    digitalWrite(pin, LOW);
  }

  // PWM compatible con ESP32 Core 3.x

  bool pwmA = ledcAttach(ENA, PWM_FREQ, PWM_RES);
  bool pwmB = ledcAttach(ENB, PWM_FREQ, PWM_RES);

  if (!pwmA || !pwmB) {

    emergencia = true;

    Serial.println("ERROR PWM MOTORES");
  }

  detenerVehiculo();

  // PCA9685

  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setClock(50000);

  pcaDisponible = pca.begin();

  if (pcaDisponible) {

    pca.setPWMFreq(50);

    delay(100);

    for (int i = 0; i < 16; i++) {

      pca.setPWM(i, 0, 4096);
    }

    Serial.println("PCA9685 INICIADO");
  } else {

    Serial.println("ERROR PCA9685");
  }

  // WIFI

  WiFi.mode(WIFI_AP);

  if (!WiFi.softAP(ssid, password)) {

    Serial.println("ERROR WIFI");

    emergencia = true;

    return;
  }

  configurarServidor();

  Serial.println("============================");
  Serial.println("ROBOARM - SISTEMA INICIADO");
  Serial.println("============================");

  Serial.print("RED WIFI: ");
  Serial.println(ssid);

  Serial.print("DIRECCION IP: ");
  Serial.println(WiFi.softAPIP());

  Serial.println("MOTORES DETENIDOS");
  Serial.println("SERVOS DESHABILITADOS");
  Serial.println("SERVIDOR HTTP ACTIVO");
  Serial.println("============================");
}

// ========================================
// LOOP PRINCIPAL
// ========================================

void loop() {

  verificarComunicacion();

  server.handleClient();

  verificarComunicacion();

  actualizarPrograma();
  actualizarServos();

  actualizarLuces();
}