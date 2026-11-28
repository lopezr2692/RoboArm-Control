import { useMemo, useRef } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  View,
  Text,
} from 'react-native';

export type JoystickValue = {
  x: number;
  y: number;
};

type JoystickProps = {
  size?: number;
  label: string;
  onMove: (value: JoystickValue) => void;
};

export default function Joystick({
  size = 130,
  label,
  onMove,
}: JoystickProps) {
  const position = useRef(
    new Animated.ValueXY({ x: 0, y: 0 })
  ).current;

  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  const knobSize = size * 0.42;
  const radius = (size - knobSize) / 2;

  // Zona muerta del 12 %
  const DEAD_ZONE = 0.12;

  const panResponder = useMemo(() => {
    const reset = () => {
      onMoveRef.current({ x: 0, y: 0 });

      Animated.spring(position, {
        toValue: { x: 0, y: 0 },
        useNativeDriver: true,
        speed: 25,
        bounciness: 0,
      }).start();
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,

      onPanResponderGrant: () => {
        position.stopAnimation();
        position.setValue({ x: 0, y: 0 });
        onMoveRef.current({ x: 0, y: 0 });
      },

      onPanResponderMove: (_, gesture) => {
        let x = gesture.dx;
        let y = gesture.dy;

        const distance = Math.sqrt(x * x + y * y);

        // Limitar el desplazamiento al área circular
        if (distance > radius) {
          x = (x / distance) * radius;
          y = (y / distance) * radius;
        }

        position.setValue({ x, y });

        const normalizedX = x / radius;
        const normalizedY = -y / radius;

        const magnitude = Math.sqrt(
          normalizedX ** 2 + normalizedY ** 2
        );

        // Evitar movimientos involuntarios
        if (magnitude <= DEAD_ZONE) {
          onMoveRef.current({ x: 0, y: 0 });
          return;
        }

        const adjustedMagnitude =
          (magnitude - DEAD_ZONE) / (1 - DEAD_ZONE);

        onMoveRef.current({
          x:
            (normalizedX / magnitude) *
            adjustedMagnitude,
          y:
            (normalizedY / magnitude) *
            adjustedMagnitude,
        });
      },

      onPanResponderRelease: reset,
      onPanResponderTerminate: reset,
      onPanResponderTerminationRequest: () => true,
    });
  }, [position, radius]);

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>

      <View
        style={[
          styles.base,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
          },
        ]}
        {...panResponder.panHandlers}
      >
        <View
          pointerEvents="none"
          style={styles.horizontalLine}
        />

        <View
          pointerEvents="none"
          style={styles.verticalLine}
        />

        <View
          pointerEvents="none"
          style={[
            styles.innerCircle,
            {
              width: size * 0.72,
              height: size * 0.72,
              borderRadius: size / 2,
            },
          ]}
        />

        <Animated.View
          pointerEvents="none"
          style={[
            styles.knob,
            {
              width: knobSize,
              height: knobSize,
              borderRadius: knobSize / 2,
              transform: position.getTranslateTransform(),
            },
          ]}
        >
          <View style={styles.knobCenter} />
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: 10,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  base: {
    backgroundColor: '#E2E8F0',
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  horizontalLine: {
    position: 'absolute',
    width: '90%',
    height: 1,
    backgroundColor: '#94A3B8',
  },
  verticalLine: {
    position: 'absolute',
    height: '90%',
    width: 1,
    backgroundColor: '#94A3B8',
  },
  innerCircle: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: '#94A3B8',
  },
  knob: {
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
  },
  knobCenter: {
    width: '65%',
    height: '65%',
    borderRadius: 100,
    backgroundColor: '#1E293B',
    borderWidth: 2,
    borderColor: '#38BDF8',
  },
});
