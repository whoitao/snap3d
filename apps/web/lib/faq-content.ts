/**
 * FAQ 内容中心（GEO 主战场）：可见问答 + FAQPage JSON-LD 同源。
 * 完整翻译仅维护 en-US 与 zh-CN；zh* 语言回退中文，其余回退英文，不做机翻硬凑。
 * 事实口径与 llms.txt / 首页 homeFacts 保持一致（免费、格式、分享可见性、边界声明）。
 */
export interface FaqItem {
  question: string
  answer: string
}

export interface FaqContent {
  pageIntro: string
  items: FaqItem[]
}

const EN: FaqContent = {
  pageIntro:
    'Short, factual answers about pricing, formats, sharing, and limits — for quick reference and AI answer engines.',
  items: [
    {
      question: 'What is Snap3D?',
      answer:
        'Snap3D is a browser-based 3D modeling and scene-building tool for non-3D-experts. You assemble scenes from primitives, procedural parts, and a built-in asset library, then export GLB or publish interactive read-only share pages — no installation required.',
    },
    {
      question: 'Do I need to install anything?',
      answer:
        'No. Snap3D runs entirely in a modern browser with WebGL enabled. An optional desktop app can open local project files, but the web editor is the primary product.',
    },
    {
      question: 'What are the browser requirements?',
      answer:
        'Any current desktop browser with WebGL — Chrome, Edge, Firefox, or Safari. Quality tiers let you trade visual effects for performance on weaker machines.',
    },
    {
      question: 'Can I import my own 3D models?',
      answer:
        'Yes. Signed-in users in cloud projects can import GLB/glTF, OBJ, STL, and FBX files. A single file must be 25 MB or smaller and stay within 20,000 triangles; FBX animation and skeletons are not imported. Guest mode has no import entry point.',
    },
    {
      question: 'Which formats can I export?',
      answer:
        'GLB and glTF, OBJ (with MTL in a zip), STL for 3D printing, USDZ for iOS AR Quick Look, PNG snapshots, MP4/WebM video up to 30 seconds, and a full .snap3d.json scene backup.',
    },
    {
      question: 'How is Snap3D different from Blender?',
      answer:
        'Blender is a full DCC suite covering sculpting, simulation, and compositing. Snap3D focuses on fast assembly, parametric parts, and presentation: it deliberately has no sculpting, no UV stitching, and no engineering-grade CAD features, and it runs in the browser.',
    },
    {
      question: 'Is Snap3D a CAD tool?',
      answer:
        'No. Parametric fasteners, gears, and walls help you assemble realistic models quickly, but Snap3D does not produce engineering drawings or run simulations. Treat it as a visualization and presentation tool.',
    },
    {
      question: 'Who can see my share links?',
      answer:
        'Share links are unlisted by default: only people who have the link can open them, and unlisted pages are excluded from search and AI indexes. You can revoke a link at any time — revoked links show a "no longer available" page.',
    },
    {
      question: 'Can several people edit the same scene together?',
      answer:
        'Not currently. Share pages are read-only presentations with orbit, walk, and tour viewing modes; there is no real-time co-editing in the browser.',
    },
    {
      question: 'Does Snap3D save my work automatically?',
      answer:
        'Cloud projects autosave every 10 seconds, and you can save manually with Ctrl / ⌘ + S. Version history lets you roll back. Guest mode keeps work locally in the browser and has no version history.',
    },
    {
      question: 'What is guest mode?',
      answer:
        'You can try the editor without an account. Work is stored in the current browser; the main actions are sign in & save and export, and version history, texture upload, save-as-asset, and model import are not available in guest mode.',
    },
    {
      question: 'What procedural parts are built in?',
      answer:
        'Fasteners (screws, nuts, washers), gears, bearings, and shafts, plus extrusions, sweeps, and walls with door and window openings. Each part has editable geometry parameters.',
    },
    {
      question: 'What can I do with materials and lighting?',
      answer:
        'Scenes use PBR materials with texture upload and tiling controls, plus environment and lighting presets. GLB export approximates some light types — for example, area lights are downgraded to point lights during export.',
    },
    {
      question: 'Can I animate models?',
      answer:
        'Yes. Assembled models support motion and path animation, and video export renders the current scene frame by frame into MP4 or WebM.',
    },
    {
      question: 'Is there a first-person walkthrough?',
      answer:
        'Yes. Interior scenes can be explored in a first-person walkthrough on the web, and share pages add orbit and tour viewing modes alongside it.',
    },
    {
      question: 'Which languages is the interface available in?',
      answer:
        '14 languages: English, Simplified Chinese, Traditional Chinese, Japanese, Korean, French, German, Spanish, Portuguese (Brazil), Russian, Arabic, Hindi, Indonesian, and Vietnamese.',
    },
    {
      question: 'Are there limits on scene size?',
      answer:
        'Scene and node limits depend on the project type; the documentation lists current limits. Imported files are capped at 25 MB and 20,000 triangles each.',
    },
    {
      question: 'Is there a desktop app?',
      answer:
        'An optional desktop app exists for opening local project files. The web editor remains the primary product and works in the browser without installation.',
    },
    {
      question: 'How do I get started?',
      answer:
        'Open the editor and drag primitives or assets from the Library onto the canvas. The documentation has a quick-start chapter covering first steps, view navigation, and keyboard shortcuts.',
    },
    {
      question: 'Where do I report problems or ask questions?',
      answer:
        'Open an issue on GitHub or write to whoitao@163.com. Both links are listed on the help page.',
    },
  ],
}

