/**
 * FAQ 内容中心（GEO 主战场）：可见问答 + FAQPage JSON-LD 同源。
 * 覆盖全部 14 种 Web 语言；未知语言回退英文，zh-Hant 变体回退繁体中文。
 * 事实口径与 llms.txt / 首页 homeFacts 保持一致（免费、格式、分享可见性、边界声明）。
 */
export interface FaqItem {
  question: string
  answer: string
  /** 答案中需要渲染为外链的关键词（仅替换第一个匹配）。 */
  link?: {
    text: string
    url: string
  }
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
      link: { text: 'GitHub', url: 'https://github.com/whoitao/snap3d' },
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
      link: { text: 'GitHub', url: 'https://github.com/whoitao/snap3d' },
    },
  ],
}

const ZH_TW: FaqContent = {
  pageIntro: '關於定價、格式、分享與限制的簡明事實回答，方便快速查閱，也便於 AI 問答引擎引用。',
  items: [
    {
      question: 'Snap3D 是什麼？',
      answer:
        'Snap3D 是一款專為非專業使用者設計的瀏覽器 3D 建模與場景搭建工具。用基礎體塊、參數化零件與內建素材庫搭建場景，然後匯出 GLB 或發佈可互動的唯讀分享頁——無需安裝任何軟體。',
    },
    {
      question: '需要安裝軟體嗎？',
      answer:
        '不需要。Snap3D 完全執行於支援 WebGL 的現代瀏覽器中。另有可選的桌面應用程式用於開啟本機專案檔，但網頁編輯器是主要產品形態。',
    },
    {
      question: '對瀏覽器有什麼要求？',
      answer:
        '任何支援 WebGL 的現代桌面瀏覽器皆可：Chrome、Edge、Firefox 或 Safari。品質分級可讓低效能裝置以畫質換取效能。',
    },
    {
      question: '可以匯入自己的 3D 模型嗎？',
      answer:
        '可以。登入使用者在雲端專案中可匯入 GLB/glTF、OBJ、STL、FBX 檔案。單一檔案不超過 25 MB 且不超過 2 萬個三角面；FBX 的動畫與骨架不會被匯入。訪客模式沒有匯入入口。',
    },
    {
      question: '支援匯出哪些格式？',
      answer:
        'GLB 與 glTF、OBJ（zip 內含 MTL）、用於 3D 列印的 STL、iOS AR Quick Look 用的 USDZ、PNG 截圖、最長 30 秒的 MP4/WebM 影片，以及完整的 .snap3d.json 場景備份。',
    },
    {
      question: 'Snap3D 和 Blender 有什麼區別？',
      answer:
        'Blender 是涵蓋雕刻、模擬與合成的完整 DCC 套件。Snap3D 專注於快速組裝、參數化零件與展示：刻意不做雕刻、UV 縫合與工程級 CAD 功能，並在瀏覽器中執行。',
    },
    {
      question: 'Snap3D 是 CAD 工具嗎？',
      answer:
        '不是。參數化緊固件、齒輪和牆體幫你快速搭出逼真的模型，但 Snap3D 不產出工程製圖，也不能做模擬。把它當作視覺化與展示工具更準確。',
    },
    {
      question: '誰能看到我的分享連結？',
      answer:
        '分享連結預設為「未列出」狀態：只有拿到連結的人才能開啟，且未列出頁面不會進入搜尋與 AI 索引。你可以隨時撤銷連結——撤銷後的連結會顯示「已失效」頁面。',
    },
    {
      question: '可以多人協同編輯同一個場景嗎？',
      answer:
        '目前不支援。分享頁是唯讀展示，提供軌道、漫遊、巡遊三種檢視模式；瀏覽器端暫無即時協同編輯。',
    },
    {
      question: '訪客模式是什麼？',
      answer:
        '不用註冊就能試用編輯器。作品儲存在目前瀏覽器中，主要操作只有「登入並儲存」和「匯出」，且訪客模式沒有版本歷史、貼圖上傳、存為素材和模型匯入。',
    },
    {
      question: '內建了哪些參數化零件？',
      answer:
        '緊固件（螺栓、螺母、墊圈）、齒輪、軸承、軸，以及拉伸體、掃掠體和帶門窗開口的牆體。每個零件都有可編輯的幾何參數。',
    },
    {
      question: '材質和燈光能做什麼？',
      answer:
        '場景使用 PBR 材質，支援貼圖上傳與平鋪控制，還有環境與燈光預設。GLB 匯出會對部分燈光類型做近似處理——例如面光會在匯出時降級為點光。',
    },
    {
      question: '可以給模型做動畫嗎？',
      answer:
        '可以。組裝好的模型支援運動動畫與路徑動畫，影片匯出會把目前場景逐格算繪成 MP4 或 WebM。',
    },
    {
      question: '有第一人稱漫遊嗎？',
      answer: '有。室內場景可以在網頁裡以第一人稱漫遊檢視，分享頁還額外提供軌道與巡遊兩種模式。',
    },
    {
      question: '介面支援哪些語言？',
      answer:
        '14 種語言：繁體中文、簡體中文、英文、日文、韓文、法文、德文、西班牙文、葡萄牙文（巴西）、俄文、阿拉伯文、印地文、印尼文和越南文。',
    },
    {
      question: '場景規模有上限嗎？',
      answer:
        '場景與節點上限取決於專案類型，文件中有目前限額。匯入檔案單一不超過 25 MB 和 2 萬個三角面。',
    },
    {
      question: '有桌面版嗎？',
      answer:
        '有可選的桌面應用程式，用於開啟本機專案檔。網頁編輯器仍是主要產品，無需安裝即可在瀏覽器中使用。',
    },
    {
      question: '怎麼上手？',
      answer:
        '開啟編輯器，把基礎體塊或素材從素材庫拖到畫布上即可開始。文件的「快速上手」章節涵蓋了第一步操作、檢視導覽與常用快捷鍵。',
    },
    {
      question: '在哪裡回報問題或提問？',
      answer: '在 GitHub 上提交 issue，或寄信到 whoitao@163.com。兩個入口都列在「聯絡我們」頁面。',
      link: { text: 'GitHub', url: 'https://github.com/whoitao/snap3d' },
    },
  ],
}

const JA: FaqContent = {
  pageIntro:
    '料金、形式、共有、制限についての簡潔で事実に基づく回答です。すばやく確認でき、AI 回答エンジンにも引用しやすい内容です。',
  items: [
    {
      question: 'Snap3D とは？',
      answer:
        'Snap3D は、3D の専門知識がない方向けのブラウザベース 3D モデリング・シーン構築ツールです。基本図形、パラメトリック パーツ、内蔵アセット ライブラリからシーンを組み立て、GLB で書き出すか、インタラクティブな読み取り専用の共有ページとして公開できます。インストールは不要です。',
    },
    {
      question: '何かインストールする必要はありますか？',
      answer:
        'いいえ。Snap3D は WebGL が有効なモダン ブラウザ上で完全に動作します。ローカルのプロジェクト ファイルを開けるオプションのデスクトップ アプリもありますが、主な製品は Web エディタです。',
    },
    {
      question: 'ブラウザの要件は？',
      answer:
        'WebGL に対応した最新のデスクトップ ブラウザであれば動作します（Chrome、Edge、Firefox、Safari）。品質ティアを使えば、非力なマシンでも見た目を犠牲にしてパフォーマンスを確保できます。',
    },
    {
      question: '自前の 3D モデルをインポートできますか？',
      answer:
        'はい。サインイン済みユーザーはクラウド プロジェクトで GLB/glTF、OBJ、STL、FBX ファイルをインポートできます。1 ファイルあたり 25 MB 以下、20,000 三角面以下に限ります。FBX のアニメーションとスケルトンはインポートされません。ゲスト モードにはインポート機能はありません。',
    },
    {
      question: '書き出せる形式は？',
      answer:
        'GLB と glTF、OBJ（zip に MTL を同梱）、3D プリント用の STL、iOS の AR Quick Look 用 USDZ、PNG スナップショット、最長 30 秒の MP4/WebM 動画、そして完全な .snap3d.json シーン バックアップです。',
    },
    {
      question: 'Snap3D と Blender の違いは？',
      answer:
        'Blender はスカルプト、シミュレーション、コンポジットまでをカバーする本格的な DCC スイートです。Snap3D はすばやい組み立て、パラメトリック パーツ、プレゼンテーションに特化しています。スカルプト、UV 縫合、エンジニアリング グレードの CAD 機能はあえて備えておらず、ブラウザで動作します。',
    },
    {
      question: 'Snap3D は CAD ツールですか？',
      answer:
        'いいえ。パラメトリックな締結部品、歯車、壁を使えばリアルなモデルをすばやく組み立てられますが、Snap3D は図面を作成したりシミュレーションを実行したりしません。ビジュアライゼーションとプレゼンテーションのツールとしてお使いください。',
    },
    {
      question: '共有リンクは誰が見られますか？',
      answer:
        '共有リンクは既定で非公開（未掲載）です。リンクを持っている人だけが開くことができ、未掲載のページは検索や AI のインデックスから除外されます。リンクはいつでも無効にできます。無効にしたリンクは「利用できません」ページを表示します。',
    },
    {
      question: '複数人で同じシーンを一緒に編集できますか？',
      answer:
        '現在はできません。共有ページは読み取り専用のプレゼンテーションで、オービット、ウォーク、ツアーの 3 つの表示モードを備えています。ブラウザ上でのリアルタイム共同編集はありません。',
    },
    {
      question: 'ゲスト モードとは？',
      answer:
        'アカウントなしでエディタを試せます。作業内容は現在のブラウザに保存され、主な操作は「サインインして保存」と「書き出し」のみです。バージョン履歴、テクスチャのアップロード、アセットとして保存、モデルのインポートはゲスト モードでは利用できません。',
    },
    {
      question: '内蔵されているパラメトリック パーツは？',
      answer:
        '締結部品（ねじ、ナット、ワッシャー）、歯車、ベアリング、シャフト、さらに押し出し、スイープ、ドアや窓の開口を備えた壁。各パーツには編集可能な形状パラメータがあります。',
    },
    {
      question: 'マテリアルとライティングで何ができますか？',
      answer:
        'シーンには PBR マテリアルを使用し、テクスチャのアップロードとタイリング調整、環境とライティングのプリセットに対応します。GLB 書き出しでは一部のライト タイプが近似されます（例：エリア ライトは書き出し時にポイント ライトへ格下げされます）。',
    },
    {
      question: 'モデルにアニメーションを付けられますか？',
      answer:
        'はい。組み立てたモデルはモーション アニメーションとパス アニメーションに対応し、動画書き出しは現在のシーンをフレームごとにレンダリングして MP4 または WebM にします。',
    },
    {
      question: '一人称ウォークスルーはありますか？',
      answer:
        'はい。屋内シーンは Web 上で一人称ウォークスルーとして探索でき、共有ページではさらにオービットとツアーの表示モードを追加できます。',
    },
    {
      question: 'インターフェースは何語に対応していますか？',
      answer:
        '14 言語：日本語、簡体字中国語、繁体字中国語、英語、韓国語、フランス語、ドイツ語、スペイン語、ポルトガル語（ブラジル）、ロシア語、アラビア語、ヒンディー語、インドネシア語、ベトナム語。',
    },
    {
      question: 'シーンのサイズに上限はありますか？',
      answer:
        'シーンとノードの上限はプロジェクトの種類によって異なります。現在の上限はドキュメントに記載しています。インポート ファイルは 1 つあたり 25 MB、20,000 三角面までです。',
    },
    {
      question: 'デスクトップ アプリはありますか？',
      answer:
        'ローカルのプロジェクト ファイルを開くためのオプションのデスクトップ アプリがあります。主な製品は引き続き Web エディタで、インストールなしでブラウザで動作します。',
    },
    {
      question: '始め方は？',
      answer:
        'エディタを開き、ライブラリから基本図形やアセットをキャンバスにドラッグします。ドキュメントの「クイック スタート」章では、最初の操作、ビューの移動、キーボード ショートカットを解説しています。',
    },
    {
      question: '問題の報告や質問はどこでできますか？',
      answer:
        'GitHub で issue を開くか、whoitao@163.com までメールしてください。どちらの窓口もヘルプ ページに記載しています。',
      link: { text: 'GitHub', url: 'https://github.com/whoitao/snap3d' },
    },
  ],
}

