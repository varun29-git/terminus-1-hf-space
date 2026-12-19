import type { GuideContent } from '@/lib/guide/guideTypes';

export const GUIDE_FR: GuideContent = {
  code: 'fr',
  dir: 'ltr',
  guideName: 'Guide du Voyageur Galactique de Compact',
  tagline: 'Manuel pratique et local-first pour utiliser Terminus 1 sur Mac et téléphone.',
  epigraph: 'PAS DE PANIQUE (DON’T PANIC)',
  labels: {
    backToChat: 'Retour au chat',
    languageLabel: 'Langue',
    searchPlaceholder: 'Rechercher instructions, connecteurs ou prompts…',
    allChapters: 'Toutes les sections',
    saveToWorkspace: 'Enregistrer dans Workspace',
    savedToWorkspace: 'Enregistré dans Workspace',
    tryPrompt: 'Essayer ce prompt',
    autoBadge: 'Exécution auto',
    confirmBadge: 'Validation requise',
    capabilityCol: 'Action / Service',
    gateCol: 'Mode de sécurité',
    behaviorCol: 'Comportement',
    noMatches: 'Aucune section ne correspond à cette recherche. Effacez le filtre ou changez de chapitre.',
    loadingLocale: 'Chargement de la langue du guide…',
    footerNote: 'Embarqué localement pour un accès 100% hors ligne sur Mac et Android.',
  },
  chapters: [
    {
      id: 'overview',
      navLabel: '1. Philosophie et architecture',
      title: '1. Bienvenue dans Compact — Votre coéquipier de poche',
      summary:
        'Compact exécute Terminus 1 (modèle quantifié 1.57B) directement sur votre appareil pour travailler sur vos brouillons, calculs, PDF et fichiers sans cloud imposé — tout en se reliant en direct à Google Workspace.',
      callout:
        'Pourquoi il reste fluide sur mobile : Compact fige uniquement 4–5 schémas d’outils dans un préfixe KV (~98% de réutilisation du cache) et compresse de >90% les réponses JSON verbeuses hors contexte.',
      sections: [
        {
          heading: 'L’intelligence locale d’abord',
          body: 'Tout démarre dans le compositeur avec Terminus 1 actif par défaut :',
          bullets: [
            'Mode Instantané (par défaut) : Thinking désactivé (`reasoning_effort: none`) pour des appels d’outils et des réponses rapides.',
            'Mode Thinking : Activez le bouton Thinking avant une analyse complexe afin de suivre la chaîne de raisonnement.',
            'Calcul exact (<1 ms) : Pourcentages, taxes, mensualités et conversions passent par la calculatrice déterministe locale.',
          ],
        },
        {
          heading: 'Bus de capacités à préfixe figé',
          bullets: [
            'Cinq outils uniformes suffisent : `workspace`, `calculate`, `web_lookup`, `connector` et `search_docs` (PDF).',
            'Les e-mails volumineux sont archivés dans Workspace (`emails/*.md`) pour préserver la fenêtre de 4 096 tokens.',
          ],
        },
      ],
    },
    {
      id: 'quickstart',
      navLabel: '2. Démarrage rapide',
      title: '2. Vos 60 premières secondes sur Mac et mobile',
      summary:
        'Envoyez un message, joignez des documents ou cliquez sur l’un des quatre Cowork Playbooks sous le champ de saisie.',
      sections: [
        {
          heading: 'Compositeur et pièces jointes',
          bullets: [
            'Appuyez sur `+` pour joindre des PDF (indexés localement pour `search_docs`), des images ou des fichiers texte/code.',
            'Sur l’écran d’accueil vide, cliquez sur `Check Bookings`, `Email → Calendar`, `Expense CSV & GST` ou `Drive / URL Brief` pour pré-remplir un scénario.',
            'Activez Settings → Developer Mode pour afficher le TTFT, le débit `tok/s` et le débogage du prompt.',
          ],
        },
        {
          heading: 'Barre supérieure',
          bullets: [
            'Workspace : Ouvre le panneau latéral sur Mac ou plein écran sur Android pour vos fichiers `.md`, `.csv` et `.html`.',
            'Connect : Affiche un point vert et le nombre d’intégrations actives (Google Workspace).',
            'Sélecteur Terminus 1 : Permet de basculer entre les modèles locaux disponibles.',
          ],
        },
      ],
    },
    {
      id: 'connections',
      navLabel: '3. Connecter Google',
      title: '3. Connecter vos applications (zéro serveur tiers)',
      summary:
        'Demandez à Terminus 1 de consulter votre agenda, trouver des créneaux libres, lire Gmail ou déplacer un rendez-vous directement depuis votre appareil.',
      callout:
        'Aucun serveur intermédiaire : vos jetons OAuth restent strictement dans le stockage local de l’appareil.',
      sections: [
        {
          heading: 'Google Workspace (Calendar, Gmail, Tasks, Drive, Contacts)',
          bullets: [
            'Cliquez sur Connect dans l’en-tête (ou Workspace → Connections).',
            'Mac / Web : Saisissez votre Google Web OAuth Client ID puis cliquez sur Sign in via Google Identity Services.',
            'Android / Tests : Ouvrez « Paste access token instead », collez votre jeton Bearer (`ya29.…`) et validez avec Connect Token.',
            'Le badge vert Connected confirme le compte actif ; déconnectez-le en un clic.',
          ],
        },
      ],
    },
    {
      id: 'safety',
      navLabel: '4. Validation humaine et sécurité',
      title: '4. Lecture automatique vs. Porte de confirmation',
      summary:
        'Les lectures s’exécutent immédiatement ; toute modification, création de brouillon, paiement ou ouverture d’application externe attend votre validation explicite.',
      safetyRows: [
        {
          capability: 'Liste Calendar et créneaux libres',
          mode: 'auto',
          detail: 'Lit les événements à venir ou disponibilités en ne conservant que les champs utiles.',
        },
        {
          capability: 'Créer / Modifier / Supprimer dans Calendar',
          mode: 'confirm',
          detail: 'Affiche titre, horaire formaté, lieu et Event ID sur une carte de confirmation avant toute requête.',
        },
        {
          capability: 'Recherche Gmail et lecture MIME',
          mode: 'auto',
          detail: 'Décode le MIME Base64URL, supprime les citations superflues et archive les longs messages dans Workspace.',
        },
        {
          capability: 'Brouillon Gmail / WhatsApp / Maps / UPI',
          mode: 'confirm',
          detail: 'Présente destinataire, objet, montant ou contenu exact et attend votre clic sur Confirm.',
        },
        {
          capability: 'Export Drive Docs/Sheets & liste Tasks',
          mode: 'auto',
          detail: 'Exporte Google Docs en Markdown ou Sheets en CSV directement dans Workspace.',
        },
        {
          capability: 'Calculatrice, Météo & Minuteur',
          mode: 'auto',
          detail: 'Exécute calculs exacts, prévisions Open-Meteo et minuteurs sans interruption.',
        },
      ],
      sections: [
        {
          heading: 'Personnaliser la validation',
          body: 'Dans Settings → Developer Mode → Tools ou Connections (pour Google Tasks), ajustez finement les confirmations par outil.',
        },
      ],
    },
    {
      id: 'workspace',
      navLabel: '5. Workspace et livrables',
      title: '5. Espace Workspace — Tableaux, listes et widgets',
      summary:
        'Transformez vos échanges en fichiers exploitables, éditables et réinjectables dans le contexte.',
      sections: [
        {
          heading: 'Aperçus riches (Preview / Raw / Edit)',
          bullets: [
            'Tableurs `.csv` : Affiche les lignes numérotées et calcule automatiquement la somme (`Sum`) des colonnes numériques.',
            'Notes `.md` : Les cases à cocher `- [ ]` sont cliquables en mode Preview et sauvegardées instantanément.',
            'Widgets `.html` : Exécute des tableaux de bord autonomes dans une iframe sandbox sécurisée.',
          ],
        },
        {
          heading: 'Synchroniser, épingler et exporter',
          bullets: [
            'Pin to Chat : Épingle un fichier dans le contexte actif de toutes les réponses suivantes.',
            'Link Mac Folder : Sur Chromium desktop, liez un dossier local pour écrire directement sur le disque.',
            'Importer & Exporter : Chargez ou partagez des fichiers `.md`, `.csv`, `.txt`, `.json` ou `.html`.',
          ],
        },
      ],
    },
    {
      id: 'prompts',
      navLabel: '6. Recettes de prompts',
      title: '6. Prompts éprouvés (lancement en un clic)',
      summary: 'Cliquez sur « Essayer ce prompt » pour charger immédiatement une recette dans le compositeur.',
      recipes: [
        {
          title: 'Vérifier réservations et créneaux',
          tag: 'Agenda lecture',
          prompt:
            'Consulte mes rendez-vous Google Calendar et mes créneaux libres d’une heure demain, puis résume-les.',
          explanation: 'Enchaîne `calendar.list` et `calendar.free_slots` avec sortie compacte.',
        },
        {
          title: 'Déplacer une réunion en sécurité',
          tag: 'Validation',
          prompt: 'Déplace ma réunion Team Sync de demain à 16h00.',
          explanation: 'Repère l’identifiant d’événement et demande confirmation avant le PATCH.',
        },
        {
          title: 'E-mail → Calendrier',
          tag: 'Multi-étapes',
          prompt:
            'Cherche dans mon Gmail une confirmation de vol ou d’hôtel et prépare un événement Google Calendar avec la référence.',
          explanation: 'Extrait le texte MIME nettoyé puis propose une carte `calendar.create` à valider.',
        },
        {
          title: 'Tableau de dépenses + TVA 18%',
          tag: 'Calcul + CSV',
          prompt:
            'Calcule le total + 18% de taxe sur Hôtel 3200, Taxi 850 et Dîner 1300, puis enregistre expenses.csv dans workspace.',
          explanation: 'Calcule au centime près via `calculate` et crée un CSV avec ligne Sum.',
        },
        {
          title: 'Notes épinglées → Plan d’action',
          tag: 'Workspace + Pin',
          prompt:
            'Transforme mes notes épinglées en plan d’action `- [ ]` enregistré dans brief.md dans workspace.',
          explanation: 'Crée une checklist Markdown interactive persistante.',
        },
      ],
      sections: [
        {
          heading: 'Astuce pour le modèle 1.57B',
          body: 'Donnez des noms précis (dates, fichiers comme `expenses.csv`) et ouvrez `+ New Thread` lors d’un changement de sujet pour garder un cache KV rapide et propre.',
        },
      ],
    },
    {
      id: 'fieldguide',
      navLabel: '7. Hors ligne et dépannage',
      title: '7. Matrice hors ligne et guide de dépannage',
      summary: 'Identifiez les fonctions autonomes et résolvez les blocages courants.',
      sections: [
        {
          heading: 'Hors ligne vs. En ligne',
          bullets: [
            '100% hors ligne : Chat et raisonnement Terminus 1, Workspace `.md`/`.csv`/`.html`, Pin to Chat, calculatrice, RAG PDF local (`search_docs`), minuteurs et `tasks.md`.',
            'Connexion requise : Google Calendar, Gmail, Tasks, Drive, Contacts, météo Open-Meteo et `web_lookup`.',
          ],
        },
        {
          heading: 'Dépannage rapide',
          bullets: [
            'Port local (`11434` vs `11435`) : Si Ollama n’a aucun modèle sur `11434`, Compact bascule automatiquement vers `127.0.0.1:11435`. Vérifiez via Settings → Refresh Models.',
            'Jeton Google expiré : Les jetons navigateur durent ~60 min ; cliquez sur Connect pour réautoriser.',
            'Latence après une longue session : Démarrez `+ New Thread` et n’épinglez que les fichiers utiles.',
          ],
        },
      ],
    },
  ],
};