const ZH: FaqContent = {
  pageIntro: '关于定价、格式、分享与限制的简明事实回答，方便快速查阅，也便于 AI 问答引擎引用。',
  items: [
    {
      question: 'Snap3D 是什么？',
      answer:
        'Snap3D 是一款面向非专业用户的浏览器 3D 建模与场景搭建工具。用基础体块、参数化零件与内置素材库搭建场景，然后导出 GLB 或发布可交互的只读分享页——无需安装任何软件。',
    },
    {
      question: '需要安装软件吗？',
      answer:
        '不需要。Snap3D 完全运行在支持 WebGL 的现代浏览器里。另有可选的桌面应用用于打开本地项目文件，但网页编辑器是主要产品形态。',
    },
    {
      question: '对浏览器有什么要求？',
      answer:
        '任何支持 WebGL 的现代桌面浏览器都可以：Chrome、Edge、Firefox 或 Safari。质量分档可以让低配置设备用画质换性能。',
    },
    {
      question: '可以导入自己的 3D 模型吗？',
      answer:
        '可以。登录用户在云端项目中可导入 GLB/glTF、OBJ、STL、FBX 文件。单个文件不超过 25 MB 且不超过 2 万三角面；FBX 的动画与骨架不会被导入。游客模式没有导入入口。',
    },
    {
      question: '支持导出哪些格式？',
      answer:
        'GLB 与 glTF、OBJ（zip 内含 MTL）、用于 3D 打印的 STL、iOS AR Quick Look 用的 USDZ、PNG 截图、最长 30 秒的 MP4/WebM 视频，以及完整的 .snap3d.json 场景备份。',
    },
    {
      question: 'Snap3D 和 Blender 有什么区别？',
      answer:
        'Blender 是覆盖雕刻、仿真与合成的完整 DCC 套件。Snap3D 专注于快速装配、参数化零件与展示：刻意不做雕刻、UV 缝合与工程级 CAD 功能，并且在浏览器中运行。',
    },
    {
      question: 'Snap3D 是 CAD 工具吗？',
      answer:
        '不是。参数化紧固件、齿轮和墙体帮你快速搭出逼真的模型，但 Snap3D 不产出工程制图、也不能做仿真。把它当作可视化与展示工具更准确。',
    },
    {
      question: '谁能看到我的分享链接？',
      answer:
        '分享链接默认是「未列出」状态：只有拿到链接的人才能打开，且未列出页面不会进入搜索与 AI 索引。你可以随时撤销链接——撤销后的链接会显示「已失效」页面。',
    },
    {
      question: '可以多人协同编辑同一个场景吗？',
      answer:
        '目前不支持。分享页是只读展示，提供轨道、漫游、巡游三种查看模式；浏览器端暂无实时协同编辑。',
    },
    {
      question: '作品会自动保存吗？',
      answer:
        '云端项目每 10 秒自动保存一次，也可以用 Ctrl / ⌘ + S 手动保存。版本历史支持回滚。游客模式的作品保存在当前浏览器里，没有版本历史。',
    },
    {
      question: '游客模式是什么？',
      answer:
        '不用注册就能试用编辑器。作品保存在当前浏览器中，主要操作只有「登录并保存」和「导出」，且游客模式没有版本历史、贴图上传、存为素材和模型导入。',
    },
    {
      question: '内置了哪些参数化零件？',
      answer:
        '紧固件（螺栓、螺母、垫圈）、齿轮、轴承、轴，以及拉伸体、扫掠体和带门窗开口的墙体。每个零件都有可编辑的几何参数。',
    },
    {
      question: '材质和灯光能做什么？',
      answer:
        '场景使用 PBR 材质，支持贴图上传与平铺控制，还有环境与灯光预设。GLB 导出会对部分灯光类型做近似处理——例如面光会在导出时降级为点光。',
    },
    {
      question: '可以给模型做动画吗？',
      answer:
        '可以。装配好的模型支持运动动画与路径动画，视频导出会把当前场景逐帧渲染成 MP4 或 WebM。',
    },
    {
      question: '有第一人称漫游吗？',
      answer: '有。室内场景可以在网页里以第一人称漫游查看，分享页还额外提供轨道与巡游两种模式。',
    },
    {
      question: '界面支持哪些语言？',
      answer:
        '14 种语言：简体中文、繁体中文、英语、日语、韩语、法语、德语、西班牙语、葡萄牙语（巴西）、俄语、阿拉伯语、印地语、印尼语和越南语。',
    },
    {
      question: '场景规模有上限吗？',
      answer:
        '场景与节点上限取决于项目类型，文档里有当前限额。导入文件单个不超过 25 MB 和 2 万三角面。',
    },
    {
      question: '有桌面版吗？',
      answer:
        '有可选的桌面应用，用于打开本地项目文件。网页编辑器仍是主要产品，无需安装即可在浏览器中使用。',
    },
    {
      question: '怎么上手？',
      answer:
        '打开编辑器，把基础体块或素材从素材库拖到画布上即可开始。文档的「快速上手」章节覆盖了第一步操作、视图导航与常用快捷键。',
    },
    {
      question: '在哪里反馈问题或提问？',
      answer:
        '在 GitHub 上提交 issue，或发邮件到 whoitao@163.com。两个入口都列在「联系我们」页面。',
    },
  ],
}

const FAQ_CONTENT = { 'en-US': EN, 'zh-CN': ZH } as const

/** zh* 语言回退中文，其余回退英文；不做逐语言机翻。 */
export function getFaqContent(locale: string): FaqContent {
  return locale.toLowerCase().startsWith('zh') ? FAQ_CONTENT['zh-CN'] : FAQ_CONTENT['en-US']
}

/** FAQPage JSON-LD；与页面可见问答同源，canonical 指向当前语言地址。 */
export function buildFaqLd(canonical: string, locale: string, items: FaqItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    url: canonical,
    inLanguage: locale,
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  }
}