const KO: FaqContent = {
  pageIntro:
    '가격, 형식, 공유, 제한에 관한 짧고 사실적인 답변입니다. 빠르게 확인하거나 AI 답변 엔진이 인용하기 좋습니다.',
  items: [
    {
      question: 'Snap3D란?',
      answer:
        'Snap3D는 3D 전문가가 아닌 사용자를 위한 브라우저 기반 3D 모델링 및 장면 구성 도구입니다. 기본 도형, 파라메트릭 부품, 내장 에셋 라이브러리로 장면을 구성한 뒤 GLB로 내보내거나 상호작용 가능한 읽기 전용 공유 페이지로 게시할 수 있으며, 설치가 필요 없습니다.',
    },
    {
      question: '설치해야 할 것이 있나요?',
      answer:
        '아니요. Snap3D는 WebGL이 활성화된 최신 브라우저에서 완전히 실행됩니다. 로컬 프로젝트 파일을 열 수 있는 선택적 데스크톱 앱이 있지만, 주력 제품은 웹 편집기입니다.',
    },
    {
      question: '브라우저 요구 사항은?',
      answer:
        'WebGL을 지원하는 최신 데스크톱 브라우저라면 모두 사용할 수 있습니다. Chrome, Edge, Firefox, Safari를 지원하며, 품질 단계를 통해 저사양 기기에서는 시각 효과를 성능과 맞바꿀 수 있습니다.',
    },
    {
      question: '내 3D 모델을 가져올 수 있나요?',
      answer:
        '예. 로그인한 사용자는 클라우드 프로젝트에서 GLB/glTF, OBJ, STL, FBX 파일을 가져올 수 있습니다. 파일당 25 MB 이하, 20,000 삼각형 이하여야 하며 FBX 애니메이션과 스켈레톤은 가져오지 않습니다. 게스트 모드에는 가져오기 기능이 없습니다.',
    },
    {
      question: '어떤 형식으로 내보낼 수 있나요?',
      answer:
        'GLB와 glTF, OBJ(zip 안에 MTL 포함), 3D 프린팅용 STL, iOS AR Quick Look용 USDZ, PNG 스냅샷, 최대 30초의 MP4/WebM 영상, 그리고 전체 .snap3d.json 장면 백업을 지원합니다.',
    },
    {
      question: 'Snap3D와 Blender의 차이는?',
      answer:
        'Blender는 스컬프팅, 시뮬레이션, 합성까지 아우르는 종합 DCC 제품군입니다. Snap3D는 빠른 조립, 파라메트릭 부품, 프레젠테이션에 집중합니다. 스컬프팅, UV 스티칭, 엔지니어링 수준의 CAD 기능은 의도적으로 넣지 않았고 브라우저에서 실행됩니다.',
    },
    {
      question: 'Snap3D는 CAD 도구인가요?',
      answer:
        '아니요. 파라메트릭 패스너, 기어, 벽으로 사실적인 모델을 빠르게 조립할 수 있지만 Snap3D는 도면을 생성하거나 시뮬레이션을 실행하지 않습니다. 시각화 및 프레젠테이션 도구로 보시면 됩니다.',
    },
    {
      question: '공유 링크는 누가 볼 수 있나요?',
      answer:
        '공유 링크는 기본적으로 비공개(미등재) 상태입니다. 링크를 가진 사람만 열 수 있고, 미등재 페이지는 검색 및 AI 인덱스에서 제외됩니다. 언제든 링크를 취소할 수 있으며, 취소된 링크는 "더 이상 사용할 수 없음" 페이지를 표시합니다.',
    },
    {
      question: '여러 사람이 같은 장면을 함께 편집할 수 있나요?',
      answer:
        '현재는 불가능합니다. 공유 페이지는 읽기 전용 프레젠테이션이며 궤도, 걷기, 투어 보기 모드를 제공합니다. 브라우저에서 실시간 공동 편집은 지원하지 않습니다.',
    },
    {
      question: '게스트 모드란?',
      answer:
        '계정 없이 편집기를 사용해 볼 수 있습니다. 작업 내용은 현재 브라우저에 저장되며 주요 작업은 "로그인 및 저장"과 "내보내기"뿐입니다. 게스트 모드에서는 버전 기록, 텍스처 업로드, 에셋으로 저장, 모델 가져오기를 사용할 수 없습니다.',
    },
    {
      question: '내장된 파라메트릭 부품은?',
      answer:
        '패스너(볼트, 너트, 와셔), 기어, 베어링, 축, 그리고 압출, 스위프, 문과 창 개구부가 있는 벽이 있습니다. 각 부품에는 편집 가능한 형상 파라미터가 있습니다.',
    },
    {
      question: '재질과 조명으로 무엇을 할 수 있나요?',
      answer:
        '장면은 PBR 재질을 사용하며 텍스처 업로드와 타일링 제어, 환경 및 조명 프리셋을 지원합니다. GLB 내보내기에서는 일부 조명 유형이 근사 처리됩니다. 예를 들어 영역 조명은 내보낼 때 점 조명으로 낮아집니다.',
    },
    {
      question: '모델에 애니메이션을 줄 수 있나요?',
      answer:
        '예. 조립한 모델은 모션 애니메이션과 경로 애니메이션을 지원하며, 영상 내보내기는 현재 장면을 프레임 단위로 렌더링해 MP4 또는 WebM으로 만듭니다.',
    },
    {
      question: '1인칭 워크스루가 있나요?',
      answer:
        '예. 실내 장면은 웹에서 1인칭 워크스루로 둘러볼 수 있고, 공유 페이지에서는 궤도와 투어 보기 모드도 추가로 제공합니다.',
    },
    {
      question: '인터페이스는 어떤 언어를 지원하나요?',
      answer:
        '14개 언어: 한국어, 영어, 중국어 간체, 중국어 번체, 일본어, 프랑스어, 독일어, 스페인어, 포르투갈어(브라질), 러시아어, 아랍어, 힌디어, 인도네시아어, 베트남어.',
    },
    {
      question: '장면 크기에 제한이 있나요?',
      answer:
        '장면 및 노드 제한은 프로젝트 유형에 따라 다르며, 현재 한도는 문서에 나와 있습니다. 가져온 파일은 각각 25 MB, 20,000 삼각형으로 제한됩니다.',
    },
    {
      question: '데스크톱 앱이 있나요?',
      answer:
        '로컬 프로젝트 파일을 열기 위한 선택적 데스크톱 앱이 있습니다. 웹 편집기가 여전히 주력 제품이며 설치 없이 브라우저에서 사용할 수 있습니다.',
    },
    {
      question: '어떻게 시작하나요?',
      answer:
        '편집기를 열고 라이브러리에서 기본 도형이나 에셋을 캔버스로 끌어다 놓으세요. 문서의 "빠른 시작" 장에서 첫 단계, 보기 탐색, 키보드 단축키를 다룹니다.',
    },
    {
      question: '문제를 신고하거나 질문하려면 어디로?',
      answer:
        'GitHub에 이슈를 등록하거나 whoitao@163.com으로 메일을 보내세요. 두 경로 모두 도움말 페이지에 안내되어 있습니다.',
      link: { text: 'GitHub', url: 'https://github.com/whoitao/snap3d' },
    },
  ],
}

