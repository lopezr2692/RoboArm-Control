# RoboArm Control

## Información académica

- **Universidad:** Universidad Israel
- **Asignatura:** Desarrollo de Aplicaciones Móviles
- **Docente:** Mg. Viviana Flores
- **Integrantes:**
  - Andrés López
  - Edwin Sisalima

## Descripción del proyecto

RoboArm Control es una aplicación móvil desarrollada con React Native y Expo para controlar un vehículo robótico equipado con un brazo de cuatro grados de actuación, utilizando un ESP32 como unidad principal de procesamiento.

El sistema permite controlar los actuadores mediante comunicación inalámbrica Wi-Fi, grabar secuencias de movimientos, almacenarlas en una base de datos local SQLite y reproducirlas automáticamente.

## Funcionalidades

- Control manual del vehículo.
- Regulación de velocidad.
- Control del brazo mediante joysticks virtuales.
- Movimiento coordinado de hombro y codo.
- Posicionamiento mediante pulsos en microsegundos.
- Grabación y reproducción de secuencias.
- Almacenamiento local mediante SQLite.
- Control automático de luces direccionales y reversa.
- Parada de emergencia.
- Configuración de la dirección IP del ESP32.

## Tecnologías utilizadas

| Tecnología | Aplicación |
|---|---|
| React Native | Desarrollo de la aplicación móvil |
| Expo | Entorno de desarrollo |
| TypeScript | Lenguaje de programación móvil |
| Expo Router | Navegación entre pantallas |
| Expo SQLite | Persistencia de datos |
| HTTP y JSON | Comunicación bidireccional |
| Arduino IDE | Desarrollo del firmware |
| C++ | Programación del ESP32 |
| I2C | Comunicación con el PCA9685 |

## Componentes electrónicos

- ESP32 DevKit V1.
- Controlador PCA9685.
- Puente H L298N.
- Cuatro servomotores MG90S.
- Dos motores DC.
- Dos convertidores DC-DC XL4015.
- Transistor 2N2222.
- Diodos LED.
- Resistencias y condensadores.
- Batería de 7.4 V y 3000 mAh.
- Estructura fabricada mediante impresión 3D.

## Estructura del proyecto

    roboarm-control/
    ├── app/
    │   ├── (tabs)/
    │   │   ├── index.tsx
    │   │   ├── brazo.tsx
    │   │   ├── programas.tsx
    │   │   ├── configuracion.tsx
    │   │   └── _layout.tsx
    │   └── _layout.tsx
    ├── assets/
    ├── components/
    │   ├── Joystick.tsx
    │   └── ReproductorPrograma.tsx
    ├── database/
    │   └── database.ts
    ├── services/
    │   └── robot.ts
    ├── firmware/
    │   └── RoboArm/
    │       └── RoboArm.ino
    ├── app.json
    ├── package.json
    └── README.md

## Arquitectura del software

La aplicación está organizada en capas:

- Presentación: pantallas e interacción con el usuario.
- Componentes: elementos funcionales reutilizables.
- Servicios: comunicación HTTP con el ESP32.
- Persistencia: almacenamiento y consultas mediante SQLite.
- Firmware: procesamiento de instrucciones y control de actuadores.

## Instalación de la aplicación

Requisitos:

- Node.js.
- npm.
- Git.
- Expo Go.
- Visual Studio Code (opcional).

Instalar las dependencias:

    npm ci

Verificar el código TypeScript:

    npx tsc --noEmit

Iniciar la aplicación:

    npx expo start

Para trabajar sin conexión a Internet, con las dependencias previamente instaladas:

    npx expo start --offline

Escanear el código QR mediante Expo Go.

## Instalación del firmware

1. Abrir firmware/RoboArm/RoboArm.ino en Arduino IDE.
2. Instalar el paquete de tarjetas ESP32 de Espressif Systems.
3. Instalar la librería Adafruit PWM Servo Driver Library.
4. Seleccionar la placa ESP32 Dev Module.
5. Seleccionar el puerto correspondiente.
6. Compilar y cargar el firmware.

## Conexión inalámbrica

El ESP32 genera su propio punto de acceso Wi-Fi.

| Parámetro | Valor |
|---|---|
| SSID | RoboArm-Control |
| Contraseña | RoboArm123 |
| Dirección IP | 192.168.4.1 |
| Puerto HTTP | 80 |

Conectar el dispositivo móvil a esta red para establecer comunicación con el robot.

Durante el desarrollo con Expo Go, la computadora y el teléfono deben estar en una red que permita acceder tanto al servidor Metro como al ESP32.

## Base de datos

La aplicación utiliza SQLite mediante la librería expo-sqlite.

Nombre de la base de datos: roboarm.db.

Tablas principales:

- programas: almacena el nombre, fecha, duración, formato y cantidad de movimientos.
- movimientos: almacena los pulsos de los cuatro servomotores, el orden y el tiempo de ejecución.

La relación entre ambas tablas es de uno a muchos.

Se implementan operaciones CRUD y transacciones para garantizar la integridad del almacenamiento.

Los pulsos almacenados representan las posiciones ordenadas a los servomotores, no mediciones físicas obtenidas mediante sensores de posición.

## Seguridad operativa

- Límites de movimiento de los servomotores.
- Restricciones de movimiento entre hombro y codo.
- Supervisión de comunicación.
- Detención de movimientos manuales ante pérdida de comunicación.
- Parada de emergencia.
- Validación de secuencias antes de su reproducción.

## Finalidad académica

Proyecto integrador desarrollado para aplicar conocimientos de programación móvil, electrónica, sistemas embebidos, comunicación inalámbrica, bases de datos y automatización.

Universidad Israel - 2026.
