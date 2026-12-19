import type { GuideContent } from '@/lib/guide/guideTypes';

export const GUIDE_HI: GuideContent = {
  code: 'hi',
  dir: 'ltr',
  guideName: 'कॉम्पैक्ट की हिचहाइकर गाइड (Hitchhiker’s Guide to Compact)',
  tagline: 'Mac और Android फ़ोन पर Terminus 1 के लिए तेज़, लोकल-फ़र्स्ट को-वर्क हैंडबुक।',
  epigraph: 'घबराएं नहीं (DON’T PANIC)',
  labels: {
    backToChat: 'चैट पर लौटें',
    languageLabel: 'भाषा',
    searchPlaceholder: 'निर्देश, कनेक्टर या प्रॉम्प्ट खोजें…',
    allChapters: 'सभी अध्याय',
    saveToWorkspace: 'Workspace में सहेजें',
    savedToWorkspace: 'Workspace में सहेजा गया',
    tryPrompt: 'प्रॉम्प्ट आज़माएँ',
    autoBadge: 'स्वतः चलें',
    confirmBadge: 'पुष्टि गेट',
    capabilityCol: 'क्रिया / सेवा',
    gateCol: 'सुरक्षा मोड',
    behaviorCol: 'क्या होता है',
    noMatches: 'इस खोज से कोई अनुभाग मेल नहीं खाता। फ़िल्टर साफ़ करें या अध्याय बदलें।',
    loadingLocale: 'गाइड भाषा लोड हो रही है…',
    footerNote: 'Mac और Android पर 100% ऑफ़लाइन उपयोग के लिए लोकल रूप से बंडल किया गया।',
  },
  chapters: [
    {
      id: 'overview',
      navLabel: '1. दर्शन और आर्किटेक्चर',
      title: '1. Compact में आपका स्वागत है — आपका पॉकेट को-वर्कर',
      summary:
        'Compact सीधे आपके डिवाइस पर Terminus 1 (1.57B क्वांटाइज़्ड मॉडल) चलाता है, ताकि निजी ड्राफ़्ट, गणना, PDF और वर्कस्पेस फ़ाइलें बिना क्लाउड निर्भरता के काम करें — और ज़रूरत पड़ने पर Google Workspace से सीधे जुड़ सकें।',
      callout:
        'फ़ोन पर तेज़ क्यों चलता है: Compact फ़्रोज़न KV प्रीफ़िक्स में केवल 4–5 मुख्य टूल स्कीमा पिन रखता है (~98% प्रीफ़िक्स कैश पुन: उपयोग) और बड़े Google JSON को मॉडल मेमोरी से बाहर ~90%+ संकुचित करता है।',
      sections: [
        {
          heading: 'पहले लोकल इंटेलिजेंस',
          body: 'सब कुछ Composer में डिफ़ॉल्ट रूप से चुने गए Terminus 1 से शुरू होता है:',
          bullets: [
            'इंस्टेंट मोड (डिफ़ॉल्ट): Thinking बंद रहती है (`reasoning_effort: none`) ताकि टूल रूटिंग और उत्तर अधिकतम गति से स्ट्रीम हों।',
            'Thinking मोड: जटिल विश्लेषण या डिबगिंग से पहले Thinking बटन चालू करें ताकि मॉडल की तर्क-श्रृंखला दिखे।',
            'सटीक गणना (<1 ms): GST/EMI कर, प्रतिशत और इकाई रूपांतरण अनुमान लगाने के बजाय सीधे लोकल कैलकुलेटर में चलते हैं।',
          ],
        },
        {
          heading: 'स्प्लिट-प्रीफ़िक्स कैपेबिलिटी बस',
          bullets: [
            'पाँच एकरूप टूल पूरा वर्कस्पेस संभालते हैं: `workspace`, `calculate`, `web_lookup`, `connector`, और PDF-आधारित `search_docs`।',
            'बहुत बड़े ईमेल स्वतः Workspace (`emails/*.md`) में संग्रहीत हो जाते हैं और 4,096-टोकन विंडो में केवल सार बचता है।',
          ],
        },
      ],
    },
    {
      id: 'quickstart',
      navLabel: '2. त्वरित शुरुआत',
      title: '2. Mac और फ़ोन पर पहले 60 सेकंड',
      summary:
        'सीधे संदेश भेजें, दस्तावेज़ जोड़ें, या Composer के नीचे दिए चार Cowork Playbooks में से किसी पर टैप करें।',
      sections: [
        {
          heading: 'Composer नियंत्रण और अटैचमेंट',
          bullets: [
            '`+` आइकन पर टैप कर PDF (लोकल `search_docs` RAG में इंडेक्स), छवियाँ, या टेक्स्ट/कोड फ़ाइलें जोड़ें।',
            'खाली होम स्क्रीन पर `Check Bookings`, `Email → Calendar`, `Expense CSV & GST` और `Drive / URL Brief` बटन से तैयार प्रॉम्प्ट भरें।',
            'लाइव TTFT, `tok/s` गति और प्रॉम्प्ट डीबग देखने के लिए Settings → Developer Mode चालू करें।',
          ],
        },
        {
          heading: 'हेडर नियंत्रण',
          bullets: [
            'Workspace: Mac पर स्प्लिट पैन और Android पर फ़ुल-स्क्रीन शीट खोलता है (`.md`, `.csv`, `.html`)।',
            'Connect: Google Workspace जुड़ने पर हरा बिंदु व गिनती दिखाता है।',
            'Terminus 1 ड्रॉपडाउन: उपलब्ध लोकल GGUF मॉडल के बीच स्विच करें।',
          ],
        },
      ],
    },
    {
      id: 'connections',
      navLabel: '3. Google कनेक्ट करें',
      title: '3. लाइव ऐप्स जोड़ें (शून्य बैकएंड)',
      summary:
        'Terminus 1 से अपने डिवाइस से सीधे कैलेंडर बुकिंग देखने, स्लॉट जाँचने, Gmail खोजने या इवेंट अपडेट करने को कहें।',
      callout:
        'कोई मध्यस्थ सर्वर नहीं: आपका OAuth टोकन केवल आपके डिवाइस के लोकल स्टोरेज में रहता है।',
      sections: [
        {
          heading: 'Google Workspace (Calendar, Gmail, Tasks, Drive, Contacts)',
          bullets: [
            'शीर्ष हेडर में Connect (या Workspace → Connections) दबाएँ।',
            'Mac / डेस्कटॉप वेब: Google Web OAuth Client ID दर्ज कर Sign in क्लिक करें और आवश्यक अनुमतियाँ दें।',
            'Android / परीक्षण: "Paste access token instead" खोलें, वैध Bearer टोकन (`ya29.…`) पेस्ट करें और Connect Token दबाएँ।',
            'हरा Connected बैज व ईमेल जांचें; एक टैप से कभी भी डिस्कनेक्ट करें।',
          ],
        },
      ],
    },
    {
      id: 'safety',
      navLabel: '4. क्रिया और सुरक्षा गेट',
      title: '4. ऑटो-रीड बनाम मानव पुष्टि गेट',
      summary:
        'पढ़ने वाले कार्य मिलीसेकंड में स्वतः चलते हैं; डेटा बदलने, ड्राफ़्ट लिखने, भुगतान करने या बाहरी ऐप खोलने से पहले ऐप पुष्टि कार्ड पर रुकता है।',
      safetyRows: [
        {
          capability: 'Calendar सूची और खाली स्लॉट',
          mode: 'auto',
          detail: 'आगामी इवेंट या 30–60 मिनट के खाली समय पढ़कर केवल मुख्य फ़ील्ड दिखाता है।',
        },
        {
          capability: 'Calendar बनाएँ / समय बदलें / हटाएँ',
          mode: 'confirm',
          detail: 'Google Calendar बदलने से पहले शीर्षक, समय, स्थान और Event ID कार्ड पर दिखाता है।',
        },
        {
          capability: 'Gmail खोज और MIME पठन',
          mode: 'auto',
          detail: 'Base64URL ईमेल डिकोड करता है, उद्धृत शोर हटाता है और लंबे संदेश Workspace में सहेजता है।',
        },
        {
          capability: 'Gmail ड्राफ़्ट / WhatsApp / Maps / UPI',
          mode: 'confirm',
          detail: 'प्राप्तकर्ता, विषय, राशि (`₹`) या संदेश दिखाकर आपकी स्पष्ट मंजूरी की प्रतीक्षा करता है।',
        },
        {
          capability: 'Drive Docs/Sheets निर्यात और Tasks सूची',
          mode: 'auto',
          detail: 'Docs को Markdown या Sheets को CSV के रूप में सीधे Workspace में लाता है।',
        },
        {
          capability: 'कैलकुलेटर, मौसम और टाइमर',
          mode: 'auto',
          detail: 'सटीक गणित, मौसम पूर्वानुमान और काउंटडाउन टाइमर तुरंत चलाता है।',
        },
      ],
      sections: [
        {
          heading: 'पुष्टि नियम बदलना',
          body: 'Settings → Developer Mode → Tools या Connections में जाकर आप टूल या Google Tasks म्यूटेशन की पुष्टि सेटिंग नियंत्रित कर सकते हैं।',
        },
      ],
    },
    {
      id: 'workspace',
      navLabel: '5. Workspace और कलाकृतियाँ',
      title: '5. Cowork Workspace — तालिकाएँ, चेकलिस्ट और विजेट',
      summary:
        'बातचीत को जीवंत फ़ाइलों में बदलें जिन्हें आप तुरंत देख, संपादित, चैट में पिन और एक्सपोर्ट कर सकें।',
      sections: [
        {
          heading: 'स्मार्ट पूर्वावलोकन (Preview / Raw / Edit)',
          bullets: [
            'स्प्रेडशीट (`.csv`): क्रमांकित तालिका दिखाता है और फ़ुटर में स्वतः संख्यात्मक योग (`Sum`) जोड़ता है।',
            'एक्शन ब्रीफ़ (`.md`): `- [ ]` चेकबॉक्स क्लिक करने पर तुरंत पूरे/अधूरे के रूप में फ़ाइल में सेव होते हैं।',
            'विज़ुअल विजेट (`.html`): सुरक्षित सैंडबॉक्स iframe में इंटरैक्टिव मिनी-डैशबोर्ड दिखाता है।',
          ],
        },
        {
          heading: 'सिंक, पिन और एक्सपोर्ट',
          bullets: [
            'Pin to Chat: चुनी हुई फ़ाइल को आगे के हर उत्तर के लिए पिन संदर्भ में जोड़ता है।',
            'Link Mac Folder: डेस्कटॉप Chromium पर किसी स्थानीय फ़ोल्डर से फ़ाइलें सीधे सिंक करें।',
            'Import / Export / Share: फ़ोन व Mac पर `.md`, `.csv`, `.txt`, `.json`, `.html` आयात और साझा करें।',
          ],
        },
      ],
    },
    {
      id: 'prompts',
      navLabel: '6. तैयार प्रॉम्प्ट प्लेबुक',
      title: '6. आज़माए हुए प्रॉम्प्ट (एक क्लिक में चलाएँ)',
      summary: 'नीचे दिए किसी भी उदाहरण पर "प्रॉम्प्ट आज़माएँ" दबाकर तुरंत Composer में भरें।',
      recipes: [
        {
          title: 'बुकिंग और खाली समय देखें',
          tag: 'कैलेंडर रीड',
          prompt: 'कल के लिए मेरी Google Calendar बुकिंग और खाली स्लॉट देखें और संक्षेप में बताएं।',
          explanation: '`calendar.list` और `calendar.free_slots` को संक्षिप्त प्रोजेक्शन के साथ चलाता है।',
        },
        {
          title: 'पुष्टि के साथ मीटिंग समय बदलें',
          tag: 'पुष्टि गेट',
          prompt: 'मेरी कल की Team Sync मीटिंग को शाम 4:00 बजे पर पुनर्निर्धारित करें।',
          explanation: 'सही इवेंट खोजता है और PATCH भेजने से पहले पुष्टि कार्ड पर रुकता है।',
        },
        {
          title: 'ईमेल → कैलेंडर सिंक',
          tag: 'मल्टी-स्टेप',
          prompt: 'मेरे Gmail में फ़्लाइट या होटल बुकिंग ईमेल खोजें और PNR के साथ Google Calendar इवेंट तैयार करें।',
          explanation: 'डिकोड किए गए MIME पाठ से जानकारी निकालकर `calendar.create` कार्ड बनाता है।',
        },
        {
          title: 'खर्च तालिका + 18% GST गणना',
          tag: 'गणना + CSV',
          prompt: 'Hotel 3200, Cab 850 और Dinner 1300 का कुल व 18% GST निकालें और workspace में expenses.csv सहेजें।',
          explanation: 'सटीक कैलकुलेटर और स्वचालित Sum वाली `.csv` फ़ाइल बनाता है।',
        },
        {
          title: 'नोट्स → इंटरैक्टिव चेकलिस्ट',
          tag: 'Workspace + पिन',
          prompt: 'मेरी पिन की गई फ़ाइल से `- [ ]` कार्यसूची के साथ brief.md workspace में सहेजें।',
          explanation: 'क्लिक करने योग्य Markdown कार्यसूची तैयार करता है।',
        },
      ],
      sections: [
        {
          heading: '1.57B मॉडल के लिए उपयोगी सुझाव',
          body: 'प्रॉम्प्ट में स्पष्ट नाम, तारीख़ और फ़ाइल नाम (जैसे `expenses.csv`) लिखें, और नया विषय शुरू करते समय `+ New Thread` चुनें ताकि KV कैश हल्का रहे।',
        },
      ],
    },
    {
      id: 'fieldguide',
      navLabel: '7. ऑफ़लाइन और समस्या निवारण',
      title: '7. ऑफ़लाइन क्षमता और समस्या निवारण',
      summary: 'लोकल पोर्ट, टोकन समाप्ति और संदर्भ सीमा को तुरंत ठीक करें।',
      sections: [
        {
          heading: 'ऑफ़लाइन बनाम ऑनलाइन',
          bullets: [
            '100% ऑफ़लाइन: Terminus 1 चैट/रीज़निंग, Workspace `.md`/`.csv`/`.html`, Pin to Chat, कैलकुलेटर, PDF RAG (`search_docs`), टाइमर और लोकल `tasks.md`।',
            'इंटरनेट / LAN आवश्यक: Google Calendar/Gmail/Tasks/Drive/Contacts, Open-Meteo मौसम और `web_lookup`।',
          ],
        },
        {
          heading: 'त्वरित समाधान',
          bullets: [
            'लोकल पोर्ट (`11434` बनाम `11435`): यदि Ollama में 0 मॉडल हैं तो Compact स्वतः `127.0.0.1:11435` जाँचता है। Settings में URL जाँचकर Refresh Models दबाएँ।',
            'Google टोकन समाप्त: ब्राउज़र OAuth टोकन लगभग 60 मिनट चलते हैं; हेडर में Connect खोलकर पुनः साइन-इन या नया टोकन पेस्ट करें।',
            'लंबी चैट के बाद धीमी गति: `+ New Thread` खोलें और केवल आवश्यक 1–2 फ़ाइलें Pin करें।',
          ],
        },
      ],
    },
  ],
};