const FR: FaqContent = {
  pageIntro:
    'Des réponses courtes et factuelles sur les tarifs, les formats, le partage et les limites — pour une consultation rapide et pour les moteurs de réponse IA.',
  items: [
    {
      question: 'Qu’est-ce que Snap3D ?',
      answer:
        'Snap3D est un outil de modélisation 3D et de création de scènes dans le navigateur, destiné aux non-spécialistes de la 3D. Vous assemblez des scènes à partir de primitives, de pièces paramétriques et d’une bibliothèque d’assets intégrée, puis vous exportez en GLB ou publiez des pages de partage interactives en lecture seule — sans rien installer.',
    },
    {
      question: 'Faut-il installer quelque chose ?',
      answer:
        'Non. Snap3D fonctionne entièrement dans un navigateur moderne compatible WebGL. Une application de bureau facultative permet d’ouvrir des fichiers de projet locaux, mais l’éditeur web reste le produit principal.',
    },
    {
      question: 'Quelles sont les exigences côté navigateur ?',
      answer:
        'Tout navigateur de bureau récent compatible WebGL : Chrome, Edge, Firefox ou Safari. Les niveaux de qualité permettent de privilégier la performance au détriment des effets visuels sur les machines moins puissantes.',
    },
    {
      question: 'Puis-je importer mes propres modèles 3D ?',
      answer:
        'Oui. Les utilisateurs connectés dans des projets cloud peuvent importer des fichiers GLB/glTF, OBJ, STL et FBX. Un fichier doit faire 25 Mo maximum et rester sous 20 000 triangles ; les animations et squelettes FBX ne sont pas importés. Le mode invité n’offre pas d’import.',
    },
    {
      question: 'Quels formats puis-je exporter ?',
      answer:
        'GLB et glTF, OBJ (avec le MTL dans un zip), STL pour l’impression 3D, USDZ pour AR Quick Look sur iOS, captures PNG, vidéos MP4/WebM jusqu’à 30 secondes, et une sauvegarde complète de scène .snap3d.json.',
    },
    {
      question: 'En quoi Snap3D diffère-t-il de Blender ?',
      answer:
        'Blender est une suite DCC complète couvrant le sculpting, la simulation et le compositing. Snap3D se concentre sur l’assemblage rapide, les pièces paramétriques et la présentation : volontairement sans sculpting, sans couture UV ni fonctions CAO de niveau ingénierie, et il fonctionne dans le navigateur.',
    },
    {
      question: 'Snap3D est-il un outil de CAO ?',
      answer:
        'Non. Les fixations, engrenages et murs paramétriques vous aident à assembler rapidement des modèles réalistes, mais Snap3D ne produit pas de plans techniques et ne lance pas de simulations. Considérez-le comme un outil de visualisation et de présentation.',
    },
    {
      question: 'Qui peut voir mes liens de partage ?',
      answer:
        'Les liens de partage sont non répertoriés par défaut : seules les personnes qui possèdent le lien peuvent les ouvrir, et les pages non répertoriées sont exclues des moteurs de recherche et des index IA. Vous pouvez révoquer un lien à tout moment — un lien révoqué affiche une page « plus disponible ».',
    },
    {
      question: 'Plusieurs personnes peuvent-elles modifier la même scène ensemble ?',
      answer:
        'Pas pour le moment. Les pages de partage sont des présentations en lecture seule avec les modes orbit, marche et visite ; il n’y a pas d’édition collaborative en temps réel dans le navigateur.',
    },
    {
      question: 'Qu’est-ce que le mode invité ?',
      answer:
        'Vous pouvez essayer l’éditeur sans compte. Le travail est stocké dans le navigateur courant ; les actions principales sont « se connecter et enregistrer » et « exporter », et l’historique des versions, l’import de textures, l’enregistrement en asset et l’import de modèles ne sont pas disponibles en mode invité.',
    },
    {
      question: 'Quelles pièces paramétriques sont intégrées ?',
      answer:
        'Fixations (vis, écrous, rondelles), engrenages, roulements et arbres, ainsi que des extrusions, des balayages et des murs percés d’ouvertures de portes et fenêtres. Chaque pièce dispose de paramètres géométriques modifiables.',
    },
    {
      question: 'Que puis-je faire avec les matériaux et l’éclairage ?',
      answer:
        'Les scènes utilisent des matériaux PBR avec import de textures et réglages de répétition, ainsi que des préréglages d’environnement et d’éclairage. L’export GLB approxime certains types de lumières — par exemple, les lumières de zone sont rétrogradées en lumières ponctuelles à l’export.',
    },
    {
      question: 'Puis-je animer des modèles ?',
      answer:
        'Oui. Les modèles assemblés prennent en charge les animations de mouvement et de trajectoire, et l’export vidéo rend la scène courante image par image en MP4 ou WebM.',
    },
    {
      question: 'Existe-t-il une visite à la première personne ?',
      answer:
        'Oui. Les scènes intérieures peuvent être parcourues en vue à la première personne sur le web, et les pages de partage y ajoutent les modes orbit et visite.',
    },
    {
      question: 'Dans quelles langues l’interface est-elle disponible ?',
      answer:
        '14 langues : français, anglais, chinois simplifié, chinois traditionnel, japonais, coréen, allemand, espagnol, portugais (Brésil), russe, arabe, hindi, indonésien et vietnamien.',
    },
    {
      question: 'Y a-t-il des limites de taille de scène ?',
      answer:
        'Les limites de scènes et de nœuds dépendent du type de projet ; la documentation indique les limites actuelles. Les fichiers importés sont plafonnés à 25 Mo et 20 000 triangles chacun.',
    },
    {
      question: 'Existe-t-il une application de bureau ?',
      answer:
        'Une application de bureau facultative existe pour ouvrir des fichiers de projet locaux. L’éditeur web reste le produit principal et fonctionne dans le navigateur sans installation.',
    },
    {
      question: 'Comment démarrer ?',
      answer:
        'Ouvrez l’éditeur et faites glisser des primitives ou des assets de la bibliothèque sur le canevas. La documentation comporte un chapitre « Démarrage rapide » couvrant les premières étapes, la navigation dans la vue et les raccourcis clavier.',
    },
    {
      question: 'Où signaler un problème ou poser une question ?',
      answer:
        'Ouvrez une issue sur GitHub ou écrivez à whoitao@163.com. Les deux liens figurent sur la page d’aide.',
      link: { text: 'GitHub', url: 'https://github.com/whoitao/snap3d' },
    },
  ],
}

const DE: FaqContent = {
  pageIntro:
    'Kurze, sachliche Antworten zu Preisen, Formaten, Teilen und Limits — zum schnellen Nachschlagen und für KI-Antwortmaschinen.',
  items: [
    {
      question: 'Was ist Snap3D?',
      answer:
        'Snap3D ist ein browserbasiertes 3D-Modellierungs- und Szenen-Tool für Menschen ohne 3D-Erfahrung. Sie bauen Szenen aus Grundkörpern, parametrischen Teilen und einer integrierten Asset-Bibliothek zusammen und exportieren dann GLB oder veröffentlichen interaktive, schreibgeschützte Freigabeseiten — ganz ohne Installation.',
    },
    {
      question: 'Muss ich etwas installieren?',
      answer:
        'Nein. Snap3D läuft vollständig in einem modernen Browser mit WebGL. Eine optionale Desktop-App kann lokale Projektdateien öffnen, aber der Web-Editor ist das Hauptprodukt.',
    },
    {
      question: 'Welche Browser-Anforderungen gibt es?',
      answer:
        'Jeder aktuelle Desktop-Browser mit WebGL — Chrome, Edge, Firefox oder Safari. Qualitätsstufen ermöglichen es, auf schwächeren Rechnern visuelle Effekte gegen Leistung zu tauschen.',
    },
    {
      question: 'Kann ich eigene 3D-Modelle importieren?',
      answer:
        'Ja. Angemeldete Nutzer können in Cloud-Projekten GLB/glTF-, OBJ-, STL- und FBX-Dateien importieren. Eine Datei darf höchstens 25 MB groß sein und 20.000 Dreiecke nicht überschreiten; FBX-Animationen und -Skelette werden nicht importiert. Der Gastmodus hat keinen Importzugang.',
    },
    {
      question: 'Welche Formate kann ich exportieren?',
      answer:
        'GLB und glTF, OBJ (mit MTL in einer ZIP-Datei), STL für den 3D-Druck, USDZ für AR Quick Look unter iOS, PNG-Snapshots, MP4/WebM-Videos bis 30 Sekunden und eine vollständige .snap3d.json-Szenensicherung.',
    },
    {
      question: 'Wie unterscheidet sich Snap3D von Blender?',
      answer:
        'Blender ist eine vollständige DCC-Suite mit Sculpting, Simulation und Compositing. Snap3D konzentriert sich auf schnelles Zusammenbauen, parametrische Teile und Präsentation: bewusst ohne Sculpting, ohne UV-Nähte und ohne CAD-Funktionen auf Ingenieursniveau — und es läuft im Browser.',
    },
    {
      question: 'Ist Snap3D ein CAD-Tool?',
      answer:
        'Nein. Parametrische Verbindungselemente, Zahnräder und Wände helfen Ihnen, realistische Modelle schnell zusammenzubauen, aber Snap3D erstellt keine technischen Zeichnungen und führt keine Simulationen aus. Betrachten Sie es als Visualisierungs- und Präsentationswerkzeug.',
    },
    {
      question: 'Wer kann meine Freigabelinks sehen?',
      answer:
        'Freigabelinks sind standardmäßig nicht gelistet: Nur Personen mit dem Link können sie öffnen, und nicht gelistete Seiten sind von Suchmaschinen und KI-Indizes ausgeschlossen. Sie können einen Link jederzeit widerrufen — widerrufene Links zeigen eine Seite „Nicht mehr verfügbar“ an.',
    },
    {
      question: 'Können mehrere Personen dieselbe Szene gemeinsam bearbeiten?',
      answer:
        'Derzeit nicht. Freigabeseiten sind schreibgeschützte Präsentationen mit den Ansichtsmodi Orbit, Rundgang und Tour; eine Echtzeit-Zusammenarbeit im Browser gibt es nicht.',
    },
    {
      question: 'Was ist der Gastmodus?',
      answer:
        'Sie können den Editor ohne Konto ausprobieren. Die Arbeit wird im aktuellen Browser gespeichert; die wichtigsten Aktionen sind „Anmelden und speichern“ und „Exportieren“, und Versionsverlauf, Textur-Upload, Speichern als Asset und Modellimport sind im Gastmodus nicht verfügbar.',
    },
    {
      question: 'Welche parametrischen Teile sind integriert?',
      answer:
        'Verbindungselemente (Schrauben, Muttern, Unterlegscheiben), Zahnräder, Lager und Wellen sowie Extrusionen, Sweeps und Wände mit Tür- und Fensteröffnungen. Jedes Teil hat editierbare Geometrieparameter.',
    },
    {
      question: 'Was kann ich mit Materialien und Beleuchtung tun?',
      answer:
        'Szenen nutzen PBR-Materialien mit Textur-Upload und Kachelungssteuerung sowie Umgebungs- und Beleuchtungsvorgaben. Der GLB-Export nähert einige Lichttypen an — Flächenlichter werden beim Export beispielsweise zu Punktlichtern herabgestuft.',
    },
    {
      question: 'Kann ich Modelle animieren?',
      answer:
        'Ja. Zusammengebaute Modelle unterstützen Bewegungs- und Pfadanimationen, und der Videoexport rendert die aktuelle Szene Bild für Bild in MP4 oder WebM.',
    },
    {
      question: 'Gibt es einen Ego-Rundgang?',
      answer:
        'Ja. Innenraumszenen lassen sich im Web als Ego-Rundgang erkunden, und Freigabeseiten ergänzen die Ansichtsmodi Orbit und Tour.',
    },
    {
      question: 'In welchen Sprachen ist die Oberfläche verfügbar?',
      answer:
        '14 Sprachen: Deutsch, Englisch, vereinfachtes Chinesisch, traditionelles Chinesisch, Japanisch, Koreanisch, Französisch, Spanisch, Portugiesisch (Brasilien), Russisch, Arabisch, Hindi, Indonesisch und Vietnamesisch.',
    },
    {
      question: 'Gibt es Limits für die Szenengröße?',
      answer:
        'Szenen- und Knotenlimits hängen vom Projekttyp ab; die Dokumentation listet die aktuellen Limits auf. Importierte Dateien sind auf jeweils 25 MB und 20.000 Dreiecke begrenzt.',
    },
    {
      question: 'Gibt es eine Desktop-App?',
      answer:
        'Eine optionale Desktop-App zum Öffnen lokaler Projektdateien ist verfügbar. Der Web-Editor bleibt das Hauptprodukt und funktioniert ohne Installation im Browser.',
    },
    {
      question: 'Wie fange ich an?',
      answer:
        'Öffnen Sie den Editor und ziehen Sie Grundkörper oder Assets aus der Bibliothek auf die Zeichenfläche. Die Dokumentation enthält ein Kapitel „Schnellstart“ mit den ersten Schritten, der Ansichtssteuerung und Tastenkürzeln.',
    },
    {
      question: 'Wo melde ich Probleme oder stelle Fragen?',
      answer:
        'Eröffnen Sie ein Issue auf GitHub oder schreiben Sie an whoitao@163.com. Beide Wege sind auf der Hilfeseite aufgeführt.',
      link: { text: 'GitHub', url: 'https://github.com/whoitao/snap3d' },
    },
  ],
}

