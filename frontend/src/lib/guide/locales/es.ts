import type { GuideContent } from '@/lib/guide/guideTypes';

export const GUIDE_ES: GuideContent = {
  code: 'es',
  dir: 'ltr',
  guideName: 'Guía del Autoestopista para Compact',
  tagline: 'Manual práctico y local-first de coworking para Terminus 1 en Mac y teléfono.',
  epigraph: 'QUE NO CUNDA EL PÁNICO (DON’T PANIC)',
  labels: {
    backToChat: 'Volver al chat',
    languageLabel: 'Idioma',
    searchPlaceholder: 'Buscar instrucciones, conectores o prompts…',
    allChapters: 'Todas las secciones',
    saveToWorkspace: 'Guardar en Workspace',
    savedToWorkspace: 'Guardado en Workspace',
    tryPrompt: 'Probar prompt',
    autoBadge: 'Automático',
    confirmBadge: 'Confirmación',
    capabilityCol: 'Acción / Servicio',
    gateCol: 'Modo de seguridad',
    behaviorCol: 'Qué ocurre',
    noMatches: 'Ninguna sección coincide con tu búsqueda. Limpia el filtro o cambia de capítulo.',
    loadingLocale: 'Cargando idioma de la guía…',
    footerNote: 'Incluida localmente para uso 100% sin conexión en Mac y Android.',
  },
  chapters: [
    {
      id: 'overview',
      navLabel: '1. Filosofía y arquitectura',
      title: '1. Bienvenido a Compact — Tu copiloto de bolsillo',
      summary:
        'Compact ejecuta Terminus 1 (modelo cuantizado de 1.57B) directamente en tu dispositivo para que tus borradores, cálculos, PDFs y archivos de Workspace funcionen sin depender de la nube — mientras te conectas en vivo a Google Workspace cuando quieras.',
      callout:
        'Por qué es veloz en móviles: Compact fija solo 4–5 esquemas de herramientas en un prefijo KV congelado (~98% reutilización de caché) y recorta el JSON verboso de Google en más de un 90% fuera de la ventana del modelo.',
      sections: [
        {
          heading: 'Inteligencia local primero',
          body: 'Todo comienza en el compositor con Terminus 1 activo por defecto:',
          bullets: [
            'Modo Instantáneo (predeterminado): Thinking desactivado (`reasoning_effort: none`) para enrutar herramientas y responder a máxima velocidad.',
            'Modo Thinking: Activa la píldora Thinking antes de análisis profundos o depuración para inspeccionar el razonamiento paso a paso.',
            'Cálculo exacto (<1 ms): Impuestos, intereses EMI, porcentajes y conversiones de unidades se envían a la calculadora determinista local.',
          ],
        },
        {
          heading: 'Bus de capacidades de prefijo fijo',
          bullets: [
            'Cinco herramientas uniformes cubren todo el sistema: `workspace`, `calculate`, `web_lookup`, `connector` y `search_docs` (cuando hay PDFs).',
            'Los correos extensos se archivan automáticamente en Workspace (`emails/*.md`) conservando solo resúmenes densos en los 4,096 tokens.',
          ],
        },
      ],
    },
    {
      id: 'quickstart',
      navLabel: '2. Inicio rápido',
      title: '2. Primeros 60 segundos en Mac y teléfono',
      summary:
        'Escribe directamente en el chat, adjunta documentos o pulsa uno de los cuatro Cowork Playbooks bajo el compositor.',
      sections: [
        {
          heading: 'Controles del compositor y adjuntos',
          bullets: [
            'Pulsa `+` para adjuntar PDFs (indexados localmente para `search_docs`), imágenes o archivos de texto/código.',
            'En la pantalla inicial vacía, usa `Check Bookings`, `Email → Calendar`, `Expense CSV & GST` o `Drive / URL Brief` para rellenar flujos listos para usar.',
            'Activa Settings → Developer Mode para ver métricas en vivo de TTFT, velocidad `tok/s` e inspección de payloads.',
          ],
        },
        {
          heading: 'Botones superiores',
          bullets: [
            'Workspace: Abre el panel lateral en Mac o vista completa en Android para archivos `.md`, `.csv` y `.html`.',
            'Connect: Muestra un indicador verde y el conteo cuando Google Workspace está conectado.',
            'Selector Terminus 1: Cambia entre modelos locales detectados.',
          ],
        },
      ],
    },
    {
      id: 'connections',
      navLabel: '3. Conectar Google',
      title: '3. Conexiones en vivo (sin servidor intermedio)',
      summary:
        'Permite que Terminus 1 consulte reservas, huecos libres, busque en Gmail o actualice eventos directamente desde tu dispositivo.',
      callout:
        'Cero backend intermedio: Tus tokens OAuth permanecen únicamente en el almacenamiento local de tu dispositivo.',
      sections: [
        {
          heading: 'Google Workspace (Calendar, Gmail, Tasks, Drive, Contacts)',
          bullets: [
            'Pulsa Connect en la cabecera (o Workspace → Connections).',
            'Mac / Web de escritorio: Introduce tu Google Web OAuth Client ID y haz clic en Sign in para autorizar con Google Identity Services.',
            'Android / Pruebas: Selecciona "Paste access token instead", pega tu token Bearer (`ya29.…`) y pulsa Connect Token.',
            'Verifica la insignia verde Connected y tu correo; puedes desconectar en cualquier momento con un toque.',
          ],
        },
      ],
    },
    {
      id: 'safety',
      navLabel: '4. Puerta de confirmación y seguridad',
      title: '4. Lectura automática vs. Confirmación humana',
      summary:
        'Las lecturas ocurren al instante; cualquier acción que modifique datos, cree borradores, inicie pagos o abra aplicaciones externas se detiene hasta que pulses Confirm.',
      safetyRows: [
        {
          capability: 'Listar Calendar y huecos libres',
          mode: 'auto',
          detail: 'Consulta eventos próximos o intervalos libres proyectando únicamente los campos clave.',
        },
        {
          capability: 'Crear / Reprogramar / Eliminar en Calendar',
          mode: 'confirm',
          detail: 'Muestra título, fecha/hora, ubicación e Event ID en una tarjeta de aprobación antes de enviar cambios.',
        },
        {
          capability: 'Buscar en Gmail y leer MIME',
          mode: 'auto',
          detail: 'Decodifica MIME Base64URL, limpia citas repetidas y archiva cuerpos extensos en Workspace.',
        },
        {
          capability: 'Borrador Gmail / WhatsApp / Maps / UPI',
          mode: 'confirm',
          detail: 'Previsualiza destinatario, asunto, importe o mensaje y espera tu confirmación explícita.',
        },
        {
          capability: 'Exportar Drive Docs/Sheets y listar Tasks',
          mode: 'auto',
          detail: 'Convierte Docs a Markdown o Sheets a CSV directamente en Workspace.',
        },
        {
          capability: 'Calculadora, Clima y Temporizador',
          mode: 'auto',
          detail: 'Ejecuta cálculos locales, pronósticos Open-Meteo y temporizadores.',
        },
      ],
      sections: [
        {
          heading: 'Personalización de confirmaciones',
          body: 'En Settings → Developer Mode → Tools o en Connections (para Google Tasks) puedes ajustar qué herramientas requieren confirmación.',
        },
      ],
    },
    {
      id: 'workspace',
      navLabel: '5. Workspace y artefactos',
      title: '5. Espacio de trabajo Cowork — Tablas, listas y widgets',
      summary:
        'Convierte respuestas en entregables reales que puedes previsualizar, editar, fijar al contexto del chat o exportar.',
      sections: [
        {
          heading: 'Vistas interactivas (Preview / Raw / Edit)',
          bullets: [
            'Hojas `.csv`: Muestra filas numeradas y calcula automáticamente la suma (`Sum`) de columnas numéricas.',
            'Notas `.md`: Las casillas `- [ ]` son interactivas; márcalas en Preview y se guardan al instante.',
            'Widgets `.html`: Ejecuta paneles interactivos aislados dentro de un iframe sandbox seguro.',
          ],
        },
        {
          heading: 'Sincronizar, fijar y exportar',
          bullets: [
            'Pin to Chat: Fija el archivo activo como contexto persistente en los siguientes turnos.',
            'Link Mac Folder: En Chromium de escritorio, vincula una carpeta local en disco para lectura y escritura directa.',
            'Importar / Exportar: Carga o comparte archivos `.md`, `.csv`, `.txt`, `.json` y `.html` en Mac o móvil.',
          ],
        },
      ],
    },
    {
      id: 'prompts',
      navLabel: '6. Recetario de prompts',
      title: '6. Flujos listos para usar (Pulsa para probar)',
      summary: 'Pulsa "Probar prompt" en cualquiera de estas recetas para cargarla en el compositor.',
      recipes: [
        {
          title: 'Revisar agenda y huecos libres',
          tag: 'Calendar lectura',
          prompt:
            'Consulta mis reservas en Google Calendar y huecos libres de 1 hora para mañana y resúmelos.',
          explanation: 'Combina `calendar.list` y `calendar.free_slots` con proyección compacta.',
        },
        {
          title: 'Reprogramar con seguridad',
          tag: 'Confirmación',
          prompt: 'Reprograma mi reunión Team Sync de mañana a las 4:00 PM.',
          explanation: 'Identifica el Event ID exacto y espera tu clic en Confirm antes de enviar PATCH.',
        },
        {
          title: 'Correo → Calendario',
          tag: 'Multipaso',
          prompt:
            'Busca en mi Gmail confirmaciones de vuelo u hotel y prepara un evento de Google Calendar con el código de reserva.',
          explanation: 'Extrae el texto limpio de Gmail y prepara la tarjeta de aprobación `calendar.create`.',
        },
        {
          title: 'Tabla de gastos + 18% IVA/GST',
          tag: 'Cálculo + CSV',
          prompt:
            'Calcula el 18% sobre Hotel 3200, Taxi 850 y Cena 1300 y guarda expenses.csv en workspace.',
          explanation: 'Usa la calculadora exacta y crea una tabla `.csv` con suma automática.',
        },
        {
          title: 'Notas fijadas → Plan accionable',
          tag: 'Workspace + Pin',
          prompt:
            'Convierte mis notas fijadas en una lista de tareas `- [ ]` y guárdala como brief.md en workspace.',
          explanation: 'Genera una lista Markdown interactiva persistente.',
        },
      ],
      sections: [
        {
          heading: 'Consejo para modelos compactos 1.57B',
          body: 'Sé concreto con nombres de archivo (`expenses.csv`, `brief.md`), títulos y fechas, y abre `+ New Thread` al cambiar de tema para conservar la máxima precisión del caché KV.',
        },
      ],
    },
    {
      id: 'fieldguide',
      navLabel: '7. Modo sin conexión y diagnóstico',
      title: '7. Guía de campo — Sin conexión y solución de problemas',
      summary: 'Verifica rápidamente qué funciona sin red y cómo resolver fallos comunes.',
      sections: [
        {
          heading: 'Funciones sin conexión vs. en línea',
          bullets: [
            '100% sin conexión: Chat con Terminus 1, artefactos Workspace, Pin to Chat, calculadora, búsqueda local en PDF (`search_docs`), temporizadores y `tasks.md` local.',
            'Requiere red: Google Calendar, Gmail, Tasks, Drive, Contacts, clima Open-Meteo y `web_lookup`.',
          ],
        },
        {
          heading: 'Soluciones rápidas',
          bullets: [
            'Puerto local (`11434` vs `11435`): Si Ollama tiene 0 modelos, Compact detecta automáticamente `127.0.0.1:11435`. Verifica la URL en Settings → Refresh Models.',
            'Token Google caducado: Los tokens de navegador suelen durar ~60 min; vuelve a pulsar Connect en la barra superior para renovar.',
            'Hilo lento tras muchos turnos: Abre `+ New Thread` y fija solo 1 o 2 archivos esenciales en Workspace.',
          ],
        },
      ],
    },
  ],
};
