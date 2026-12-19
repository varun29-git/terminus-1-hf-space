import type { GuideContent } from '@/lib/guide/guideTypes';

export const GUIDE_ZH: GuideContent = {
  code: 'zh',
  dir: 'ltr',
  guideName: 'Compact 漫游指南（Hitchhiker’s Guide to Compact）',
  tagline: '面向 Mac 与手机端 Terminus 1 的极速、本地优先智能协作手册。',
  epigraph: '不要恐慌（DON’T PANIC）',
  labels: {
    backToChat: '返回对话',
    languageLabel: '语言',
    searchPlaceholder: '搜索使用说明、连接器或提示词…',
    allChapters: '全部章节',
    saveToWorkspace: '保存到 Workspace',
    savedToWorkspace: '已保存到 Workspace',
    tryPrompt: '试用提示词',
    autoBadge: '自动执行',
    confirmBadge: '确认门控',
    capabilityCol: '操作 / 服务',
    gateCol: '安全模式',
    behaviorCol: '实际行为',
    noMatches: '未找到匹配的章节。请清空搜索框或切换章节。',
    loadingLocale: '正在加载指南语言…',
    footerNote: '已本地打包，可在 Mac 与 Android 上 100% 离线阅读。',
  },
  chapters: [
    {
      id: 'overview',
      navLabel: '1. 设计理念与架构',
      title: '1. 欢迎使用 Compact — 口袋里的智能协作者',
      summary:
        'Compact 直接在你的设备上运行 Terminus 1（量化 1.57B 模型），让私人草稿、数学计算、PDF 检索和 Workspace 文件无需依赖云端即可运行，同时也能直接双向连接 Google Workspace。',
      callout:
        '为何在手机上依然流畅：Compact 仅将 4–5 个核心工具定义固定在 KV 缓存前缀中（~98% 缓存命中），并在进入模型上下文前对冗长的 Google JSON 压缩 90% 以上。',
      sections: [
        {
          heading: '本地智能优先',
          body: '一切从默认选中的 Terminus 1 输入框开始：',
          bullets: [
            '即时模式（默认）：关闭 Thinking（`reasoning_effort: none`），实现最快的工具路由与流式响应。',
            'Thinking 推理模式：遇到复杂分析或排查问题时点击 Thinking 按钮，即可展开完整推理步骤。',
            '精确计算（<1 ms）：税费、分期 EMI、百分比与单位换算会自动路由至本地确定性计算器，避免心算误差。',
          ],
        },
        {
          heading: '固定前缀能力总线',
          bullets: [
            '五个统一工具覆盖全域能力：`workspace`、`calculate`、`web_lookup`、`connector` 与 PDF 专用 `search_docs`。',
            '超长邮件会自动归档至 Workspace（`emails/*.md`），在 4,096 token 窗口中只保留高密度摘要。',
          ],
        },
      ],
    },
    {
      id: 'quickstart',
      navLabel: '2. 快速上手',
      title: '2. Mac 与手机端的最初 60 秒',
      summary: '直接发送问题、点击 `+` 添加附件，或轻触输入框下方的四个 Cowork Playbooks 快捷模板。',
      sections: [
        {
          heading: '输入栏与附件',
          bullets: [
            '点击 `+` 可附加 PDF（自动构建本地 `search_docs` RAG 分块索引）、图片（视觉识别）或文本/代码文件。',
            '空白主页提供四个一键场景：`Check Bookings`、`Email → Calendar`、`Expense CSV & GST` 和 `Drive / URL Brief`。',
            '在 Settings → Developer Mode 中可实时查看首字延迟 TTFT、`tok/s` 生成速度与调试负载。',
          ],
        },
        {
          heading: '顶部控制栏',
          bullets: [
            'Workspace：在 Mac 上开启分屏面板、在 Android 上打开全屏文件抽屉，管理 `.md`、`.csv` 和 `.html` 产出。',
            'Connect：连接 Google Workspace 后显示绿色状态点与数量。',
            'Terminus 1 下拉菜单：在多个本地运行模型之间自由切换。',
          ],
        },
      ],
    },
    {
      id: 'connections',
      navLabel: '3. 连接 Google',
      title: '3. 零后端直连实时应用',
      summary:
        '让 Terminus 1 直接从你的设备查询日程、检查空闲时段、搜索 Gmail 或修改日程。',
      callout: '无任何中转服务器：你的 OAuth 令牌仅保存在本机存储中。',
      sections: [
        {
          heading: 'Google Workspace（Calendar、Gmail、Tasks、Drive、Contacts）',
          bullets: [
            '点击顶部 Connect（或 Workspace → Connections）。',
            'Mac / 桌面浏览器：输入 Google Web OAuth Client ID 并点击 Sign in，通过 Google Identity Services 授权。',
            'Android / 测试环境：点击 "Paste access token instead"，粘贴有效 Bearer Token（`ya29.…`）并点击 Connect Token。',
            '看到绿色 Connected 状态及邮箱即完成连接，可随时一键断开。',
          ],
        },
      ],
    },
    {
      id: 'safety',
      navLabel: '4. 安全确认门控机制',
      title: '4. 自动读取 vs. 人工确认门控',
      summary:
        '只读查询在毫秒级自动完成；任何会修改线上数据、撰写草稿、发起支付或调起外部手机应用的操作都会先暂停在确认卡片。',
      safetyRows: [
        {
          capability: 'Calendar 日程与空闲时段查询',
          mode: 'auto',
          detail: '读取近期日程或 30–60 分钟空档，仅投影核心字段。',
        },
        {
          capability: 'Calendar 新建 / 改期 / 删除',
          mode: 'confirm',
          detail: '写入前在确认卡片展示标题、时间、地点与 Event ID，点击后才执行。',
        },
        {
          capability: 'Gmail 搜索与 MIME 正文读取',
          mode: 'auto',
          detail: '解码 Base64URL 邮件、清除引用回复噪音并将长正文归档至 Workspace。',
        },
        {
          capability: 'Gmail 草稿 / WhatsApp / Maps / UPI',
          mode: 'confirm',
          detail: '先预览收件人、主题、金额或跳转意图，等待你明确点击确认。',
        },
        {
          capability: 'Drive Docs/Sheets 导出与 Tasks 列表',
          mode: 'auto',
          detail: '将 Docs 导出为 Markdown、Sheets 导出为 CSV 直接保存进 Workspace。',
        },
        {
          capability: '计算器、天气与计时器',
          mode: 'auto',
          detail: '确定性计算、Open-Meteo 天气与倒计时直接运行。',
        },
      ],
      sections: [
        {
          heading: '自定义确认规则',
          body: '你可以在 Settings → Developer Mode → Tools 或 Connections（针对 Google Tasks 写入）调整各项确认开关。',
        },
      ],
    },
    {
      id: 'workspace',
      navLabel: '5. Workspace 与协作产物',
      title: '5. Cowork 工作区 — 表格、清单与交互组件',
      summary: '将对话实时沉淀为可预览、可编辑、可固定到上下文或随时导出的实用文件。',
      sections: [
        {
          heading: '多视图文件预览（Preview / Raw / Edit）',
          bullets: [
            '表格 `.csv`：自动编号渲染数据行，并在底部汇总计算所有数值列的 `Sum`。',
            '行动清单 `.md`：`- [ ]` 复选框支持在 Preview 中直接点击勾选并实时保存。',
            '交互微件 `.html`：在安全沙盒 iframe（`allow-scripts`）中渲染单文件仪表盘。',
          ],
        },
        {
          heading: '同步、固定与导出',
          bullets: [
            'Pin to Chat：将关键文件以受控 token 预算持续固定为后续对话上下文。',
            'Link Mac Folder：在桌面端 Chromium 上绑定本地磁盘目录直接读写文件。',
            '导入与导出/分享：支持 `.md`、`.csv`、`.txt`、`.json`、`.html` 一键导入与系统级分享。',
          ],
        },
      ],
    },
    {
      id: 'prompts',
      navLabel: '6. 实战提示词手册',
      title: '6. 常用提示词（点击即可载入）',
      summary: '点击下方任意卡片的“试用提示词”，即可直接填充到聊天输入框。',
      recipes: [
        {
          title: '查看明日日程与空档',
          tag: '日历只读',
          prompt: '查看我明天的 Google Calendar 预约和 1 小时空闲时段，并简洁总结。',
          explanation: '结合 `calendar.list` 与 `calendar.free_slots` 返回压缩日程视图。',
        },
        {
          title: '安全改期（带人工确认）',
          tag: '确认门控',
          prompt: '把我明天上午的 Team Sync 会议改期到下午 4:00。',
          explanation: '自动定位 Event ID 并在发出 PATCH 前弹出确认卡片。',
        },
        {
          title: '邮件提取 → 创建日历',
          tag: '多步协作',
          prompt: '在 Gmail 中搜索航班或酒店预订确认邮件，并准备包含确认号的 Google Calendar 日程。',
          explanation: '解析邮件正文后生成待确认的 `calendar.create` 卡片。',
        },
        {
          title: '费用表 + 18% 税费计算',
          tag: '计算 + CSV',
          prompt: '计算 Hotel 3200、Cab 850、Dinner 1300 加 18% 税费总额，并在 workspace 保存 expenses.csv。',
          explanation: '使用精确计算器并自动生成带 Sum 汇总的 CSV 表格。',
        },
        {
          title: '固定笔记 → 可勾选清单',
          tag: 'Workspace + Pin',
          prompt: '根据我固定的文件整理一份包含 `- [ ]` 待办事项的 brief.md 并保存到 workspace。',
          explanation: '生成可直接点击追踪进度的 Markdown 行动清单。',
        },
      ],
      sections: [
        {
          heading: '1.57B 轻量模型使用技巧',
          body: '尽量给出具体名称、日期与文件名（如 `expenses.csv`、`brief.md`）；切换无关话题时点击 `+ New Thread`，可保持 KV 缓存命中率与准确度最大化。',
        },
      ],
    },
    {
      id: 'fieldguide',
      navLabel: '7. 离线说明与排障',
      title: '7. 离线能力矩阵与故障排查',
      summary: '快速核对离线边界、端口自动发现与 OAuth 令牌续期方法。',
      sections: [
        {
          heading: '离线 vs. 联网能力',
          bullets: [
            '100% 离线可用：Terminus 1 对话与推理、Workspace `.md`/`.csv`/`.html`、Pin to Chat、计算器、本地 PDF RAG（`search_docs`）、倒计时和本地 `tasks.md`。',
            '需要网络/局域网：Google Calendar、Gmail、Tasks、Drive、Contacts、Open-Meteo 天气与 `web_lookup`。',
          ],
        },
        {
          heading: '常见问题速查',
          bullets: [
            '本地端口混淆（`11434` 与 `11435`）：若 Ollama 返回空列表，Compact 会自动探测 `127.0.0.1:11435`。可在 Settings 点击 Refresh Models 确认。',
            'Google 令牌过期：浏览器 OAuth 令牌通常约 60 分钟失效；在顶部 Connect 重新授权或粘贴新令牌即可。',
            '长对话变慢：点击 `+ New Thread` 开启新会话，并仅 Pin 最关键的 1–2 个文件。',
          ],
        },
      ],
    },
  ],
};