const ES: FaqContent = {
  pageIntro:
    'Respuestas breves y factuales sobre precios, formatos, uso compartido y límites, para consulta rápida y para motores de respuestas de IA.',
  items: [
    {
      question: '¿Qué es Snap3D?',
      answer:
        'Snap3D es una herramienta de modelado 3D y creación de escenas basada en navegador para personas sin experiencia en 3D. Montas escenas con primitivas, piezas paramétricas y una biblioteca de recursos integrada, y luego exportas a GLB o publicas páginas de uso compartido interactivas de solo lectura, sin necesidad de instalación.',
    },
    {
      question: '¿Necesito instalar algo?',
      answer:
        'No. Snap3D funciona por completo en un navegador moderno con WebGL habilitado. Existe una aplicación de escritorio opcional para abrir archivos de proyecto locales, pero el editor web es el producto principal.',
    },
    {
      question: '¿Qué requisitos de navegador hay?',
      answer:
        'Cualquier navegador de escritorio actual con WebGL: Chrome, Edge, Firefox o Safari. Los niveles de calidad permiten sacrificar efectos visuales a cambio de rendimiento en equipos menos potentes.',
    },
    {
      question: '¿Puedo importar mis propios modelos 3D?',
      answer:
        'Sí. Los usuarios que hayan iniciado sesión en proyectos en la nube pueden importar archivos GLB/glTF, OBJ, STL y FBX. Cada archivo debe pesar 25 MB o menos y no superar los 20 000 triángulos; las animaciones y esqueletos de FBX no se importan. El modo invitado no tiene opción de importación.',
    },
    {
      question: '¿Qué formatos puedo exportar?',
      answer:
        'GLB y glTF, OBJ (con MTL en un zip), STL para impresión 3D, USDZ para AR Quick Look en iOS, capturas PNG, vídeo MP4/WebM de hasta 30 segundos y una copia de seguridad completa de la escena en .snap3d.json.',
    },
    {
      question: '¿En qué se diferencia Snap3D de Blender?',
      answer:
        'Blender es una suite DCC completa que cubre esculpido, simulación y composición. Snap3D se centra en el montaje rápido, las piezas paramétricas y la presentación: deliberadamente carece de esculpido, costuras UV y funciones CAD de nivel ingenieril, y funciona en el navegador.',
    },
    {
      question: '¿Snap3D es una herramienta CAD?',
      answer:
        'No. Las fijaciones, engranajes y muros paramétricos te ayudan a montar modelos realistas rápidamente, pero Snap3D no genera planos técnicos ni ejecuta simulaciones. Considera que es una herramienta de visualización y presentación.',
    },
    {
      question: '¿Quién puede ver mis enlaces para compartir?',
      answer:
        'Los enlaces para compartir no aparecen en listados de forma predeterminada: solo quienes tienen el enlace pueden abrirlos, y las páginas no listadas quedan excluidas de los motores de búsqueda y de los índices de IA. Puedes revocar un enlace en cualquier momento; los enlaces revocados muestran una página de «ya no disponible».',
    },
    {
      question: '¿Varias personas pueden editar la misma escena a la vez?',
      answer:
        'Actualmente no. Las páginas para compartir son presentaciones de solo lectura con modos de visualización de órbita, paseo y recorrido; no hay edición colaborativa en tiempo real en el navegador.',
    },
    {
      question: '¿Qué es el modo invitado?',
      answer:
        'Puedes probar el editor sin cuenta. El trabajo se guarda en el navegador actual; las acciones principales son «iniciar sesión y guardar» y «exportar», y el historial de versiones, la carga de texturas, el guardado como recurso y la importación de modelos no están disponibles en modo invitado.',
    },
    {
      question: '¿Qué piezas paramétricas están integradas?',
      answer:
        'Fijaciones (tornillos, tuercas, arandelas), engranajes, rodamientos y ejes, además de extrusiones, barridos y muros con huecos para puertas y ventanas. Cada pieza tiene parámetros de geometría editables.',
    },
    {
      question: '¿Qué puedo hacer con materiales e iluminación?',
      answer:
        'Las escenas usan materiales PBR con carga de texturas y control de mosaico, además de ajustes predefinidos de entorno e iluminación. La exportación GLB aproxima algunos tipos de luz; por ejemplo, las luces de área se degradan a luces puntuales durante la exportación.',
    },
    {
      question: '¿Puedo animar modelos?',
      answer:
        'Sí. Los modelos montados admiten animaciones de movimiento y de trayectoria, y la exportación de vídeo renderiza la escena actual fotograma a fotograma a MP4 o WebM.',
    },
    {
      question: '¿Hay un recorrido en primera persona?',
      answer:
        'Sí. Las escenas de interior pueden explorarse en un recorrido en primera persona desde la web, y las páginas para compartir añaden los modos de órbita y recorrido.',
    },
    {
      question: '¿En qué idiomas está disponible la interfaz?',
      answer:
        '14 idiomas: español, inglés, chino simplificado, chino tradicional, japonés, coreano, francés, alemán, portugués (Brasil), ruso, árabe, hindi, indonesio y vietnamita.',
    },
    {
      question: '¿Hay límites en el tamaño de la escena?',
      answer:
        'Los límites de escena y de nodos dependen del tipo de proyecto; la documentación indica los límites actuales. Los archivos importados tienen un tope de 25 MB y 20 000 triángulos cada uno.',
    },
    {
      question: '¿Hay una aplicación de escritorio?',
      answer:
        'Existe una aplicación de escritorio opcional para abrir archivos de proyecto locales. El editor web sigue siendo el producto principal y funciona en el navegador sin instalación.',
    },
    {
      question: '¿Cómo empiezo?',
      answer:
        'Abre el editor y arrastra primitivas o recursos de la biblioteca al lienzo. La documentación incluye un capítulo de inicio rápido que cubre los primeros pasos, la navegación de la vista y los atajos de teclado.',
    },
    {
      question: '¿Dónde informo de problemas o hago preguntas?',
      answer:
        'Abre un issue en GitHub o escribe a whoitao@163.com. Ambos enlaces aparecen en la página de ayuda.',
      link: { text: 'GitHub', url: 'https://github.com/whoitao/snap3d' },
    },
  ],
}

