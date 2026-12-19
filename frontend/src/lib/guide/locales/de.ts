import type { GuideContent } from '@/lib/guide/guideTypes';

export const GUIDE_DE: GuideContent = {
  code: 'de',
  dir: 'ltr',
  guideName: 'Per Anhalter durch Compact (Hitchhiker’s Guide to Compact)',
  tagline: 'Das schnelle Local-First-Praxishandbuch für Terminus 1 auf Mac und Smartphone.',
  epigraph: 'KEINE PANIK (DON’T PANIC)',
  labels: {
    backToChat: 'Zurück zum Chat',
    languageLabel: 'Sprache',
    searchPlaceholder: 'Anleitungen, Konnektoren oder Prompts durchsuchen…',
    allChapters: 'Alle Abschnitte',
    saveToWorkspace: 'Im Workspace speichern',
    savedToWorkspace: 'Im Workspace gespeichert',
    tryPrompt: 'Prompt testen',
    autoBadge: 'Automatisch',
    confirmBadge: 'Freigabe nötig',
    capabilityCol: 'Aktion / Dienst',
    gateCol: 'Sicherheitsmodus',
    behaviorCol: 'Ablauf',
    noMatches: 'Keine passenden Abschnitte gefunden. Filter zurücksetzen oder Kapitel wechseln.',
    loadingLocale: 'Sprache wird geladen…',
    footerNote: 'Lokal gebündelt für 100 % Offline-Zugriff auf Mac und Android.',
  },
  chapters: [
    {
      id: 'overview',
      navLabel: '1. Prinzipien & Architektur',
      title: '1. Willkommen bei Compact — Dein lokaler Co-Worker',
      summary:
        'Compact führt Terminus 1 (quantisiertes 1.57B-Modell) direkt auf deinem Gerät aus, sodass Notizen, Berechnungen, PDFs und Workspace-Dateien ohne Cloud-Zwang funktionieren — und sich bei Bedarf direkt mit Google Workspace verbinden.',
      callout:
        'Warum Smartphones schnell bleiben: Compact hält nur 4–5 Kern-Tool-Schemas in einem stabilen KV-Präfix (~98 % Cache-Wiederverwendung) und komprimiert Google-JSON außerhalb des Modellkontexts um über 90 %.',
      sections: [
        {
          heading: 'Lokale Intelligenz zuerst',
          body: 'Alles startet im Eingabefeld mit Terminus 1:',
          bullets: [
            'Sofort-Modus (Standard): Thinking ist AUS (`reasoning_effort: none`) für minimale Latenz bei Tool-Aufrufen.',
            'Thinking-Modus: Aktiviere Thinking vor komplexen Analysen oder Fehlersuchen, um den Gedankengang einzusehen.',
            'Exakte Berechnung (<1 ms): Steuern, Zinsen, Prozente und Einheitenumrechnungen laufen deterministisch im lokalen Rechner.',
          ],
        },
        {
          heading: 'Split-Prefix-Capability-Bus',
          bullets: [
            'Fünf einheitliche Tools steuern alles: `workspace`, `calculate`, `web_lookup`, `connector` und `search_docs` (bei PDFs).',
            'Große E-Mails werden automatisch in Workspace (`emails/*.md`) ausgelagert, um das 4.096-Token-Fenster schlank zu halten.',
          ],
        },
      ],
    },
    {
      id: 'quickstart',
      navLabel: '2. Schnellstart',
      title: '2. Die ersten 60 Sekunden auf Mac & Smartphone',
      summary:
        'Sende direkt eine Anfrage, hänge Dateien an oder tippe auf eines der vier Cowork Playbooks unter dem Eingabefeld.',
      sections: [
        {
          heading: 'Eingabe & Anhänge',
          bullets: [
            'Über `+` fügst du PDFs (lokal für `search_docs` indexiert), Bilder oder Text-/Code-Dateien hinzu.',
            'Auf der leeren Startseite füllen `Check Bookings`, `Email → Calendar`, `Expense CSV & GST` und `Drive / URL Brief` bewährte Vorlagen mit einem Klick.',
            'Unter Settings → Developer Mode lassen sich TTFT, `tok/s`-Durchsatz und Prompt-Details einblenden.',
          ],
        },
        {
          heading: 'Kopfzeilen-Steuerung',
          bullets: [
            'Workspace: Öffnet die Seitenansicht (Mac) bzw. Vollbild-Ansicht (Android) für `.md`, `.csv` und `.html`.',
            'Connect: Zeigt per grünem Punkt und Zähler die aktive Google-Verbindung.',
            'Terminus-1-Menü: Wechsel zwischen erkannten lokalen Laufzeit-Modellen.',
          ],
        },
      ],
    },
    {
      id: 'connections',
      navLabel: '3. Google verbinden',
      title: '3. Live-Apps direkt verbinden (ohne Backend)',
      summary:
        'Lass Terminus 1 Termine prüfen, freie Zeitfenster suchen, Gmail durchsuchen oder Events direkt vom Gerät aus verschieben.',
      callout:
        'Kein Zwischenserver: OAuth-Token verbleiben ausschließlich im lokalen Gerätespeicher.',
      sections: [
        {
          heading: 'Google Workspace (Calendar, Gmail, Tasks, Drive, Contacts)',
          bullets: [
            'Öffne Connect oben rechts (oder Workspace → Connections).',
            'Mac / Desktop-Web: Google Web OAuth Client ID eintragen und Sign in über Google Identity Services bestätigen.',
            'Android / Test: „Paste access token instead“ öffnen, gültigen Bearer-Token (`ya29.…`) einfügen und Connect Token wählen.',
            'Das grüne Connected-Abzeichen bestätigt die Verbindung; Trennen geht jederzeit mit einem Tippen.',
          ],
        },
      ],
    },
    {
      id: 'safety',
      navLabel: '4. Sicherheits- & Bestätigungstor',
      title: '4. Auto-Lesen vs. Menschliche Freigabe',
      summary:
        'Lesezugriffe starten automatisch; jede Änderung, jeder Entwurf, jede Zahlung und jeder App-Start pausiert an einer Bestätigungskarte.',
      safetyRows: [
        {
          capability: 'Calendar-Termine & freie Slots',
          mode: 'auto',
          detail: 'Liest Termine oder freie Zeitfenster und überträgt nur komprimierte Schlüsselfelder.',
        },
        {
          capability: 'Calendar erstellen / ändern / löschen',
          mode: 'confirm',
          detail: 'Zeigt Titel, Zeit, Ort und Event-ID vor dem API-Schreibzugriff zur Freigabe.',
        },
        {
          capability: 'Gmail-Suche & MIME-Anzeige',
          mode: 'auto',
          detail: 'Dekodiert Base64URL-Mails, entfernt Zitat-Ballast und archiviert lange Threads.',
        },
        {
          capability: 'Gmail-Entwurf / WhatsApp / Maps / UPI',
          mode: 'confirm',
          detail: 'Zeigt Empfänger, Betreff, Betrag oder Nachricht und wartet auf Confirm.',
        },
        {
          capability: 'Drive-Export (Docs/Sheets) & Tasks',
          mode: 'auto',
          detail: 'Exportiert Docs als Markdown oder Sheets als CSV direkt in den Workspace.',
        },
        {
          capability: 'Rechner, Wetter & Timer',
          mode: 'auto',
          detail: 'Führt exakte Berechnungen, Open-Meteo-Vorhersagen und Timer sofort aus.',
        },
      ],
      sections: [
        {
          heading: 'Bestätigungen anpassen',
          body: 'Unter Settings → Developer Mode → Tools sowie in Connections (für Google Tasks) lassen sich Bestätigungsregeln feinjustieren.',
        },
      ],
    },
    {
      id: 'workspace',
      navLabel: '5. Workspace & Artefakte',
      title: '5. Cowork Workspace — Tabellen, Checklisten & Widgets',
      summary:
        'Verwandle Chats in strukturierte Dateien mit Live-Vorschau, Bearbeitung, Pinning und Export.',
      sections: [
        {
          heading: 'Interaktive Vorschau (Preview / Raw / Edit)',
          bullets: [
            'Tabellen (`.csv`): Nummerierte Zeilen mit automatischer Summenzeile (`Sum`) für Zahlenspalten.',
            'Aktionspläne (`.md`): Aufgaben-Checkboxen (`- [ ]`) lassen sich direkt in Preview abhaken.',
            'Widgets (`.html`): Eigenständige HTML-Dashboards in einer sicheren Sandbox-Iframe.',
          ],
        },
        {
          heading: 'Synchronisieren, Anheften & Exportieren',
          bullets: [
            'Pin to Chat: Hält die ausgewählte Datei im budgetierten Chat-Kontext verankert.',
            'Link Mac Folder: Verknüpft unter Desktop-Chromium direkt einen lokalen Ordner auf der Festplatte.',
            'Import & Export: Unterstützt `.md`, `.csv`, `.txt`, `.json` und `.html` auf Desktop und Smartphone.',
          ],
        },
      ],
    },
    {
      id: 'prompts',
      navLabel: '6. Prompt-Playbook',
      title: '6. Erprobte Prompts (Direkt testen)',
      summary: 'Klicke auf „Prompt testen“, um eine Vorlage sofort ins Eingabefeld zu laden.',
      recipes: [
        {
          title: 'Termine & freie Fenster prüfen',
          tag: 'Calendar Lesen',
          prompt:
            'Prüfe meine Google-Calendar-Termine und freie 1-Stunden-Slots für morgen und fasse sie zusammen.',
          explanation: 'Kombiniert `calendar.list` und `calendar.free_slots` kompakt.',
        },
        {
          title: 'Meeting sicher verschieben',
          tag: 'Bestätigung',
          prompt: 'Verschiebe mein Meeting Team Sync morgen auf 16:00 Uhr.',
          explanation: 'Ermittelt die Event-ID und wartet auf deine Bestätigung vor dem PATCH.',
        },
        {
          title: 'E-Mail → Kalender-Sync',
          tag: 'Mehrstufig',
          prompt:
            'Suche in Gmail nach einer Flug- oder Hotelbuchung und bereite einen Google-Calendar-Termin mit der Buchungsnummer vor.',
          explanation: 'Extrahiert dekodierten Mail-Text und erstellt eine `calendar.create`-Vorschau.',
        },
        {
          title: 'Spesen-CSV + 18 % Steuer',
          tag: 'Rechner + CSV',
          prompt:
            'Berechne 18 % Aufschlag für Hotel 3200, Taxi 850 und Abendessen 1300 und speichere expenses.csv im Workspace.',
          explanation: 'Rechnet exakt lokal und erstellt eine summierte `.csv`-Datei.',
        },
        {
          title: 'Angeheftete Notizen → Checkliste',
          tag: 'Workspace + Pin',
          prompt:
            'Erstelle aus meinen angehefteten Notizen eine `- [ ]`-Checkliste und speichere sie als brief.md im Workspace.',
          explanation: 'Erzeugt abhakbare Markdown-Aufgaben.',
        },
      ],
      sections: [
        {
          heading: 'Tipp für 1.57B-Modelle',
          body: 'Nenne klare Titel, Daten und Dateinamen (`expenses.csv`) und starte bei Themenwechseln einen neuen Thread (`+ New Thread`).',
        },
      ],
    },
    {
      id: 'fieldguide',
      navLabel: '7. Offline & Fehlerhilfe',
      title: '7. Offline-Matrix & Fehlersuche',
      summary: 'Schnelle Antworten zu Offline-Modi, Ports und abgelaufenen Tokens.',
      sections: [
        {
          heading: 'Offline vs. Online',
          bullets: [
            '100 % Offline: Lokaler Chat mit Terminus 1, Workspace-Dateien, Pin to Chat, Rechner, lokales PDF-RAG (`search_docs`), Timer und lokale `tasks.md`.',
            'Internet / LAN erforderlich: Google Calendar, Gmail, Tasks, Drive, Contacts, Open-Meteo-Wetter und `web_lookup`.',
          ],
        },
        {
          heading: 'Schnelle Lösungen',
          bullets: [
            'Lokaler Port (`11434` vs `11435`): Enthält Ollama auf `11434` 0 Modelle, prüft Compact automatisch `127.0.0.1:11435`. Prüfe in Settings → Refresh Models.',
            'Google-Token abgelaufen: Browser-Tokens laufen meist nach ~60 Min. ab; über Connect einfach neu autorisieren.',
            'Langsame lange Chats: `+ New Thread` starten und nur 1–2 relevante Dateien anheften.',
          ],
        },
      ],
    },
  ],
};
