export const metadata = { title: "Datenschutzhinweise" };

export default function PrivacyPage() {
  return (
    <>
      <h1>Datenschutzhinweise</h1>
      <p>Spotter verarbeitet Angaben zu Körper, Training und Ernährung. Diese können Gesundheitsdaten im Sinne von Art. 9 DSGVO sein und werden nur mit deiner ausdrücklichen Einwilligung verarbeitet.</p>
      <h2>Welche Daten wir verarbeiten</h2>
      <ul>
        <li>Kontodaten: E-Mail-Adresse, Passwort (nur als Hash beim Authentifizierungsdienst).</li>
        <li>Profil: Name, Geburtsjahr, Größe, Gewicht, optional Geschlecht und Körperfettanteil.</li>
        <li>Training, Ernährung, Körpermaße und Fortschritt, die du selbst erfasst.</li>
      </ul>
      <h2>Zwecke</h2>
      <ul>
        <li>Berechnung von Trainingsplänen, Kalorien- und Makrozielen.</li>
        <li>Darstellung deines Fortschritts.</li>
      </ul>
      <h2>Dienstleister</h2>
      <ul>
        <li>Supabase (Datenbank und Authentifizierung). Region und Auftragsverarbeitungsvertrag sind vor dem Livegang festzulegen.</li>
        <li>KI-Anbieter für den Coach: noch nicht aktiv. Vor Aktivierung wird eine gesonderte Einwilligung eingeholt.</li>
        <li>
          Foto-Erfassung von Mahlzeiten: Nur mit deiner gesonderten Einwilligung wird das Foto (verkleinert, ohne Standort- und Kameradaten) zur Erkennung an den KI-Anbieter (derzeit Google, Gemini API, USA; kostenpflichtige Stufe ohne Nutzung zum Modelltraining)
          übertragen. Spotter speichert das Foto nicht; gespeichert werden nur die erkannten Lebensmittel, Mengen, deine Korrekturen und technische Kosten-/Zeitwerte. Diesen Verlauf
          kannst du im Profil löschen, die Einwilligung jederzeit widerrufen. Auftragsverarbeitung und Drittlandübermittlung sind vor dem öffentlichen Start rechtlich zu prüfen.
        </li>
      </ul>
      <h2>Newsletter</h2>
      <p>
        Nur wenn du bei der Registrierung oder im Profil das Häkchen setzt, verwenden wir deine E-Mail-Adresse für unseren Newsletter mit Neuigkeiten, Angeboten und Updates zu Spotter
        (Art. 6 Abs. 1 lit. a DSGVO). Wir speichern dazu Zeitpunkt und Fassung deiner Einwilligung als Nachweis. Du kannst sie jederzeit im Profil widerrufen; jeder Newsletter enthält
        außerdem einen Abmeldelink. Gesundheits-, Trainings- oder Ernährungsdaten fließen nicht in den Newsletter ein.
      </p>
      <h2>Deine Rechte</h2>
      <p>Du kannst deine Daten jederzeit im Profil exportieren und dein Konto inklusive aller Daten löschen. Einwilligungen kannst du jederzeit widerrufen.</p>
      <h2>Keine Werbung, kein Modelltraining</h2>
      <p>Deine Daten werden nicht für Werbung verkauft und nicht zum Training von KI-Modellen verwendet.</p>
    </>
  );
}