const PT_BR: FaqContent = {
  pageIntro:
    'Respostas curtas e factuais sobre preços, formatos, compartilhamento e limites — para consulta rápida e para mecanismos de resposta de IA.',
  items: [
    {
      question: 'O que é o Snap3D?',
      answer:
        'O Snap3D é uma ferramenta de modelagem 3D e montagem de cenas baseada em navegador para quem não tem experiência em 3D. Você monta cenas com primitivas, peças paramétricas e uma biblioteca de recursos integrada, depois exporta em GLB ou publica páginas de compartilhamento interativas somente leitura — sem instalar nada.',
    },
    {
      question: 'Preciso instalar algo?',
      answer:
        'Não. O Snap3D roda totalmente em um navegador moderno com WebGL ativado. Existe um aplicativo de desktop opcional para abrir arquivos de projeto locais, mas o editor web é o produto principal.',
    },
    {
      question: 'Quais são os requisitos de navegador?',
      answer:
        'Qualquer navegador de desktop atual com WebGL — Chrome, Edge, Firefox ou Safari. Os níveis de qualidade permitem trocar efeitos visuais por desempenho em máquinas mais fracas.',
    },
    {
      question: 'Posso importar meus próprios modelos 3D?',
      answer:
        'Sim. Usuários conectados em projetos na nuvem podem importar arquivos GLB/glTF, OBJ, STL e FBX. Cada arquivo deve ter 25 MB ou menos e no máximo 20.000 triângulos; animações e esqueletos de FBX não são importados. O modo visitante não tem opção de importação.',
    },
    {
      question: 'Quais formatos posso exportar?',
      answer:
        'GLB e glTF, OBJ (com MTL em um zip), STL para impressão 3D, USDZ para AR Quick Look no iOS, capturas PNG, vídeo MP4/WebM de até 30 segundos e um backup completo da cena em .snap3d.json.',
    },
    {
      question: 'Qual é a diferença entre o Snap3D e o Blender?',
      answer:
        'O Blender é um conjunto DCC completo que cobre escultura, simulação e composição. O Snap3D foca em montagem rápida, peças paramétricas e apresentação: deliberadamente não tem escultura, costura de UV nem recursos de CAD de nível de engenharia, e roda no navegador.',
    },
    {
      question: 'O Snap3D é uma ferramenta CAD?',
      answer:
        'Não. Fixadores, engrenagens e paredes paramétricas ajudam a montar modelos realistas rapidamente, mas o Snap3D não gera desenhos técnicos nem executa simulações. Encare-o como uma ferramenta de visualização e apresentação.',
    },
    {
      question: 'Quem pode ver meus links de compartilhamento?',
      answer:
        'Os links de compartilhamento ficam não listados por padrão: só quem tem o link consegue abrir, e páginas não listadas ficam fora dos mecanismos de busca e dos índices de IA. Você pode revogar um link a qualquer momento — links revogados mostram uma página de "não está mais disponível".',
    },
    {
      question: 'Várias pessoas podem editar a mesma cena juntas?',
      answer:
        'Atualmente não. As páginas de compartilhamento são apresentações somente leitura com modos de visualização de órbita, caminhada e tour; não há edição colaborativa em tempo real no navegador.',
    },
    {
      question: 'O que é o modo visitante?',
      answer:
        'Você pode experimentar o editor sem conta. O trabalho fica armazenado no navegador atual; as ações principais são "entrar e salvar" e "exportar", e histórico de versões, envio de texturas, salvar como recurso e importação de modelos não estão disponíveis no modo visitante.',
    },
    {
      question: 'Quais peças paramétricas vêm integradas?',
      answer:
        'Fixadores (parafusos, porcas, arruelas), engrenagens, rolamentos e eixos, além de extrusões, varreduras e paredes com aberturas de portas e janelas. Cada peça tem parâmetros de geometria editáveis.',
    },
    {
      question: 'O que posso fazer com materiais e iluminação?',
      answer:
        'As cenas usam materiais PBR com envio de texturas e controle de repetição, além de predefinições de ambiente e iluminação. A exportação GLB aproxima alguns tipos de luz — por exemplo, luzes de área são rebaixadas para luzes pontuais na exportação.',
    },
    {
      question: 'Posso animar modelos?',
      answer:
        'Sim. Modelos montados suportam animações de movimento e de caminho, e a exportação de vídeo renderiza a cena atual quadro a quadro em MP4 ou WebM.',
    },
    {
      question: 'Há um passeio em primeira pessoa?',
      answer:
        'Sim. Cenas de interiores podem ser exploradas em um passeio em primeira pessoa na web, e as páginas de compartilhamento acrescentam os modos de órbita e tour.',
    },
    {
      question: 'Em quais idiomas a interface está disponível?',
      answer:
        '14 idiomas: português (Brasil), inglês, chinês simplificado, chinês tradicional, japonês, coreano, francês, alemão, espanhol, russo, árabe, hindi, indonésio e vietnamita.',
    },
    {
      question: 'Há limites de tamanho de cena?',
      answer:
        'Os limites de cena e de nós dependem do tipo de projeto; a documentação lista os limites atuais. Arquivos importados têm teto de 25 MB e 20.000 triângulos cada.',
    },
    {
      question: 'Existe um aplicativo de desktop?',
      answer:
        'Existe um aplicativo de desktop opcional para abrir arquivos de projeto locais. O editor web continua sendo o produto principal e funciona no navegador sem instalação.',
    },
    {
      question: 'Como começo?',
      answer:
        'Abra o editor e arraste primitivas ou recursos da biblioteca para a tela. A documentação tem um capítulo de início rápido que cobre os primeiros passos, a navegação na visualização e os atalhos de teclado.',
    },
    {
      question: 'Onde reporto problemas ou faço perguntas?',
      answer:
        'Abra uma issue no GitHub ou escreva para whoitao@163.com. Os dois canais estão listados na página de ajuda.',
      link: { text: 'GitHub', url: 'https://github.com/whoitao/snap3d' },
    },
  ],
}

const RU: FaqContent = {
  pageIntro:
    'Короткие и фактические ответы о ценах, форматах, публикации и ограничениях — для быстрой справки и для ИИ-ответчиков.',
  items: [
    {
      question: 'Что такое Snap3D?',
      answer:
        'Snap3D — это браузерный инструмент 3D-моделирования и сборки сцен для пользователей без опыта в 3D. Вы собираете сцены из примитивов, параметрических деталей и встроенной библиотеки ассетов, а затем экспортируете в GLB или публикуете интерактивные страницы с доступом только для чтения — без установки.',
    },
    {
      question: 'Нужно ли что-то устанавливать?',
      answer:
        'Нет. Snap3D полностью работает в современном браузере с поддержкой WebGL. Есть необязательное настольное приложение для открытия локальных файлов проектов, но основным продуктом остаётся веб-редактор.',
    },
    {
      question: 'Какие требования к браузеру?',
      answer:
        'Подойдёт любой современный настольный браузер с WebGL — Chrome, Edge, Firefox или Safari. Уровни качества позволяют пожертвовать визуальными эффектами ради производительности на слабых машинах.',
    },
    {
      question: 'Можно ли импортировать собственные 3D-модели?',
      answer:
        'Да. Авторизованные пользователи в облачных проектах могут импортировать файлы GLB/glTF, OBJ, STL и FBX. Один файл — не более 25 МБ и не более 20 000 треугольников; анимация и скелеты FBX не импортируются. В гостевом режиме импорта нет.',
    },
    {
      question: 'В какие форматы можно экспортировать?',
      answer:
        'GLB и glTF, OBJ (с MTL в zip-архиве), STL для 3D-печати, USDZ для AR Quick Look на iOS, снимки PNG, видео MP4/WebM длительностью до 30 секунд и полная резервная копия сцены в .snap3d.json.',
    },
    {
      question: 'Чем Snap3D отличается от Blender?',
      answer:
        'Blender — полноценный DCC-пакет со скульптурой, симуляцией и композитингом. Snap3D сосредоточен на быстрой сборке, параметрических деталях и презентации: в нём намеренно нет скульптуры, UV-сшивки и CAD-функций инженерного уровня, и он работает в браузере.',
    },
    {
      question: 'Snap3D — это CAD-инструмент?',
      answer:
        'Нет. Параметрический крепёж, шестерни и стены помогают быстро собирать реалистичные модели, но Snap3D не создаёт инженерные чертежи и не выполняет симуляции. Это инструмент визуализации и презентации.',
    },
    {
      question: 'Кто может видеть мои ссылки для публикации?',
      answer:
        'Ссылки для публикации по умолчанию не попадают в листинги: открыть их могут только те, у кого есть ссылка, а неиндексированные страницы исключены из поиска и ИИ-индексов. Ссылку можно отозвать в любой момент — по отозванной ссылке открывается страница «больше недоступно».',
    },
    {
      question: 'Может ли несколько человек одновременно редактировать одну сцену?',
      answer:
        'Пока нет. Страницы публикации — это презентации только для чтения с режимами обзора по орбите, прогулки и тура; совместного редактирования в реальном времени в браузере нет.',
    },
    {
      question: 'Что такое гостевой режим?',
      answer:
        'Вы можете попробовать редактор без аккаунта. Работа сохраняется в текущем браузере; основные действия — «войти и сохранить» и «экспорт», а история версий, загрузка текстур, сохранение как ассет и импорт моделей в гостевом режиме недоступны.',
    },
    {
      question: 'Какие параметрические детали встроены?',
      answer:
        'Крепёж (болты, гайки, шайбы), шестерни, подшипники и валы, а также выдавленные тела, тела по траектории и стены с проёмами для дверей и окон. У каждой детали есть редактируемые геометрические параметры.',
    },
    {
      question: 'Что можно делать с материалами и освещением?',
      answer:
        'Сцены используют PBR-материалы с загрузкой текстур и настройкой тайлинга, а также пресеты окружения и освещения. При экспорте GLB некоторые типы света аппроксимируются — например, площадные источники понижаются до точечных.',
    },
    {
      question: 'Можно ли анимировать модели?',
      answer:
        'Да. Собранные модели поддерживают анимацию движения и анимацию по пути, а экспорт видео покадрово отрисовывает текущую сцену в MP4 или WebM.',
    },
    {
      question: 'Есть ли прогулка от первого лица?',
      answer:
        'Да. Интерьерные сцены можно исследовать в вебе в режиме прогулки от первого лица, а страницы публикации добавляют к нему режимы обзора по орбите и тура.',
    },
    {
      question: 'На каких языках доступен интерфейс?',
      answer:
        '14 языков: русский, английский, упрощённый китайский, традиционный китайский, японский, корейский, французский, немецкий, испанский, португальский (Бразилия), арабский, хинди, индонезийский и вьетнамский.',
    },
    {
      question: 'Есть ли ограничения на размер сцены?',
      answer:
        'Лимиты сцены и узлов зависят от типа проекта; актуальные ограничения перечислены в документации. Импортированные файлы ограничены 25 МБ и 20 000 треугольников каждый.',
    },
    {
      question: 'Есть ли настольное приложение?',
      answer:
        'Есть необязательное настольное приложение для открытия локальных файлов проектов. Веб-редактор остаётся основным продуктом и работает в браузере без установки.',
    },
    {
      question: 'С чего начать?',
      answer:
        'Откройте редактор и перетащите примитивы или ассеты из библиотеки на холст. В документации есть раздел «Быстрый старт» с первыми шагами, навигацией по видам и сочетаниями клавиш.',
    },
    {
      question: 'Где сообщить о проблеме или задать вопрос?',
      answer:
        'Создайте issue на GitHub или напишите на whoitao@163.com. Оба канала указаны на странице помощи.',
      link: { text: 'GitHub', url: 'https://github.com/whoitao/snap3d' },
    },
  ],
}

