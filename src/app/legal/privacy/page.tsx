export const metadata = { title: "Datenschutzhinweise" };

export default function PrivacyPage() {
  return (
    <>
      <h1>Datenschutzhinweise</h1>
      <p>Spotter verarbeitet Angaben zu Körper, Training und Ernährung. Diese können Gesundheitsdaten im Sinne von Art. 9 DSGVO sein und werden nur mit deiner ausdrücklichen Einwilligung verarbeitet.</p>
      <h2>Verantwortlich</h2>
      <p>Name und Anschrift der verantwortlichen Stelle werden vor Beginn der geschlossenen Beta ergänzt (offene Freigabevoraussetzung, siehe RELEASE_CHECKLIST.md).</p>
      <h2>Welche Daten wir verarbeiten</h2>
      <ul>
        <li>Kontodaten: E-Mail-Adresse, Passwort (nur als Hash beim Authentifizierungsdienst).</li>
        <li>Profil: Name, Geburtsjahr, Größe, Gewicht, optional Geschlecht und Körperfettanteil.</li>
        <li>Training, Ernährung, Körpermaße und Fortschritt, die du selbst erfasst.</li>
        <li>Beta-Zugang: verwendeter Einladungscode und Zeitpunkt der Registrierung.</li>
        <li>Feedback, das du selbst sendest: Kategorie, Text, optional Bereich, Screenshot und – nur wenn du es ankreuzt – technische Angaben (Gerätetyp, Browser, Bildschirmgröße, Sprache, Zeitzone). Screenshots werden verkleinert und ohne Standort- oder Kameradaten gespeichert und sind nur für dich und das Spotter-Team sichtbar.</li>
        <li>Technische Fehlerberichte: Fehlerart, bereinigte Fehlermeldung (ohne E-Mail-Adressen, Schlüssel oder Inhalte), betroffene Seite ohne IDs, App-Version, grober Gerätetyp und eine zufällige Gerätekennung. Sie enthalten keine Konto-ID und keine Trainings-, Körper- oder Ernährungswerte und werden nach 90 Tagen gelöscht.</li>
        <li>Nutzungsstatistik: höchstens einmal am Tag „App geöffnet“ sowie einzelne Ereignisse wie „Onboarding abgeschlossen“ oder „Feedback gesendet“. Ausgewertet werden nur Summen über alle Tester (z. B. wie viele nach 7 Tagen wiederkommen), keine Einzelprofile. Es gibt keine Werbe- oder Tracking-Dienste Dritter.</li>
      </ul>
      <h2>Zwecke</h2>
      <ul>
        <li>Berechnung von Trainingsplänen, Kalorien- und Makrozielen.</li>
        <li>Darstellung deines Fortschritts.</li>
        <li>Betrieb und Verbesserung der Beta: Fehler finden, Feedback auswerten, Stabilität messen.</li>
      </ul>
      <h2>Dienstleister</h2>
      <ul>
        <li>Supabase (Datenbank, Authentifizierung, Dateispeicher für Feedback-Screenshots), Serverstandort Frankfurt am Main. Der Auftragsverarbeitungsvertrag ist vor dem Beta-Start abzuschließen.</li>
        <li>Vercel (Hosting der App), Funktionen in der Region Frankfurt; Vercel Inc. hat seinen Sitz in den USA. Auftragsverarbeitung und Drittlandübermittlung sind vor dem Beta-Start rechtlich zu prüfen.</li>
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
