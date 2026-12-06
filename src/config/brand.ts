/**
 * Zentrale Markenkonfiguration.
 * Der Name "Spotter" ist ein Arbeitsname (Markenprüfung ausstehend):
 * Alle Namensreferenzen in der UI kommen aus dieser Datei.
 */
export const BRAND = {
  name: "Spotter",
  shortName: "Spotter",
  tagline: "Track smarter. Train better.",
  claim: "Dein persönlicher Fitnesscoach",
  description: "Spotter verbindet Training, Ernährung und Fortschritt zu einem persönlichen Coach.",
  colors: {
    primary: "#65C96B",
    background: "#121412",
    surface: "#1D211E",
    anthracite: "#2B302C",
  },
  supportEmail: null as string | null,
} as const;