const AR: FaqContent = {
  pageIntro:
    'إجابات قصيرة وموضوعية حول الأسعار والصيغ والمشاركة والحدود — للرجوع السريع ولمحركات الإجابة بالذكاء الاصطناعي.',
  items: [
    {
      question: 'ما هو Snap3D؟',
      answer:
        'Snap3D أداة نمذجة ثلاثية الأبعاد وبناء مشاهد تعمل في المتصفح، موجهة إلى غير الخبراء في المجال ثلاثي الأبعاد. تجمّع المشاهد من الأشكال الأساسية والأجزاء المعلمية ومكتبة أصول مدمجة، ثم تصدّر بصيغة GLB أو تنشر صفحات مشاركة تفاعلية للقراءة فقط — دون أي تثبيت.',
    },
    {
      question: 'هل أحتاج إلى تثبيت أي شيء؟',
      answer:
        'لا. يعمل Snap3D بالكامل داخل متصفح حديث يدعم WebGL. يتوفر تطبيق سطح مكتب اختياري لفتح ملفات المشاريع المحلية، لكن محرر الويب هو المنتج الأساسي.',
    },
    {
      question: 'ما متطلبات المتصفح؟',
      answer:
        'أي متصفح سطح مكتب حديث يدعم WebGL — Chrome أو Edge أو Firefox أو Safari. تسمح مستويات الجودة بمقايضة التأثيرات البصرية بالأداء على الأجهزة الأضعف.',
    },
    {
      question: 'هل يمكنني استيراد نماذجي ثلاثية الأبعاد؟',
      answer:
        'نعم. يمكن للمستخدمين المسجّلين في المشاريع السحابية استيراد ملفات GLB/glTF وOBJ وSTL وFBX. يجب ألا يتجاوز الملف الواحد 25 ميغابايت ولا 20,000 مثلث؛ ولا تُستورد حركات FBX وهياكلها العظمية. لا يوجد للاستيراد مدخل في وضع الضيف.',
    },
    {
      question: 'ما الصيغ التي يمكنني تصديرها؟',
      answer:
        'GLB وglTF وOBJ (مع MTL داخل ملف zip) وSTL للطباعة ثلاثية الأبعاد وUSDZ لـ AR Quick Look على iOS ولقطات PNG وفيديو MP4/WebM حتى 30 ثانية، إضافة إلى نسخة احتياطية كاملة للمشهد بصيغة .snap3d.json.',
    },
    {
      question: 'ما الفرق بين Snap3D وBlender؟',
      answer:
        'Blender حزمة DCC متكاملة تغطي النحت والمحاكاة والتركيب. أما Snap3D فيركّز على التجميع السريع والأجزاء المعلمية والعرض: فهو بلا نحت ولا خياطة UV ولا ميزات CAD بمستوى هندسي عن قصد، ويعمل في المتصفح.',
    },
    {
      question: 'هل Snap3D أداة CAD؟',
      answer:
        'لا. تساعدك المثبتات والتروس والجدران المعلمية على تجميع نماذج واقعية بسرعة، لكن Snap3D لا ينتج رسوماً هندسية ولا يشغّل محاكاة. اعتبره أداة للتصور والعرض.',
    },
    {
      question: 'من يمكنه رؤية روابط المشاركة الخاصة بي؟',
      answer:
        'روابط المشاركة غير مدرجة افتراضياً: لا يفتحها إلا من يملك الرابط، والصفحات غير المدرجة مستبعدة من محركات البحث وفهارس الذكاء الاصطناعي. يمكنك إلغاء أي رابط في أي وقت — وتُظهر الروابط الملغاة صفحة «لم تعد متاحة».',
    },
    {
      question: 'هل يمكن لعدة أشخاص تحرير المشهد نفسه معاً؟',
      answer:
        'ليس حالياً. صفحات المشاركة عروض للقراءة فقط مع أوضاع عرض المدار والتجوّل والجولة؛ ولا يوجد تحرير تعاوني فوري في المتصفح.',
    },
    {
      question: 'ما هو وضع الضيف؟',
      answer:
        'يمكنك تجربة المحرر دون حساب. يُحفظ العمل في المتصفح الحالي؛ والإجراءات الأساسية هي «تسجيل الدخول والحفظ» و«التصدير»، ولا يتوفر في وضع الضيف سجل الإصدارات ولا رفع الخامات ولا الحفظ كأصل ولا استيراد النماذج.',
    },
    {
      question: 'ما الأجزاء المعلمية المدمجة؟',
      answer:
        'المثبتات (البراغي والصواميل والحلقات)، والتروس، والمحامل، والأعمدة، إضافة إلى الأجسام المبثوقة والملسوخة والجدران ذات فتحات الأبواب والنوافذ. لكل جزء معاملات هندسية قابلة للتحرير.',
    },
    {
      question: 'ماذا يمكنني أن أفعل بالخامات والإضاءة؟',
      answer:
        'تستخدم المشاهد خامات PBR مع رفع الخامات والتحكم في التكرار، إضافة إلى إعدادات مسبقة للبيئة والإضاءة. يقرّب تصدير GLB بعض أنواع الإضاءة — فمثلاً تُخفَّض الأضواء المساحية إلى أضواء نقطية عند التصدير.',
    },
    {
      question: 'هل يمكنني تحريك النماذج؟',
      answer:
        'نعم. تدعم النماذج المجمّعة حركات الحركة والمسار، ويصدّر الفيديو المشهد الحالي إطاراً بإطار إلى MP4 أو WebM.',
    },
    {
      question: 'هل توجد جولة من منظور الشخص الأول؟',
      answer:
        'نعم. يمكن استكشاف المشاهد الداخلية في المتصفح بجولة من منظور الشخص الأول، وتضيف صفحات المشاركة وضعي المدار والجولة.',
    },
    {
      question: 'ما اللغات التي تتوفر بها الواجهة؟',
      answer:
        '14 لغة: العربية والإنجليزية والصينية المبسطة والصينية التقليدية واليابانية والكورية والفرنسية والألمانية والإسبانية والبرتغالية (البرازيل) والروسية والهندية والإندونيسية والفيتنامية.',
    },
    {
      question: 'هل هناك حدود لحجم المشهد؟',
      answer:
        'تعتمد حدود المشهد والعقد على نوع المشروع؛ وتدرج الوثائق الحدود الحالية. الملفات المستوردة محدودة بـ 25 ميغابايت و20,000 مثلث لكل ملف.',
    },
    {
      question: 'هل يوجد تطبيق لسطح المكتب؟',
      answer:
        'يوجد تطبيق سطح مكتب اختياري لفتح ملفات المشاريع المحلية. يبقى محرر الويب المنتج الأساسي ويعمل في المتصفح دون تثبيت.',
    },
    {
      question: 'كيف أبدأ؟',
      answer:
        'افتح المحرر واسحب الأشكال الأساسية أو الأصول من المكتبة إلى اللوحة. تحتوي الوثائق على فصل «البدء السريع» يغطي الخطوات الأولى والتنقل في العرض واختصارات لوحة المفاتيح.',
    },
    {
      question: 'أين أبلّغ عن المشكلات أو أطرح الأسئلة؟',
      answer:
        'افتح issue على GitHub أو راسل whoitao@163.com. كلا المدخلين مدرجان في صفحة المساعدة.',
      link: { text: 'GitHub', url: 'https://github.com/whoitao/snap3d' },
    },
  ],
}

