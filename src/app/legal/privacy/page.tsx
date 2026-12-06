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
      </ul>
      <h2>Deine Rechte</h2>
      <p>Du kannst deine Daten jederzeit im Profil exportieren und dein Konto inklusive aller Daten löschen. Einwilligungen kannst du jederzeit widerrufen.</p>
      <h2>Keine Werbung, kein Modelltraining</h2>
      <p>Deine Daten werden nicht für Werbung verkauft und nicht zum Training von KI-Modellen verwendet.</p>
    </>
  );
}
