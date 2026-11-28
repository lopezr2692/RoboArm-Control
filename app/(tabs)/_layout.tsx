import { Tabs } from "expo-router";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: "#38BDF8",
        tabBarInactiveTintColor: "#94A3B8",
        tabBarStyle: {
          backgroundColor: "#0F172A",
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Vehículo",
          tabBarIcon: ({ focused, size }) => (
            <MaterialIcons
              name="directions-car"
              color={focused ? "#38BDF8" : "#94A3B8"}
              size={size}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="brazo"
        options={{
          title: "Brazo",
          tabBarIcon: ({ focused, size }) => (
            <MaterialIcons
              name="precision-manufacturing"
              color={focused ? "#38BDF8" : "#94A3B8"}
              size={size}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="programas"
        options={{
          title: "Programas",
          tabBarIcon: ({ focused, size }) => (
            <MaterialIcons
              name="playlist-play"
              color={focused ? "#38BDF8" : "#94A3B8"}
              size={size}
            />
          ),
        }}
      />


      <Tabs.Screen
        name="configuracion"
        options={{
          title: "Ajustes",
          tabBarIcon: ({ focused, size }) => (
            <MaterialIcons
              name="settings"
              color={focused ? "#38BDF8" : "#94A3B8"}
              size={size}
            />
          ),
        }}
      />
    </Tabs>
  );
}
