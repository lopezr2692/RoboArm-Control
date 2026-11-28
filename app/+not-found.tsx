import { Link, Stack } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen
        options={{ title: "Pantalla no encontrada" }}
      />

      <View style={styles.container}>
        <Text style={styles.title}>
          Esta pantalla no existe.
        </Text>

        <Link href="/" style={styles.link}>
          Volver al inicio
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    backgroundColor: "#F1F5F9",
  },
  title: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#0F172A",
  },
  link: {
    marginTop: 15,
    paddingVertical: 15,
    fontSize: 14,
    color: "#0284C7",
  },
});