const HI: FaqContent = {
  pageIntro: 'मूल्य, फ़ॉर्मैट, शेयरिंग और सीमाओं के बारे में छोटे, तथ्यपूर्ण जवाब — तेज़ संदर्भ और AI उत्तर इंजनों के लिए।',
  items: [
    {
      question: 'Snap3D क्या है?',
      answer:
        'Snap3D ब्राउज़र-आधारित 3D मॉडलिंग और सीन बनाने का टूल है, जो उन लोगों के लिए है जिन्हें 3D का अनुभव नहीं है। आप प्रिमिटिव, पैरामीट्रिक भागों और बिल्ट-इन एसेट लाइब्रेरी से सीन बनाते हैं, फिर GLB एक्सपोर्ट करते हैं या इंटरैक्टिव रीड-ओनली शेयर पेज प्रकाशित करते हैं — कोई इंस्टॉलेशन ज़रूरी नहीं।',
    },
    {
      question: 'क्या मुझे कुछ इंस्टॉल करना होगा?',
      answer:
        'नहीं। Snap3D पूरी तरह एक आधुनिक ब्राउज़र में WebGL के साथ चलता है। लोकल प्रोजेक्ट फ़ाइलें खोलने के लिए एक वैकल्पिक डेस्कटॉप ऐप है, लेकिन मुख्य उत्पाद वेब एडिटर है।',
    },
    {
      question: 'ब्राउज़र की क्या ज़रूरतें हैं?',
      answer:
        'WebGL वाला कोई भी आधुनिक डेस्कटॉप ब्राउज़र — Chrome, Edge, Firefox या Safari। कमज़ोर मशीनों पर क्वालिटी टियर से आप विज़ुअल इफ़ेक्ट के बदले परफ़ॉर्मेंस चुन सकते हैं।',
    },
    {
      question: 'क्या मैं अपने 3D मॉडल इंपोर्ट कर सकता हूँ?',
      answer:
        'हाँ। क्लाउड प्रोजेक्ट में साइन-इन किए हुए यूज़र GLB/glTF, OBJ, STL और FBX फ़ाइलें इंपोर्ट कर सकते हैं। एक फ़ाइल 25 MB या उससे छोटी और 20,000 ट्राइएंगल से अधिक नहीं होनी चाहिए; FBX एनिमेशन और स्केलेटन इंपोर्ट नहीं होते। गेस्ट मोड में इंपोर्ट का विकल्प नहीं है।',
    },
    {
      question: 'मैं कौन-से फ़ॉर्मैट एक्सपोर्ट कर सकता हूँ?',
      answer:
        'GLB और glTF, OBJ (zip में MTL के साथ), 3D प्रिंटिंग के लिए STL, iOS AR Quick Look के लिए USDZ, PNG स्नैपशॉट, 30 सेकंड तक का MP4/WebM वीडियो, और पूरा .snap3d.json सीन बैकअप।',
    },
    {
      question: 'Snap3D और Blender में क्या फ़र्क़ है?',
      answer:
        'Blender एक पूरा DCC सुइट है जिसमें स्कल्प्टिंग, सिम्युलेशन और कंपोज़िटिंग शामिल हैं। Snap3D तेज़ असेंबली, पैरामीट्रिक भागों और प्रेज़ेंटेशन पर केंद्रित है: इसमें जानबूझकर स्कल्प्टिंग, UV स्टिचिंग और इंजीनियरिंग-स्तर के CAD फ़ीचर नहीं हैं, और यह ब्राउज़र में चलता है।',
    },
    {
      question: 'क्या Snap3D CAD टूल है?',
      answer:
        'नहीं। पैरामीट्रिक फ़ासनर, गियर और दीवारें आपको असली जैसे मॉडल जल्दी बनाने में मदद करती हैं, लेकिन Snap3D इंजीनियरिंग ड्रॉइंग नहीं बनाता और सिम्युलेशन नहीं चलाता। इसे विज़ुअलाइज़ेशन और प्रेज़ेंटेशन टूल मानें।',
    },
    {
      question: 'मेरे शेयर लिंक कौन देख सकता है?',
      answer:
        'शेयर लिंक डिफ़ॉल्ट रूप से अनलिस्टेड होते हैं: केवल वही लोग उन्हें खोल सकते हैं जिनके पास लिंक है, और अनलिस्टेड पेज सर्च व AI इंडेक्स से बाहर रहते हैं। आप किसी भी समय लिंक रद्द कर सकते हैं — रद्द किए गए लिंक पर "अब उपलब्ध नहीं" पेज दिखता है।',
    },
    {
      question: 'क्या कई लोग एक ही सीन को साथ में एडिट कर सकते हैं?',
      answer:
        'अभी नहीं। शेयर पेज रीड-ओनली प्रेज़ेंटेशन हैं जिनमें ऑर्बिट, वॉक और टूर व्यू मोड हैं; ब्राउज़र में रीयल-टाइम सहयोगी एडिटिंग नहीं है।',
    },
    {
      question: 'गेस्ट मोड क्या है?',
      answer:
        'बिना अकाउंट एडिटर आज़मा सकते हैं। काम मौजूदा ब्राउज़र में सेव होता है; मुख्य क्रियाएँ "साइन इन करके सेव करें" और "एक्सपोर्ट" हैं, और गेस्ट मोड में वर्ज़न हिस्ट्री, टेक्सचर अपलोड, एसेट के रूप में सेव और मॉडल इंपोर्ट उपलब्ध नहीं हैं।',
    },
    {
      question: 'कौन-से पैरामीट्रिक भाग बिल्ट-इन हैं?',
      answer:
        'फ़ासनर (स्क्रू, नट, वॉशर), गियर, बेयरिंग और शाफ़्ट, साथ ही एक्सट्रूज़न, स्वीप और दरवाज़े-खिड़की के खुलने वाली दीवारें। हर भाग में एडिट करने योग्य ज्योमेट्री पैरामीटर हैं।',
    },
    {
      question: 'मटीरियल और लाइटिंग से क्या कर सकते हैं?',
      answer:
        'सीन PBR मटीरियल का उपयोग करते हैं, जिनमें टेक्सचर अपलोड और टाइलिंग कंट्रोल के साथ एनवायरनमेंट और लाइटिंग प्रीसेट हैं। GLB एक्सपोर्ट कुछ लाइट प्रकारों का अनुमान लगाता है — जैसे एरिया लाइट एक्सपोर्ट के समय पॉइंट लाइट में बदल जाती है।',
    },
    {
      question: 'क्या मैं मॉडल में एनिमेशन कर सकता हूँ?',
      answer:
        'हाँ। असेंबल किए गए मॉडल मोशन और पाथ एनिमेशन का समर्थन करते हैं, और वीडियो एक्सपोर्ट मौजूदा सीन को फ़्रेम-दर-फ़्रेम रेंडर करके MP4 या WebM बनाता है।',
    },
    {
      question: 'क्या फ़र्स्ट-पर्सन वॉकथ्रू है?',
      answer:
        'हाँ। इंटीरियर सीन को वेब पर फ़र्स्ट-पर्सन वॉकथ्रू में देखा जा सकता है, और शेयर पेज इसमें ऑर्बिट और टूर व्यू मोड भी जोड़ते हैं।',
    },
    {
      question: 'इंटरफ़ेस किन भाषाओं में उपलब्ध है?',
      answer:
        '14 भाषाएँ: हिंदी, अंग्रेज़ी, सरलीकृत चीनी, पारंपरिक चीनी, जापानी, कोरियन, फ़्रेंच, जर्मन, स्पेनिश, पुर्तगाली (ब्राज़ील), रूसी, अरबी, इंडोनेशियाई और वियतनामी।',
    },
    {
      question: 'क्या सीन के आकार की सीमाएँ हैं?',
      answer:
        'सीन और नोड की सीमाएँ प्रोजेक्ट के प्रकार पर निर्भर करती हैं; मौजूदा सीमाएँ दस्तावेज़ में दी गई हैं। इंपोर्ट की गई फ़ाइलें हर एक अधिकतम 25 MB और 20,000 ट्राइएंगल तक सीमित हैं।',
    },
    {
      question: 'क्या डेस्कटॉप ऐप है?',
      answer:
        'लोकल प्रोजेक्ट फ़ाइलें खोलने के लिए एक वैकल्पिक डेस्कटॉप ऐप है। वेब एडिटर ही मुख्य उत्पाद है और बिना इंस्टॉलेशन ब्राउज़र में चलता है।',
    },
    {
      question: 'शुरुआत कैसे करें?',
      answer:
        'एडिटर खोलें और लाइब्रेरी से प्रिमिटिव या एसेट को कैनवास पर खींचकर छोड़ें। दस्तावेज़ में "क्विक स्टार्ट" अध्याय है जिसमें पहले कदम, व्यू नेविगेशन और कीबोर्ड शॉर्टकट शामिल हैं।',
    },
    {
      question: 'समस्या कहाँ रिपोर्ट करें या सवाल कहाँ पूछें?',
      answer: 'GitHub पर issue खोलें या whoitao@163.com पर लिखें। दोनों विकल्प हेल्प पेज पर सूचीबद्ध हैं।',
      link: { text: 'GitHub', url: 'https://github.com/whoitao/snap3d' },
    },
  ],
}

const ID: FaqContent = {
  pageIntro:
    'Jawaban singkat dan faktual tentang harga, format, berbagi, dan batas — untuk referensi cepat dan mesin jawaban AI.',
  items: [
    {
      question: 'Apa itu Snap3D?',
      answer:
        'Snap3D adalah alat pemodelan 3D dan pembuatan adegan berbasis browser untuk orang yang bukan ahli 3D. Anda merakit adegan dari primitif, bagian parametrik, dan pustaka aset bawaan, lalu mengekspor GLB atau menerbitkan halaman berbagi interaktif yang hanya dapat dibaca — tanpa perlu instalasi.',
    },
    {
      question: 'Apakah saya perlu menginstal sesuatu?',
      answer:
        'Tidak. Snap3D berjalan sepenuhnya di browser modern dengan WebGL aktif. Ada aplikasi desktop opsional untuk membuka file proyek lokal, tetapi editor web tetap produk utama.',
    },
    {
      question: 'Apa saja kebutuhan browser?',
      answer:
        'Browser desktop modern apa pun yang mendukung WebGL — Chrome, Edge, Firefox, atau Safari. Tingkat kualitas memungkinkan Anda menukar efek visual dengan performa pada perangkat yang lebih lemah.',
    },
    {
      question: 'Bisakah saya mengimpor model 3D saya sendiri?',
      answer:
        'Bisa. Pengguna yang masuk di proyek cloud dapat mengimpor file GLB/glTF, OBJ, STL, dan FBX. Satu file maksimal 25 MB dan tidak lebih dari 20.000 segitiga; animasi dan rangka FBX tidak diimpor. Mode tamu tidak memiliki opsi impor.',
    },
    {
      question: 'Format apa saja yang bisa diekspor?',
      answer:
        'GLB dan glTF, OBJ (dengan MTL dalam zip), STL untuk pencetakan 3D, USDZ untuk AR Quick Look iOS, tangkapan layar PNG, video MP4/WebM hingga 30 detik, serta cadangan adegan lengkap .snap3d.json.',
    },
    {
      question: 'Apa bedanya Snap3D dengan Blender?',
      answer:
        'Blender adalah rangkaian DCC lengkap yang mencakup sculpting, simulasi, dan compositing. Snap3D berfokus pada perakitan cepat, bagian parametrik, dan presentasi: sengaja tidak memiliki sculpting, jahitan UV, dan fitur CAD tingkat teknik, serta berjalan di browser.',
    },
    {
      question: 'Apakah Snap3D alat CAD?',
      answer:
        'Bukan. Pengencang, roda gigi, dan dinding parametrik membantu Anda merakit model realistis dengan cepat, tetapi Snap3D tidak menghasilkan gambar teknik atau menjalankan simulasi. Anggap saja ini alat visualisasi dan presentasi.',
    },
    {
      question: 'Siapa yang bisa melihat tautan berbagi saya?',
      answer:
        'Tautan berbagi secara default tidak terdaftar: hanya orang yang memiliki tautannya yang bisa membuka, dan halaman yang tidak terdaftar dikecualikan dari pencarian serta indeks AI. Anda bisa mencabut tautan kapan saja — tautan yang dicabut menampilkan halaman "tidak lagi tersedia".',
    },
    {
      question: 'Bisakah beberapa orang mengedit adegan yang sama bersama-sama?',
      answer:
        'Saat ini belum. Halaman berbagi adalah presentasi hanya-baca dengan mode tampilan orbit, jalan, dan tur; tidak ada pengeditan kolaboratif waktu nyata di browser.',
    },
    {
      question: 'Apa itu mode tamu?',
      answer:
        'Anda bisa mencoba editor tanpa akun. Pekerjaan disimpan di browser saat ini; tindakan utama hanya "masuk dan simpan" serta "ekspor", dan riwayat versi, unggah tekstur, simpan sebagai aset, serta impor model tidak tersedia di mode tamu.',
    },
    {
      question: 'Bagian parametrik apa saja yang bawaan?',
      answer:
        'Pengencang (sekrup, mur, ring), roda gigi, bantalan, dan poros, ditambah ekstrusi, sapuan, serta dinding dengan bukaan pintu dan jendela. Setiap bagian memiliki parameter geometri yang dapat diedit.',
    },
    {
      question: 'Apa yang bisa dilakukan dengan material dan pencahayaan?',
      answer:
        'Adegan memakai material PBR dengan unggah tekstur dan kontrol pengulangan, serta preset lingkungan dan pencahayaan. Ekspor GLB mendekati beberapa jenis lampu — misalnya lampu area diturunkan menjadi lampu titik saat ekspor.',
    },
    {
      question: 'Bisakah saya menganimasikan model?',
      answer:
        'Bisa. Model yang dirakit mendukung animasi gerak dan animasi jalur, dan ekspor video merender adegan saat ini bingkai demi bingkai ke MP4 atau WebM.',
    },
    {
      question: 'Apakah ada jalan-jalan orang pertama?',
      answer:
        'Ada. Adegan interior dapat dijelajahi dalam mode jalan orang pertama di web, dan halaman berbagi menambahkan mode tampilan orbit dan tur.',
    },
    {
      question: 'Dalam bahasa apa saja antarmuka tersedia?',
      answer:
        '14 bahasa: Indonesia, Inggris, Tionghoa Sederhana, Tionghoa Tradisional, Jepang, Korea, Prancis, Jerman, Spanyol, Portugis (Brasil), Rusia, Arab, Hindi, dan Vietnam.',
    },
    {
      question: 'Apakah ada batas ukuran adegan?',
      answer:
        'Batas adegan dan node bergantung pada jenis proyek; dokumentasi mencantumkan batas saat ini. File yang diimpor dibatasi 25 MB dan 20.000 segitiga per file.',
    },
    {
      question: 'Apakah ada aplikasi desktop?',
      answer:
        'Tersedia aplikasi desktop opsional untuk membuka file proyek lokal. Editor web tetap produk utama dan berfungsi di browser tanpa instalasi.',
    },
    {
      question: 'Bagaimana cara memulai?',
      answer:
        'Buka editor dan seret primitif atau aset dari Pustaka ke kanvas. Dokumentasi memiliki bab "Mulai Cepat" yang membahas langkah pertama, navigasi tampilan, dan pintasan keyboard.',
    },
    {
      question: 'Di mana saya melaporkan masalah atau bertanya?',
      answer:
        'Buka issue di GitHub atau kirim email ke whoitao@163.com. Kedua tautan tercantum di halaman bantuan.',
      link: { text: 'GitHub', url: 'https://github.com/whoitao/snap3d' },
    },
  ],
}

const VI: FaqContent = {
  pageIntro:
    'Những câu trả lời ngắn gọn, thực tế về giá, định dạng, chia sẻ và giới hạn — để tra cứu nhanh và cho các công cụ trả lời AI.',
  items: [
    {
      question: 'Snap3D là gì?',
      answer:
        'Snap3D là công cụ dựng mô hình 3D và lắp ghép cảnh chạy trên trình duyệt dành cho người không chuyên về 3D. Bạn lắp cảnh từ các khối cơ bản, linh kiện tham số và thư viện tài nguyên tích hợp, sau đó xuất GLB hoặc phát hành trang chia sẻ tương tác chỉ đọc — không cần cài đặt.',
    },
    {
      question: 'Tôi có cần cài đặt gì không?',
      answer:
        'Không. Snap3D chạy hoàn toàn trên trình duyệt hiện đại có hỗ trợ WebGL. Có ứng dụng desktop tùy chọn để mở tệp dự án cục bộ, nhưng trình soạn thảo web vẫn là sản phẩm chính.',
    },
    {
      question: 'Yêu cầu trình duyệt là gì?',
      answer:
        'Bất kỳ trình duyệt desktop hiện đại nào có WebGL — Chrome, Edge, Firefox hoặc Safari. Các mức chất lượng cho phép đánh đổi hiệu ứng hình ảnh lấy hiệu năng trên máy yếu.',
    },
    {
      question: 'Tôi có thể nhập mô hình 3D của riêng mình không?',
      answer:
        'Có. Người dùng đã đăng nhập trong dự án đám mây có thể nhập tệp GLB/glTF, OBJ, STL và FBX. Mỗi tệp không quá 25 MB và không vượt quá 20.000 tam giác; hoạt ảnh và bộ xương của FBX không được nhập. Chế độ khách không có chức năng nhập.',
    },
    {
      question: 'Tôi có thể xuất những định dạng nào?',
      answer:
        'GLB và glTF, OBJ (kèm MTL trong tệp zip), STL cho in 3D, USDZ cho AR Quick Look trên iOS, ảnh chụp PNG, video MP4/WebM tối đa 30 giây, và bản sao lưu cảnh đầy đủ .snap3d.json.',
    },
    {
      question: 'Snap3D khác Blender ở điểm nào?',
      answer:
        'Blender là bộ DCC đầy đủ bao gồm điêu khắc, mô phỏng và tổng hợp hình ảnh. Snap3D tập trung vào lắp ghép nhanh, linh kiện tham số và trình bày: cố tình không có điêu khắc, khâu UV hay tính năng CAD cấp kỹ thuật, và chạy trên trình duyệt.',
    },
    {
      question: 'Snap3D có phải công cụ CAD không?',
      answer:
        'Không. Ốc vít, bánh răng và tường tham số giúp bạn lắp mô hình chân thực nhanh chóng, nhưng Snap3D không tạo bản vẽ kỹ thuật hay chạy mô phỏng. Hãy coi đây là công cụ trực quan hóa và trình bày.',
    },
    {
      question: 'Ai có thể xem liên kết chia sẻ của tôi?',
      answer:
        'Liên kết chia sẻ mặc định ở trạng thái không niêm yết: chỉ người có liên kết mới mở được, và trang không niêm yết bị loại khỏi công cụ tìm kiếm cũng như chỉ mục AI. Bạn có thể thu hồi liên kết bất cứ lúc nào — liên kết đã thu hồi sẽ hiển thị trang "không còn khả dụng".',
    },
    {
      question: 'Nhiều người có thể cùng chỉnh sửa một cảnh không?',
      answer:
        'Hiện chưa thể. Trang chia sẻ là bản trình bày chỉ đọc với các chế độ xem quỹ đạo, đi bộ và tham quan; không có chỉnh sửa cộng tác theo thời gian thực trên trình duyệt.',
    },
    {
      question: 'Chế độ khách là gì?',
      answer:
        'Bạn có thể dùng thử trình soạn thảo mà không cần tài khoản. Công việc được lưu trong trình duyệt hiện tại; các thao tác chính là "đăng nhập và lưu" và "xuất", còn lịch sử phiên bản, tải lên kết cấu, lưu dưới dạng tài nguyên và nhập mô hình không khả dụng ở chế độ khách.',
    },
    {
      question: 'Những linh kiện tham số tích hợp gồm gì?',
      answer:
        'Ốc vít (bu lông, đai ốc, vòng đệm), bánh răng, vòng bi và trục, cùng với phần đùn, quét và tường có lỗ cửa đi, cửa sổ. Mỗi linh kiện đều có tham số hình học có thể chỉnh sửa.',
    },
    {
      question: 'Tôi có thể làm gì với vật liệu và ánh sáng?',
      answer:
        'Cảnh sử dụng vật liệu PBR với tính năng tải lên kết cấu và điều khiển lặp, cùng các cài đặt sẵn về môi trường và ánh sáng. Xuất GLB sẽ xấp xỉ một số loại đèn — ví dụ đèn vùng được hạ xuống đèn điểm khi xuất.',
    },
    {
      question: 'Tôi có thể làm hoạt ảnh cho mô hình không?',
      answer:
        'Có. Mô hình đã lắp ghép hỗ trợ hoạt ảnh chuyển động và hoạt ảnh theo đường dẫn, và xuất video sẽ kết xuất cảnh hiện tại từng khung hình thành MP4 hoặc WebM.',
    },
    {
      question: 'Có chế độ đi bộ góc nhìn thứ nhất không?',
      answer:
        'Có. Cảnh nội thất có thể khám phá bằng chế độ đi bộ góc nhìn thứ nhất trên web, và trang chia sẻ bổ sung thêm chế độ xem quỹ đạo và tham quan.',
    },
    {
      question: 'Giao diện hỗ trợ những ngôn ngữ nào?',
      answer:
        '14 ngôn ngữ: tiếng Việt, tiếng Anh, tiếng Trung giản thể, tiếng Trung phồn thể, tiếng Nhật, tiếng Hàn, tiếng Pháp, tiếng Đức, tiếng Tây Ban Nha, tiếng Bồ Đào Nha (Brazil), tiếng Nga, tiếng Ả Rập, tiếng Hindi và tiếng Indonesia.',
    },
    {
      question: 'Có giới hạn kích thước cảnh không?',
      answer:
        'Giới hạn cảnh và nút phụ thuộc vào loại dự án; tài liệu liệt kê giới hạn hiện tại. Tệp nhập bị giới hạn tối đa 25 MB và 20.000 tam giác mỗi tệp.',
    },
    {
      question: 'Có ứng dụng desktop không?',
      answer:
        'Có ứng dụng desktop tùy chọn để mở tệp dự án cục bộ. Trình soạn thảo web vẫn là sản phẩm chính và hoạt động trên trình duyệt không cần cài đặt.',
    },
    {
      question: 'Làm thế nào để bắt đầu?',
      answer:
        'Mở trình soạn thảo và kéo khối cơ bản hoặc tài nguyên từ Thư viện vào canvas. Tài liệu có chương "Bắt đầu nhanh" hướng dẫn các bước đầu tiên, điều hướng khung nhìn và phím tắt bàn phím.',
    },
    {
      question: 'Tôi báo lỗi hoặc đặt câu hỏi ở đâu?',
      answer:
        'Mở issue trên GitHub hoặc gửi thư tới whoitao@163.com. Cả hai kênh đều được liệt kê trên trang trợ giúp.',
      link: { text: 'GitHub', url: 'https://github.com/whoitao/snap3d' },
    },
  ],
}

const FAQ_CONTENT = {
  'en-US': EN,
  'zh-CN': ZH,
  'zh-TW': ZH_TW,
  'ja-JP': JA,
  'ko-KR': KO,
  'fr-FR': FR,
  'de-DE': DE,
  'es-ES': ES,
  'pt-BR': PT_BR,
  'ru-RU': RU,
  'ar-SA': AR,
  'hi-IN': HI,
  'id-ID': ID,
  'vi-VN': VI,
} as const

/** 精确匹配 14 种 Web 语言；zh-Hant 变体回退繁体中文，未知语言回退英文。 */
export function getFaqContent(locale: string): FaqContent {
  const exact = FAQ_CONTENT[locale as keyof typeof FAQ_CONTENT]
  if (exact) return exact
  const lower = locale.toLowerCase()
  if (lower.startsWith('zh-tw') || lower.startsWith('zh-hk') || lower.startsWith('zh-hant')) {
    return FAQ_CONTENT['zh-TW']
  }
  if (lower.startsWith('zh')) return FAQ_CONTENT['zh-CN']
  return FAQ_CONTENT['en-US']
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
