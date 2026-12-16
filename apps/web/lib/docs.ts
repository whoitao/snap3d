export interface DocsChapter {
  id: string
  label: string
}

export interface DocsUnit {
  id: string
  label: string
  chapters: DocsChapter[]
}

/** 与 manual.zh-CN.md 的两级目录严格一致；顺序即正文顺序。 */
export const DOCS_OUTLINE: DocsUnit[] = [
  {
    id: 'unit-1',
    label: '入门',
    chapters: [
      { id: 'quick-start', label: '快速上手' },
      { id: 'interface', label: '界面总览' },
    ],
  },
  {
    id: 'unit-2',
    label: '视图与选择',
    chapters: [
      { id: 'view', label: '视图导航' },
      { id: 'select', label: '选择对象' },
    ],
  },
  {
    id: 'unit-3',
    label: '对象编辑',
    chapters: [
      { id: 'transform', label: '变换对象' },
      { id: 'align-group', label: '对齐、分布与成组' },
      { id: 'hierarchy', label: '层级面板' },
      { id: 'add-copy-delete', label: '新增、复制、删除与撤销' },
      { id: 'geometry', label: '几何参数' },
    ],
  },
  {
    id: 'unit-4',
    label: '外观',
    chapters: [
      { id: 'material', label: '材质与贴图' },
      { id: 'light-camera', label: '灯光与相机' },
      { id: 'environment', label: '环境与背景' },
    ],
  },
  {
    id: 'unit-5',
    label: '项目与交付',
    chapters: [
      { id: 'file', label: '文件与项目' },
      { id: 'publish', label: '发布与分享' },
      { id: 'versions', label: '版本历史' },
      { id: 'save-as-asset', label: '存为素材' },
      { id: 'animation-delivery', label: '动画与交付' },
    ],
  },
  {
    id: 'unit-6',
    label: '界面与速查',
    chapters: [
      { id: 'layout-panels', label: '面板与布局' },
      { id: 'shortcut-table', label: '键盘快捷键总表' },
      { id: 'mouse-table', label: '鼠标操作速查' },
      { id: 'no-shortcut', label: '没有快捷键的操作' },
    ],
  },
]

/** 英文版目录；章节 id 与中文版一一对应。 */
export const DOCS_OUTLINE_EN: DocsUnit[] = [
  {
    id: 'unit-1',
    label: 'Getting started',
    chapters: [
      { id: 'quick-start', label: 'Quick start' },
      { id: 'interface', label: 'Interface overview' },
    ],
  },
  {
    id: 'unit-2',
    label: 'View and selection',
    chapters: [
      { id: 'view', label: 'View navigation' },
      { id: 'select', label: 'Selecting objects' },
    ],
  },
  {
    id: 'unit-3',
    label: 'Object editing',
    chapters: [
      { id: 'transform', label: 'Transforming objects' },
      { id: 'align-group', label: 'Align, distribute, and group' },
      { id: 'hierarchy', label: 'Hierarchy panel' },
      { id: 'add-copy-delete', label: 'Add, duplicate, delete, and undo' },
      { id: 'geometry', label: 'Geometry parameters' },
    ],
  },
  {
    id: 'unit-4',
    label: 'Appearance',
    chapters: [
      { id: 'material', label: 'Materials and textures' },
      { id: 'light-camera', label: 'Lights and cameras' },
      { id: 'environment', label: 'Environment and background' },
    ],
  },
  {
    id: 'unit-5',
    label: 'Project and delivery',
    chapters: [
      { id: 'file', label: 'Files and projects' },
      { id: 'publish', label: 'Publish and share' },
      { id: 'versions', label: 'Version history' },
      { id: 'save-as-asset', label: 'Save as asset' },
      { id: 'animation-delivery', label: 'Animation and delivery' },
    ],
  },
  {
    id: 'unit-6',
    label: 'Interface and quick reference',
    chapters: [
      { id: 'layout-panels', label: 'Panels and layout' },
      { id: 'shortcut-table', label: 'Keyboard shortcuts' },
      { id: 'mouse-table', label: 'Mouse operations' },
      { id: 'no-shortcut', label: 'Actions without shortcuts' },
    ],
  },
]

/** 繁體中文版目录；章节 id 与中文版一一对应。 */
export const DOCS_OUTLINE_ZH_TW: DocsUnit[] = [
  {
    id: 'unit-1',
    label: '入門',
    chapters: [
      { id: 'quick-start', label: '快速上手' },
      { id: 'interface', label: '介面總覽' },
    ],
  },
  {
    id: 'unit-2',
    label: '檢視與選取',
    chapters: [
      { id: 'view', label: '檢視導航' },
      { id: 'select', label: '選取物件' },
    ],
  },
  {
    id: 'unit-3',
    label: '物件編輯',
    chapters: [
      { id: 'transform', label: '變換物件' },
      { id: 'align-group', label: '對齊、分佈與群組' },
      { id: 'hierarchy', label: '階層面板' },
      { id: 'add-copy-delete', label: '新增、複製、刪除與復原' },
      { id: 'geometry', label: '幾何參數' },
    ],
  },
  {
    id: 'unit-4',
    label: '外觀',
    chapters: [
      { id: 'material', label: '材質與貼圖' },
      { id: 'light-camera', label: '燈光與相機' },
      { id: 'environment', label: '環境與背景' },
    ],
  },
  {
    id: 'unit-5',
    label: '專案與交付',
    chapters: [
      { id: 'file', label: '檔案與專案' },
      { id: 'publish', label: '發佈與分享' },
      { id: 'versions', label: '版本歷史' },
      { id: 'save-as-asset', label: '存為素材' },
      { id: 'animation-delivery', label: '動畫與交付' },
    ],
  },
  {
    id: 'unit-6',
    label: '介面與速查',
    chapters: [
      { id: 'layout-panels', label: '面板與版面配置' },
      { id: 'shortcut-table', label: '鍵盤快速鍵總表' },
      { id: 'mouse-table', label: '滑鼠操作速查' },
      { id: 'no-shortcut', label: '沒有快速鍵的操作' },
    ],
  },
]

/** 日本語版目录；章节 id 与中文版一一对应。 */
export const DOCS_OUTLINE_JA: DocsUnit[] = [
  {
    id: 'unit-1',
    label: 'はじめに',
    chapters: [
      { id: 'quick-start', label: 'クイックスタート' },
      { id: 'interface', label: '画面の概要' },
    ],
  },
  {
    id: 'unit-2',
    label: 'ビューと選択',
    chapters: [
      { id: 'view', label: 'ビューナビゲーション' },
      { id: 'select', label: 'オブジェクトの選択' },
    ],
  },
  {
    id: 'unit-3',
    label: 'オブジェクト編集',
    chapters: [
      { id: 'transform', label: 'オブジェクトのトランスフォーム' },
      { id: 'align-group', label: '整列、分布、グループ化' },
      { id: 'hierarchy', label: '階層パネル' },
      { id: 'add-copy-delete', label: '追加、コピー、削除、元に戻す' },
      { id: 'geometry', label: 'ジオメトリパラメータ' },
    ],
  },
  {
    id: 'unit-4',
    label: '外観',
    chapters: [
      { id: 'material', label: 'マテリアルとテクスチャ' },
      { id: 'light-camera', label: 'ライトとカメラ' },
      { id: 'environment', label: '環境と背景' },
    ],
  },
  {
    id: 'unit-5',
    label: 'プロジェクトと納品',
    chapters: [
      { id: 'file', label: 'ファイルとプロジェクト' },
      { id: 'publish', label: '公開と共有' },
      { id: 'versions', label: 'バージョン履歴' },
      { id: 'save-as-asset', label: 'アセットとして保存' },
      { id: 'animation-delivery', label: 'アニメーションと書き出し' },
    ],
  },
  {
    id: 'unit-6',
    label: 'インターフェースとクイックリファレンス',
    chapters: [
      { id: 'layout-panels', label: 'パネルとレイアウト' },
      { id: 'shortcut-table', label: 'キーボードショートカット一覧' },
      { id: 'mouse-table', label: 'マウス操作クイックリファレンス' },
      { id: 'no-shortcut', label: 'ショートカットのない操作' },
    ],
  },
]

/** 한국어판 목차. 장/절 id는 중국어판과 1:1 대응. */
export const DOCS_OUTLINE_KO: DocsUnit[] = [
  {
    id: 'unit-1',
    label: '시작하기',
    chapters: [
      { id: 'quick-start', label: '빠른 시작' },
      { id: 'interface', label: '화면 개요' },
    ],
  },
  {
    id: 'unit-2',
    label: '뷰 및 선택',
    chapters: [
      { id: 'view', label: '뷰 내비게이션' },
      { id: 'select', label: '객체 선택' },
    ],
  },
  {
    id: 'unit-3',
    label: '객체 편집',
    chapters: [
      { id: 'transform', label: '객체 변환' },
      { id: 'align-group', label: '정렬, 배분 및 그룹화' },
      { id: 'hierarchy', label: '계층 패널' },
      { id: 'add-copy-delete', label: '추가, 복사, 삭제 및 실행 취소' },
      { id: 'geometry', label: '지오메트리 파라미터' },
    ],
  },
  {
    id: 'unit-4',
    label: '외관',
    chapters: [
      { id: 'material', label: '머티리얼과 텍스처' },
      { id: 'light-camera', label: '조명과 카메라' },
      { id: 'environment', label: '환경과 배경' },
    ],
  },
  {
    id: 'unit-5',
    label: '프로젝트와 전달',
    chapters: [
      { id: 'file', label: '파일과 프로젝트' },
      { id: 'publish', label: '게시와 공유' },
      { id: 'versions', label: '버전 기록' },
      { id: 'save-as-asset', label: '에셋으로 저장' },
      { id: 'animation-delivery', label: '애니메이션과 내보내기' },
    ],
  },
  {
    id: 'unit-6',
    label: '인터페이스와 빠른 참조',
    chapters: [
      { id: 'layout-panels', label: '패널과 레이아웃' },
      { id: 'shortcut-table', label: '키보드 단축키 전체 표' },
      { id: 'mouse-table', label: '마우스 조작 빠른 참조' },
      { id: 'no-shortcut', label: '단축키가 없는 작업' },
    ],
  },
]

/** Table des matières française ; les id de chapitre correspondent à la version chinoise. */
export const DOCS_OUTLINE_FR: DocsUnit[] = [
  {
    id: 'unit-1',
    label: 'Prise en main',
    chapters: [
      { id: 'quick-start', label: 'Démarrage rapide' },
      { id: 'interface', label: "Vue d'ensemble de l'interface" },
    ],
  },
  {
    id: 'unit-2',
    label: 'Vue et sélection',
    chapters: [
      { id: 'view', label: 'Navigation dans la vue' },
      { id: 'select', label: 'Sélectionner des objets' },
    ],
  },
  {
    id: 'unit-3',
    label: 'Édition des objets',
    chapters: [
      { id: 'transform', label: 'Transformer les objets' },
      { id: 'align-group', label: 'Alignement, répartition et groupement' },
      { id: 'hierarchy', label: 'Panneau Hiérarchie' },
      { id: 'add-copy-delete', label: 'Ajout, copie, suppression et annulation' },
      { id: 'geometry', label: 'Paramètres de géométrie' },
    ],
  },
  {
    id: 'unit-4',
    label: 'Apparence',
    chapters: [
      { id: 'material', label: 'Matériaux et textures' },
      { id: 'light-camera', label: 'Lumières et caméras' },
      { id: 'environment', label: 'Environnement et arrière-plan' },
    ],
  },
  {
    id: 'unit-5',
    label: 'Projets et livraison',
    chapters: [
      { id: 'file', label: 'Fichiers et projets' },
      { id: 'publish', label: 'Publier et partager' },
      { id: 'versions', label: 'Historique des versions' },
      { id: 'save-as-asset', label: 'Enregistrer comme actif' },
      { id: 'animation-delivery', label: 'Animation et export' },
    ],
  },
  {
    id: 'unit-6',
    label: 'Interface et aide-mémoire',
    chapters: [
      { id: 'layout-panels', label: 'Panneaux et disposition' },
      { id: 'shortcut-table', label: 'Tableau complet des raccourcis clavier' },
      { id: 'mouse-table', label: 'Aide-mémoire des opérations à la souris' },
      { id: 'no-shortcut', label: 'Opérations sans raccourci' },
    ],
  },
]

/** Deutsches Inhaltsverzeichnis ; Kapitel-IDs entsprechen der chinesischen Fassung. */
export const DOCS_OUTLINE_DE: DocsUnit[] = [
  {
    id: 'unit-1',
    label: 'Erste Schritte',
    chapters: [
      { id: 'quick-start', label: 'Schnellstart' },
      { id: 'interface', label: 'Oberflächenübersicht' },
    ],
  },
  {
    id: 'unit-2',
    label: 'Ansicht und Auswahl',
    chapters: [
      { id: 'view', label: 'Ansichtsnavigation' },
      { id: 'select', label: 'Objekte auswählen' },
    ],
  },
  {
    id: 'unit-3',
    label: 'Objekte bearbeiten',
    chapters: [
      { id: 'transform', label: 'Objekte transformieren' },
      { id: 'align-group', label: 'Ausrichten, Verteilen und Gruppieren' },
      { id: 'hierarchy', label: 'Hierarchie-Panel' },
      { id: 'add-copy-delete', label: 'Hinzufügen, Kopieren, Löschen und Rückgängig' },
      { id: 'geometry', label: 'Geometrieparameter' },
    ],
  },
  {
    id: 'unit-4',
    label: 'Erscheinungsbild',
    chapters: [
      { id: 'material', label: 'Materialien und Texturen' },
      { id: 'light-camera', label: 'Lichter und Kameras' },
      { id: 'environment', label: 'Umgebung und Hintergrund' },
    ],
  },
  {
    id: 'unit-5',
    label: 'Projekte und Bereitstellung',
    chapters: [
      { id: 'file', label: 'Dateien und Projekte' },
      { id: 'publish', label: 'Veröffentlichen und Teilen' },
      { id: 'versions', label: 'Versionsverlauf' },
      { id: 'save-as-asset', label: 'Als Asset speichern' },
      { id: 'animation-delivery', label: 'Animation und Export' },
    ],
  },
  {
    id: 'unit-6',
    label: 'Oberfläche und Schnellreferenz',
    chapters: [
      { id: 'layout-panels', label: 'Panels und Layout' },
      { id: 'shortcut-table', label: 'Gesamtübersicht der Tastenkürzel' },
      { id: 'mouse-table', label: 'Schnellreferenz Mausoperationen' },
      { id: 'no-shortcut', label: 'Aktionen ohne Tastenkürzel' },
    ],
  },
]

/** Índice en español ; los id de capítulo corresponden a la versión china. */
export const DOCS_OUTLINE_ES: DocsUnit[] = [
  {
    id: 'unit-1',
    label: 'Primeros pasos',
    chapters: [
      { id: 'quick-start', label: 'Inicio rápido' },
      { id: 'interface', label: 'Descripción general de la interfaz' },
    ],
  },
  {
    id: 'unit-2',
    label: 'Vista y selección',
    chapters: [
      { id: 'view', label: 'Navegación de vista' },
      { id: 'select', label: 'Seleccionar objetos' },
    ],
  },
  {
    id: 'unit-3',
    label: 'Edición de objetos',
    chapters: [
      { id: 'transform', label: 'Transformar objetos' },
      { id: 'align-group', label: 'Alinear, distribuir y agrupar' },
      { id: 'hierarchy', label: 'Panel de jerarquía' },
      { id: 'add-copy-delete', label: 'Añadir, copiar, eliminar y deshacer' },
      { id: 'geometry', label: 'Parámetros de geometría' },
    ],
  },
  {
    id: 'unit-4',
    label: 'Apariencia',
    chapters: [
      { id: 'material', label: 'Materiales y texturas' },
      { id: 'light-camera', label: 'Luces y cámaras' },
      { id: 'environment', label: 'Entorno y fondo' },
    ],
  },
  {
    id: 'unit-5',
    label: 'Proyectos y entrega',
    chapters: [
      { id: 'file', label: 'Archivos y proyectos' },
      { id: 'publish', label: 'Publicación y uso compartido' },
      { id: 'versions', label: 'Historial de versiones' },
      { id: 'save-as-asset', label: 'Guardar como recurso' },
      { id: 'animation-delivery', label: 'Animación y exportación' },
    ],
  },
  {
    id: 'unit-6',
    label: 'Interfaz y referencia rápida',
    chapters: [
      { id: 'layout-panels', label: 'Paneles y disposición' },
      { id: 'shortcut-table', label: 'Tabla general de atajos de teclado' },
      { id: 'mouse-table', label: 'Referencia rápida de operaciones con el ratón' },
      { id: 'no-shortcut', label: 'Operaciones sin atajos de teclado' },
    ],
  },
]

/** Índice em português ; os ids de capítulo correspondem à versão chinesa. */
export const DOCS_OUTLINE_PT: DocsUnit[] = [
  {
    id: 'unit-1',
    label: 'Introdução',
    chapters: [
      { id: 'quick-start', label: 'Início rápido' },
      { id: 'interface', label: 'Visão geral da interface' },
    ],
  },
  {
    id: 'unit-2',
    label: 'Vista e seleção',
    chapters: [
      { id: 'view', label: 'Navegação da vista' },
      { id: 'select', label: 'Selecionar objetos' },
    ],
  },
  {
    id: 'unit-3',
    label: 'Edição de objetos',
    chapters: [
      { id: 'transform', label: 'Transformar objetos' },
      { id: 'align-group', label: 'Alinhar, distribuir e agrupar' },
      { id: 'hierarchy', label: 'Painel de hierarquia' },
      { id: 'add-copy-delete', label: 'Adicionar, copiar, excluir e desfazer' },
      { id: 'geometry', label: 'Parâmetros de geometria' },
    ],
  },
  {
    id: 'unit-4',
    label: 'Aparência',
    chapters: [
      { id: 'material', label: 'Materiais e texturas' },
      { id: 'light-camera', label: 'Luzes e câmeras' },
      { id: 'environment', label: 'Ambiente e fundo' },
    ],
  },
  {
    id: 'unit-5',
    label: 'Projeto e entrega',
    chapters: [
      { id: 'file', label: 'Arquivos e projetos' },
      { id: 'publish', label: 'Publicação e compartilhamento' },
      { id: 'versions', label: 'Histórico de versões' },
      { id: 'save-as-asset', label: 'Salvar como recurso' },
      { id: 'animation-delivery', label: 'Animação e exportação' },
    ],
  },
  {
    id: 'unit-6',
    label: 'Interface e referência rápida',
    chapters: [
      { id: 'layout-panels', label: 'Painéis e layout' },
      { id: 'shortcut-table', label: 'Tabela geral de atalhos de teclado' },
      { id: 'mouse-table', label: 'Referência rápida de operações com o mouse' },
      { id: 'no-shortcut', label: 'Operações sem atalhos' },
    ],
  },
]

/** Daftar isi bahasa Indonesia ; id bab sesuai versi bahasa Mandarin. */
export const DOCS_OUTLINE_ID: DocsUnit[] = [
  {
    id: 'unit-1',
    label: 'Memulai',
    chapters: [
      { id: 'quick-start', label: 'Mulai cepat' },
      { id: 'interface', label: 'Ikhtisar antarmuka' },
    ],
  },
  {
    id: 'unit-2',
    label: 'Tampilan dan Pilihan',
    chapters: [
      { id: 'view', label: 'Navigasi Tampilan' },
      { id: 'select', label: 'Memilih Objek' },
    ],
  },
  {
    id: 'unit-3',
    label: 'Pengeditan Objek',
    chapters: [
      { id: 'transform', label: 'Transformasi Objek' },
      { id: 'align-group', label: 'Ratakan, Distribusikan, dan Grup' },
      { id: 'hierarchy', label: 'Panel Hierarki' },
      { id: 'add-copy-delete', label: 'Tambah, Salin, Hapus, dan Urungkan' },
      { id: 'geometry', label: 'Parameter Geometri' },
    ],
  },
  {
    id: 'unit-4',
    label: 'Tampilan',
    chapters: [
      { id: 'material', label: 'Material dan Tekstur' },
      { id: 'light-camera', label: 'Cahaya dan Kamera' },
      { id: 'environment', label: 'Lingkungan dan Latar Belakang' },
    ],
  },
  {
    id: 'unit-5',
    label: 'Proyek dan Pengiriman',
    chapters: [
      { id: 'file', label: 'File dan Proyek' },
      { id: 'publish', label: 'Publikasi dan berbagi' },
      { id: 'versions', label: 'Riwayat versi' },
      { id: 'save-as-asset', label: 'Simpan sebagai aset' },
      { id: 'animation-delivery', label: 'Animasi dan ekspor' },
    ],
  },
  {
    id: 'unit-6',
    label: 'Antarmuka dan Referensi Cepat',
    chapters: [
      { id: 'layout-panels', label: 'Panel dan Tata Letak' },
      { id: 'shortcut-table', label: 'Tabel Lengkap Pintasan Keyboard' },
      { id: 'mouse-table', label: 'Referensi Cepat Operasi Mouse' },
      { id: 'no-shortcut', label: 'Operasi Tanpa Pintasan' },
    ],
  },
]

/** Оглавление на русском ; идентификаторы глав соответствуют китайской версии. */
export const DOCS_OUTLINE_RU: DocsUnit[] = [
  {
    id: 'unit-1',
    label: 'Начало работы',
    chapters: [
      { id: 'quick-start', label: 'Быстрый старт' },
      { id: 'interface', label: 'Обзор интерфейса' },
    ],
  },
  {
    id: 'unit-2',
    label: 'Вид и выбор',
    chapters: [
      { id: 'view', label: 'Навигация по виду' },
      { id: 'select', label: 'Выбор объектов' },
    ],
  },
  {
    id: 'unit-3',
    label: 'Редактирование объектов',
    chapters: [
      { id: 'transform', label: 'Трансформация объектов' },
      { id: 'align-group', label: 'Выравнивание, распределение и группировка' },
      { id: 'hierarchy', label: 'Панель иерархии' },
      { id: 'add-copy-delete', label: 'Добавление, копирование, удаление и отмена' },
      { id: 'geometry', label: 'Параметры геометрии' },
    ],
  },
  {
    id: 'unit-4',
    label: 'Внешний вид',
    chapters: [
      { id: 'material', label: 'Материалы и текстуры' },
      { id: 'light-camera', label: 'Источники света и камеры' },
      { id: 'environment', label: 'Окружение и фон' },
    ],
  },
  {
    id: 'unit-5',
    label: 'Проект и публикация',
    chapters: [
      { id: 'file', label: 'Файлы и проекты' },
      { id: 'publish', label: 'Публикация и общий доступ' },
      { id: 'versions', label: 'История версий' },
      { id: 'save-as-asset', label: 'Сохранить как ресурс' },
      { id: 'animation-delivery', label: 'Анимация и экспорт' },
    ],
  },
  {
    id: 'unit-6',
    label: 'Интерфейс и краткий справочник',
    chapters: [
      { id: 'layout-panels', label: 'Панели и раскладка' },
      { id: 'shortcut-table', label: 'Сводная таблица горячих клавиш' },
      { id: 'mouse-table', label: 'Краткий справочник по работе с мышью' },
      { id: 'no-shortcut', label: 'Операции без горячих клавиш' },
    ],
  },
]

/** Mục lục tiếng Việt ; id chương tương ứng với bản tiếng Trung. */
export const DOCS_OUTLINE_VI: DocsUnit[] = [
  {
    id: 'unit-1',
    label: 'Bắt đầu',
    chapters: [
      { id: 'quick-start', label: 'Bắt đầu nhanh' },
      { id: 'interface', label: 'Tổng quan giao diện' },
    ],
  },
  {
    id: 'unit-2',
    label: 'Khung nhìn và lựa chọn',
    chapters: [
      { id: 'view', label: 'Điều hướng khung nhìn' },
      { id: 'select', label: 'Lựa chọn đối tượng' },
    ],
  },
  {
    id: 'unit-3',
    label: 'Chỉnh sửa đối tượng',
    chapters: [
      { id: 'transform', label: 'Biến đổi đối tượng' },
      { id: 'align-group', label: 'Căn chỉnh, phân bố và nhóm' },
      { id: 'hierarchy', label: 'Bảng phân cấp' },
      { id: 'add-copy-delete', label: 'Thêm mới, sao chép, xóa và hoàn tác' },
      { id: 'geometry', label: 'Tham số hình khối' },
    ],
  },
  {
    id: 'unit-4',
    label: 'Ngoại hình',
    chapters: [
      { id: 'material', label: 'Vật liệu và họa tiết' },
      { id: 'light-camera', label: 'Đèn và camera' },
      { id: 'environment', label: 'Môi trường và nền' },
    ],
  },
  {
    id: 'unit-5',
    label: 'Dự án và bàn giao',
    chapters: [
      { id: 'file', label: 'Tệp và dự án' },
      { id: 'publish', label: 'Xuất bản và chia sẻ' },
      { id: 'versions', label: 'Lịch sử phiên bản' },
      { id: 'save-as-asset', label: 'Lưu thành tài nguyên' },
      { id: 'animation-delivery', label: 'Hoạt ảnh và xuất' },
    ],
  },
  {
    id: 'unit-6',
    label: 'Giao diện và tra cứu nhanh',
    chapters: [
      { id: 'layout-panels', label: 'Bảng và bố cục' },
      { id: 'shortcut-table', label: 'Bảng tổng hợp phím tắt bàn phím' },
      { id: 'mouse-table', label: 'Tra cứu nhanh thao tác chuột' },
      { id: 'no-shortcut', label: 'Thao tác không có phím tắt' },
    ],
  },
]

/** हिन्दी विषय-सूची ; अध्याय आईडी चीनी संस्करण से मेल खाते हैं। */
export const DOCS_OUTLINE_HI: DocsUnit[] = [
  {
    id: 'unit-1',
    label: 'शुरुआत',
    chapters: [
      { id: 'quick-start', label: 'त्वरित शुरुआत' },
      { id: 'interface', label: 'इंटरफ़ेस का अवलोकन' },
    ],
  },
  {
    id: 'unit-2',
    label: 'दृश्य और चयन',
    chapters: [
      { id: 'view', label: 'दृश्य नेविगेशन' },
      { id: 'select', label: 'ऑब्जेक्ट का चयन' },
    ],
  },
  {
    id: 'unit-3',
    label: 'ऑब्जेक्ट संपादन',
    chapters: [
      { id: 'transform', label: 'ऑब्जेक्ट का रूपांतरण' },
      { id: 'align-group', label: 'संरेखित करें, वितरित करें और समूहित करें' },
      { id: 'hierarchy', label: 'पदानुक्रम पैनल' },
      { id: 'add-copy-delete', label: 'जोड़ें, कॉपी करें, हटाएँ और पूर्ववत करें' },
      { id: 'geometry', label: 'ज्यामिति पैरामीटर' },
    ],
  },
  {
    id: 'unit-4',
    label: 'रूप-रंग',
    chapters: [
      { id: 'material', label: 'मटेरियल और टेक्सचर' },
      { id: 'light-camera', label: 'लाइट और कैमरा' },
      { id: 'environment', label: 'वातावरण और पृष्ठभूमि' },
    ],
  },
  {
    id: 'unit-5',
    label: 'प्रोजेक्ट और डिलीवरी',
    chapters: [
      { id: 'file', label: 'फ़ाइल और प्रोजेक्ट' },
      { id: 'publish', label: 'प्रकाशन और साझाकरण' },
      { id: 'versions', label: 'संस्करण इतिहास' },
      { id: 'save-as-asset', label: 'एसेट के रूप में सहेजें' },
      { id: 'animation-delivery', label: 'एनिमेशन और निर्यात' },
    ],
  },
  {
    id: 'unit-6',
    label: 'इंटरफ़ेस और त्वरित संदर्भ',
    chapters: [
      { id: 'layout-panels', label: 'पैनल और लेआउट' },
      { id: 'shortcut-table', label: 'कीबोर्ड शॉर्टकट की पूरी सूची' },
      { id: 'mouse-table', label: 'माउस संचालन त्वरित संदर्भ' },
      { id: 'no-shortcut', label: 'ऐसे संचालन जिनके लिए कोई शॉर्टकट नहीं है' },
    ],
  },
]

/** فهرس الدليل بالعربية ; معرّفات الفصول تطابق النسخة الصينية. */
export const DOCS_OUTLINE_AR: DocsUnit[] = [
  {
    id: 'unit-1',
    label: 'البدء',
    chapters: [
      { id: 'quick-start', label: 'البدء السريع' },
      { id: 'interface', label: 'نظرة عامة على الواجهة' },
    ],
  },
  {
    id: 'unit-2',
    label: 'العرض والتحديد',
    chapters: [
      { id: 'view', label: 'التنقل في العرض' },
      { id: 'select', label: 'تحديد الكائنات' },
    ],
  },
  {
    id: 'unit-3',
    label: 'تحرير الكائنات',
    chapters: [
      { id: 'transform', label: 'تحويل الكائنات' },
      { id: 'align-group', label: 'المحاذاة والتوزيع والتجميع' },
      { id: 'hierarchy', label: 'لوحة التسلسل الهرمي' },
      { id: 'add-copy-delete', label: 'الإضافة والنسخ والحذف والتراجع' },
      { id: 'geometry', label: 'معاملات الهندسة' },
    ],
  },
  {
    id: 'unit-4',
    label: 'المظهر',
    chapters: [
      { id: 'material', label: 'المواد والأنسجة' },
      { id: 'light-camera', label: 'الأضواء والكاميرات' },
      { id: 'environment', label: 'البيئة والخلفية' },
    ],
  },
  {
    id: 'unit-5',
    label: 'المشروع والتسليم',
    chapters: [
      { id: 'file', label: 'الملفات والمشاريع' },
      { id: 'publish', label: 'النشر والمشاركة' },
      { id: 'versions', label: 'سجل الإصدارات' },
      { id: 'save-as-asset', label: 'حفظ كأصل' },
      { id: 'animation-delivery', label: 'الرسوم المتحركة والتصدير' },
    ],
  },
  {
    id: 'unit-6',
    label: 'الواجهة والمرجع السريع',
    chapters: [
      { id: 'layout-panels', label: 'اللوحات والتخطيط' },
      { id: 'shortcut-table', label: 'جدول شامل لاختصارات لوحة المفاتيح' },
      { id: 'mouse-table', label: 'مرجع سريع لعمليات الفأرة' },
      { id: 'no-shortcut', label: 'العمليات التي لا تملك اختصارات' },
    ],
  },
]

/** 标题文字 → 锚点 id，供 Markdown 标题渲染时回填原 HTML 的锚点。 */
export const DOCS_UNIT_IDS: Record<string, string> = {
  入门: 'unit-1-title',
  'Getting started': 'unit-1-title',
  视图与选择: 'unit-2-title',
  'View and selection': 'unit-2-title',
  对象编辑: 'unit-3-title',
  'Object editing': 'unit-3-title',
  外观: 'unit-4-title',
  Appearance: 'unit-4-title',
  项目与交付: 'unit-5-title',
  'Project and delivery': 'unit-5-title',
  界面与速查: 'unit-6-title',
  'Interface and quick reference': 'unit-6-title',
  入門: 'unit-1-title',
  檢視與選取: 'unit-2-title',
  物件編輯: 'unit-3-title',
  外觀: 'unit-4-title',
  專案與交付: 'unit-5-title',
  介面與速查: 'unit-6-title',
  はじめに: 'unit-1-title',
  ビューと選択: 'unit-2-title',
  オブジェクト編集: 'unit-3-title',
  外観: 'unit-4-title',
  プロジェクトと納品: 'unit-5-title',
  インターフェースとクイックリファレンス: 'unit-6-title',
  시작하기: 'unit-1-title',
  '뷰 및 선택': 'unit-2-title',
  '객체 편집': 'unit-3-title',
  외관: 'unit-4-title',
  '프로젝트와 전달': 'unit-5-title',
  '인터페이스와 빠른 참조': 'unit-6-title',
  'Prise en main': 'unit-1-title',
  'Vue et sélection': 'unit-2-title',
  'Édition des objets': 'unit-3-title',
  Apparence: 'unit-4-title',
  'Projets et livraison': 'unit-5-title',
  'Interface et aide-mémoire': 'unit-6-title',
  'Erste Schritte': 'unit-1-title',
  'Ansicht und Auswahl': 'unit-2-title',
  'Objekte bearbeiten': 'unit-3-title',
  Erscheinungsbild: 'unit-4-title',
  'Projekte und Bereitstellung': 'unit-5-title',
  'Oberfläche und Schnellreferenz': 'unit-6-title',
  'Primeros pasos': 'unit-1-title',
  'Vista y selección': 'unit-2-title',
  'Edición de objetos': 'unit-3-title',
  Apariencia: 'unit-4-title',
  'Proyectos y entrega': 'unit-5-title',
  'Interfaz y referencia rápida': 'unit-6-title',
  Introdução: 'unit-1-title',
  'Vista e seleção': 'unit-2-title',
  'Edição de objetos': 'unit-3-title',
  Aparência: 'unit-4-title',
  'Projeto e entrega': 'unit-5-title',
  'Interface e referência rápida': 'unit-6-title',
  Memulai: 'unit-1-title',
  'Tampilan dan Pilihan': 'unit-2-title',
  'Pengeditan Objek': 'unit-3-title',
  Tampilan: 'unit-4-title',
  'Proyek dan Pengiriman': 'unit-5-title',
  'Antarmuka dan Referensi Cepat': 'unit-6-title',
  'Начало работы': 'unit-1-title',
  'Вид и выбор': 'unit-2-title',
  'Редактирование объектов': 'unit-3-title',
  'Внешний вид': 'unit-4-title',
  'Проект и публикация': 'unit-5-title',
  'Интерфейс и краткий справочник': 'unit-6-title',
  'Bắt đầu': 'unit-1-title',
  'Khung nhìn và lựa chọn': 'unit-2-title',
  'Chỉnh sửa đối tượng': 'unit-3-title',
  'Ngoại hình': 'unit-4-title',
  'Dự án và bàn giao': 'unit-5-title',
  'Giao diện và tra cứu nhanh': 'unit-6-title',
  शुरुआत: 'unit-1-title',
  'दृश्य और चयन': 'unit-2-title',
  'ऑब्जेक्ट संपादन': 'unit-3-title',
  'रूप-रंग': 'unit-4-title',
  'प्रोजेक्ट और डिलीवरी': 'unit-5-title',
  'इंटरफ़ेस और त्वरित संदर्भ': 'unit-6-title',
  البدء: 'unit-1-title',
  'العرض والتحديد': 'unit-2-title',
  'تحرير الكائنات': 'unit-3-title',
  المظهر: 'unit-4-title',
  'المشروع والتسليم': 'unit-5-title',
  'الواجهة والمرجع السريع': 'unit-6-title',
}

export const DOCS_CHAPTER_IDS: Record<string, string> = {
  快速上手: 'quick-start',
  'Quick start': 'quick-start',
  界面总览: 'interface',
  'Interface overview': 'interface',
  视图导航: 'view',
  'View navigation': 'view',
  选择对象: 'select',
  'Selecting objects': 'select',
  变换对象: 'transform',
  'Transforming objects': 'transform',
  '对齐、分布与成组': 'align-group',
  'Align, distribute, and group': 'align-group',
  层级面板: 'hierarchy',
  'Hierarchy panel': 'hierarchy',
  '新增、复制、删除与撤销': 'add-copy-delete',
  'Add, duplicate, delete, and undo': 'add-copy-delete',
  几何参数: 'geometry',
  'Geometry parameters': 'geometry',
  材质与贴图: 'material',
  'Materials and textures': 'material',
  灯光与相机: 'light-camera',
  'Lights and cameras': 'light-camera',
  环境与背景: 'environment',
  'Environment and background': 'environment',
  文件与项目: 'file',
  'Files and projects': 'file',
  发布与分享: 'publish',
  'Publish and share': 'publish',
  版本历史: 'versions',
  'Version history': 'versions',
  存为素材: 'save-as-asset',
  'Save as asset': 'save-as-asset',
  面板与布局: 'layout-panels',
  'Panels and layout': 'layout-panels',
  键盘快捷键总表: 'shortcut-table',
  'Keyboard shortcuts': 'shortcut-table',
  鼠标操作速查: 'mouse-table',
  'Mouse operations': 'mouse-table',
  没有快捷键的操作: 'no-shortcut',
  'Actions without shortcuts': 'no-shortcut',
  介面總覽: 'interface',
  檢視導航: 'view',
  選取物件: 'select',
  變換物件: 'transform',
  '對齊、分佈與群組': 'align-group',
  階層面板: 'hierarchy',
  '新增、複製、刪除與復原': 'add-copy-delete',
  幾何參數: 'geometry',
  材質與貼圖: 'material',
  燈光與相機: 'light-camera',
  環境與背景: 'environment',
  檔案與專案: 'file',
  發佈與分享: 'publish',
  版本歷史: 'versions',
  存為素材: 'save-as-asset',
  面板與版面配置: 'layout-panels',
  鍵盤快速鍵總表: 'shortcut-table',
  滑鼠操作速查: 'mouse-table',
  沒有快速鍵的操作: 'no-shortcut',
  クイックスタート: 'quick-start',
  画面の概要: 'interface',
  ビューナビゲーション: 'view',
  オブジェクトの選択: 'select',
  オブジェクトのトランスフォーム: 'transform',
  '整列、分布、グループ化': 'align-group',
  階層パネル: 'hierarchy',
  '追加、コピー、削除、元に戻す': 'add-copy-delete',
  ジオメトリパラメータ: 'geometry',
  マテリアルとテクスチャ: 'material',
  ライトとカメラ: 'light-camera',
  環境と背景: 'environment',
  ファイルとプロジェクト: 'file',
  公開と共有: 'publish',
  バージョン履歴: 'versions',
  アセットとして保存: 'save-as-asset',
  パネルとレイアウト: 'layout-panels',
  キーボードショートカット一覧: 'shortcut-table',
  マウス操作クイックリファレンス: 'mouse-table',
  ショートカットのない操作: 'no-shortcut',
  '빠른 시작': 'quick-start',
  '화면 개요': 'interface',
  '뷰 내비게이션': 'view',
  '객체 선택': 'select',
  '객체 변환': 'transform',
  '정렬, 배분 및 그룹화': 'align-group',
  '계층 패널': 'hierarchy',
  '추가, 복사, 삭제 및 실행 취소': 'add-copy-delete',
  '지오메트리 파라미터': 'geometry',
  '머티리얼과 텍스처': 'material',
  '조명과 카메라': 'light-camera',
  '환경과 배경': 'environment',
  '파일과 프로젝트': 'file',
  '게시와 공유': 'publish',
  '버전 기록': 'versions',
  '에셋으로 저장': 'save-as-asset',
  '패널과 레이아웃': 'layout-panels',
  '키보드 단축키 전체 표': 'shortcut-table',
  '마우스 조작 빠른 참조': 'mouse-table',
  '단축키가 없는 작업': 'no-shortcut',
  'Démarrage rapide': 'quick-start',
  "Vue d'ensemble de l'interface": 'interface',
  'Navigation dans la vue': 'view',
  'Sélectionner des objets': 'select',
  'Transformer les objets': 'transform',
  'Alignement, répartition et groupement': 'align-group',
  'Panneau Hiérarchie': 'hierarchy',
  'Ajout, copie, suppression et annulation': 'add-copy-delete',
  'Paramètres de géométrie': 'geometry',
  'Matériaux et textures': 'material',
  'Lumières et caméras': 'light-camera',
  'Environnement et arrière-plan': 'environment',
  'Fichiers et projets': 'file',
  'Publier et partager': 'publish',
  'Historique des versions': 'versions',
  'Enregistrer comme actif': 'save-as-asset',
  'Panneaux et disposition': 'layout-panels',
  'Tableau complet des raccourcis clavier': 'shortcut-table',
  'Aide-mémoire des opérations à la souris': 'mouse-table',
  'Opérations sans raccourci': 'no-shortcut',
  Schnellstart: 'quick-start',
  Oberflächenübersicht: 'interface',
  Ansichtsnavigation: 'view',
  'Objekte auswählen': 'select',
  'Objekte transformieren': 'transform',
  'Ausrichten, Verteilen und Gruppieren': 'align-group',
  'Hierarchie-Panel': 'hierarchy',
  'Hinzufügen, Kopieren, Löschen und Rückgängig': 'add-copy-delete',
  Geometrieparameter: 'geometry',
  'Materialien und Texturen': 'material',
  'Lichter und Kameras': 'light-camera',
  'Umgebung und Hintergrund': 'environment',
  'Dateien und Projekte': 'file',
  'Veröffentlichen und Teilen': 'publish',
  Versionsverlauf: 'versions',
  'Als Asset speichern': 'save-as-asset',
  'Panels und Layout': 'layout-panels',
  'Gesamtübersicht der Tastenkürzel': 'shortcut-table',
  'Schnellreferenz Mausoperationen': 'mouse-table',
  'Aktionen ohne Tastenkürzel': 'no-shortcut',
  'Inicio rápido': 'quick-start',
  'Descripción general de la interfaz': 'interface',
  'Navegación de vista': 'view',
  'Seleccionar objetos': 'select',
  'Transformar objetos': 'transform',
  'Alinear, distribuir y agrupar': 'align-group',
  'Panel de jerarquía': 'hierarchy',
  'Añadir, copiar, eliminar y deshacer': 'add-copy-delete',
  'Parámetros de geometría': 'geometry',
  'Materiales y texturas': 'material',
  'Luces y cámaras': 'light-camera',
  'Entorno y fondo': 'environment',
  'Archivos y proyectos': 'file',
  'Publicación y uso compartido': 'publish',
  'Historial de versiones': 'versions',
  'Guardar como recurso': 'save-as-asset',
  'Paneles y disposición': 'layout-panels',
  'Tabla general de atajos de teclado': 'shortcut-table',
  'Referencia rápida de operaciones con el ratón': 'mouse-table',
  'Operaciones sin atajos de teclado': 'no-shortcut',
  'Início rápido': 'quick-start',
  'Visão geral da interface': 'interface',
  'Navegação da vista': 'view',
  'Selecionar objetos': 'select',
  'Alinhar, distribuir e agrupar': 'align-group',
  'Painel de hierarquia': 'hierarchy',
  'Adicionar, copiar, excluir e desfazer': 'add-copy-delete',
  'Parâmetros de geometria': 'geometry',
  'Materiais e texturas': 'material',
  'Luzes e câmeras': 'light-camera',
  'Ambiente e fundo': 'environment',
  'Arquivos e projetos': 'file',
  'Publicação e compartilhamento': 'publish',
  'Histórico de versões': 'versions',
  'Salvar como recurso': 'save-as-asset',
  'Painéis e layout': 'layout-panels',
  'Tabela geral de atalhos de teclado': 'shortcut-table',
  'Referência rápida de operações com o mouse': 'mouse-table',
  'Operações sem atalhos': 'no-shortcut',
  'Mulai cepat': 'quick-start',
  'Ikhtisar antarmuka': 'interface',
  'Navigasi Tampilan': 'view',
  'Memilih Objek': 'select',
  'Transformasi Objek': 'transform',
  'Ratakan, Distribusikan, dan Grup': 'align-group',
  'Panel Hierarki': 'hierarchy',
  'Tambah, Salin, Hapus, dan Urungkan': 'add-copy-delete',
  'Parameter Geometri': 'geometry',
  'Material dan Tekstur': 'material',
  'Cahaya dan Kamera': 'light-camera',
  'Lingkungan dan Latar Belakang': 'environment',
  'File dan Proyek': 'file',
  'Publikasi dan berbagi': 'publish',
  'Riwayat versi': 'versions',
  'Simpan sebagai aset': 'save-as-asset',
  'Panel dan Tata Letak': 'layout-panels',
  'Tabel Lengkap Pintasan Keyboard': 'shortcut-table',
  'Referensi Cepat Operasi Mouse': 'mouse-table',
  'Operasi Tanpa Pintasan': 'no-shortcut',
  'Быстрый старт': 'quick-start',
  'Обзор интерфейса': 'interface',
  'Навигация по виду': 'view',
  'Выбор объектов': 'select',
  'Трансформация объектов': 'transform',
  'Выравнивание, распределение и группировка': 'align-group',
  'Панель иерархии': 'hierarchy',
  'Добавление, копирование, удаление и отмена': 'add-copy-delete',
  'Параметры геометрии': 'geometry',
  'Материалы и текстуры': 'material',
  'Источники света и камеры': 'light-camera',
  'Окружение и фон': 'environment',
  'Файлы и проекты': 'file',
  'Публикация и общий доступ': 'publish',
  'История версий': 'versions',
  'Сохранить как ресурс': 'save-as-asset',
  'Панели и раскладка': 'layout-panels',
  'Сводная таблица горячих клавиш': 'shortcut-table',
  'Краткий справочник по работе с мышью': 'mouse-table',
  'Операции без горячих клавиш': 'no-shortcut',
  'Bắt đầu nhanh': 'quick-start',
  'Tổng quan giao diện': 'interface',
  'Điều hướng khung nhìn': 'view',
  'Lựa chọn đối tượng': 'select',
  'Biến đổi đối tượng': 'transform',
  'Căn chỉnh, phân bố và nhóm': 'align-group',
  'Bảng phân cấp': 'hierarchy',
  'Thêm mới, sao chép, xóa và hoàn tác': 'add-copy-delete',
  'Tham số hình khối': 'geometry',
  'Vật liệu và họa tiết': 'material',
  'Đèn và camera': 'light-camera',
  'Môi trường và nền': 'environment',
  'Tệp và dự án': 'file',
  'Xuất bản và chia sẻ': 'publish',
  'Lịch sử phiên bản': 'versions',
  'Lưu thành tài nguyên': 'save-as-asset',
  'Bảng và bố cục': 'layout-panels',
  'Bảng tổng hợp phím tắt bàn phím': 'shortcut-table',
  'Tra cứu nhanh thao tác chuột': 'mouse-table',
  'Thao tác không có phím tắt': 'no-shortcut',
  'त्वरित शुरुआत': 'quick-start',
  'इंटरफ़ेस का अवलोकन': 'interface',
  'दृश्य नेविगेशन': 'view',
  'ऑब्जेक्ट का चयन': 'select',
  'ऑब्जेक्ट का रूपांतरण': 'transform',
  'संरेखित करें, वितरित करें और समूहित करें': 'align-group',
  'पदानुक्रम पैनल': 'hierarchy',
  'जोड़ें, कॉपी करें, हटाएँ और पूर्ववत करें': 'add-copy-delete',
  'ज्यामिति पैरामीटर': 'geometry',
  'मटेरियल और टेक्सचर': 'material',
  'लाइट और कैमरा': 'light-camera',
  'वातावरण और पृष्ठभूमि': 'environment',
  'फ़ाइल और प्रोजेक्ट': 'file',
  'प्रकाशन और साझाकरण': 'publish',
  'संस्करण इतिहास': 'versions',
  'एसेट के रूप में सहेजें': 'save-as-asset',
  'पैनल और लेआउट': 'layout-panels',
  'कीबोर्ड शॉर्टकट की पूरी सूची': 'shortcut-table',
  'माउस संचालन त्वरित संदर्भ': 'mouse-table',
  'ऐसे संचालन जिनके लिए कोई शॉर्टकट नहीं है': 'no-shortcut',
  'البدء السريع': 'quick-start',
  'نظرة عامة على الواجهة': 'interface',
  'التنقل في العرض': 'view',
  'تحديد الكائنات': 'select',
  'تحويل الكائنات': 'transform',
  'المحاذاة والتوزيع والتجميع': 'align-group',
  'لوحة التسلسل الهرمي': 'hierarchy',
  'الإضافة والنسخ والحذف والتراجع': 'add-copy-delete',
  'معاملات الهندسة': 'geometry',
  'المواد والأنسجة': 'material',
  'الأضواء والكاميرات': 'light-camera',
  'البيئة والخلفية': 'environment',
  'الملفات والمشاريع': 'file',
  'النشر والمشاركة': 'publish',
  'سجل الإصدارات': 'versions',
  'حفظ كأصل': 'save-as-asset',
  'اللوحات والتخطيط': 'layout-panels',
  'جدول شامل لاختصارات لوحة المفاتيح': 'shortcut-table',
  'مرجع سريع لعمليات الفأرة': 'mouse-table',
  'العمليات التي لا تملك اختصارات': 'no-shortcut',
  动画与交付: 'animation-delivery',
  'Animation and delivery': 'animation-delivery',
  動畫與交付: 'animation-delivery',
  アニメーションと書き出し: 'animation-delivery',
  '애니메이션과 내보내기': 'animation-delivery',
  'Animation et export': 'animation-delivery',
  'Animation und Export': 'animation-delivery',
  'Animación y exportación': 'animation-delivery',
  'Animação e exportação': 'animation-delivery',
  'Animasi dan ekspor': 'animation-delivery',
  'Анимация и экспорт': 'animation-delivery',
  'Hoạt ảnh và xuất': 'animation-delivery',
  'एनिमेशन और निर्यात': 'animation-delivery',
  'الرسوم المتحركة والتصدير': 'animation-delivery',
}

export const DOCS_SUB_IDS: Record<string, string> = {
  对齐: 'align',
  Align: 'align',
  分布: 'distribute',
  Distribute: 'distribute',
  '成组 / 解组': 'group',
  'Group / Ungroup': 'group',
  从素材库应用材质: 'material-library',
  'Apply a material from the library': 'material-library',
  属性面板中的材质操作: 'material-inspector',
  'Material actions in the Inspector': 'material-inspector',
  材质参数: 'material-params',
  'Material parameters': 'material-params',
  '贴图通道与 UV 变换': 'material-uv',
  'Texture channels and UV transform': 'material-uv',
  灯光: 'light',
  Lights: 'light',
  相机: 'camera',
  Cameras: 'camera',
  项目名与返回: 'file-name',
  'Project name and back': 'file-name',
  保存与自动保存: 'file-save',
  'Save and autosave': 'file-save',
  版本冲突: 'file-conflict',
  'Version conflicts': 'file-conflict',
  导出: 'file-export',
  Export: 'file-export',
  访客保存: 'file-guest',
  'Guest saving': 'file-guest',
  對齊: 'align',
  分佈: 'distribute',
  '群組 / 解散群組': 'group',
  從素材庫套用材質: 'material-library',
  屬性面板中的材質操作: 'material-inspector',
  材質參數: 'material-params',
  '貼圖通道與 UV 變換': 'material-uv',
  燈光: 'light',
  相機: 'camera',
  專案名稱與返回: 'file-name',
  儲存與自動儲存: 'file-save',
  版本衝突: 'file-conflict',
  匯出: 'file-export',
  訪客儲存: 'file-guest',
  整列: 'align',
  'グループ化 / グループ解除': 'group',
  ライブラリからマテリアルを適用: 'material-library',
  インスペクターでのマテリアル操作: 'material-inspector',
  マテリアルパラメータ: 'material-params',
  'テクスチャチャンネルと UV トランスフォーム': 'material-uv',
  ライト: 'light',
  カメラ: 'camera',
  プロジェクト名と戻る: 'file-name',
  保存と自動保存: 'file-save',
  バージョン競合: 'file-conflict',
  書き出し: 'file-export',
  ゲストの保存: 'file-guest',
  정렬: 'align',
  배분: 'distribute',
  '그룹화 / 그룹 해제': 'group',
  '라이브러리에서 머티리얼 적용': 'material-library',
  '속성 패널에서의 머티리얼 작업': 'material-inspector',
  '머티리얼 파라미터': 'material-params',
  '텍스처 채널과 UV 변환': 'material-uv',
  조명: 'light',
  카메라: 'camera',
  '프로젝트 이름과 돌아가기': 'file-name',
  '저장과 자동 저장': 'file-save',
  '버전 충돌': 'file-conflict',
  내보내기: 'file-export',
  '게스트 저장': 'file-guest',
  Alignement: 'align',
  Répartition: 'distribute',
  'Grouper / Dégrouper': 'group',
  'Appliquer un matériau depuis la bibliothèque': 'material-library',
  "Opérations sur les matériaux dans l'inspecteur": 'material-inspector',
  'Paramètres du matériau': 'material-params',
  'Canaux de texture et transformation UV': 'material-uv',
  Lumières: 'light',
  Caméras: 'camera',
  'Nom du projet et retour': 'file-name',
  'Enregistrement et enregistrement automatique': 'file-save',
  'Conflit de versions': 'file-conflict',
  Exporter: 'file-export',
  'Enregistrement en mode invité': 'file-guest',
  Ausrichten: 'align',
  Verteilen: 'distribute',
  'Gruppieren / Gruppierung aufheben': 'group',
  'Materialien aus der Bibliothek anwenden': 'material-library',
  'Materialaktionen im Inspektor': 'material-inspector',
  Materialparameter: 'material-params',
  'Texturkanäle und UV-Transformation': 'material-uv',
  Lichter: 'light',
  Kameras: 'camera',
  'Projektname und Zurück': 'file-name',
  'Speichern und automatisches Speichern': 'file-save',
  Versionskonflikt: 'file-conflict',
  Exportieren: 'file-export',
  'Speichern als Gast': 'file-guest',
  Alinear: 'align',
  Distribuir: 'distribute',
  'Agrupar / desagrupar': 'group',
  'Aplicar materiales desde la biblioteca': 'material-library',
  'Operaciones de material en el inspector': 'material-inspector',
  'Parámetros de material': 'material-params',
  'Canales de textura y transformación UV': 'material-uv',
  Luces: 'light',
  Cámaras: 'camera',
  'Nombre del proyecto y volver': 'file-name',
  'Guardado y guardado automático': 'file-save',
  'Conflicto de versiones': 'file-conflict',
  Exportar: 'file-export',
  'Guardado de invitados': 'file-guest',
  Alinhar: 'align',
  'Agrupar / Desagrupar': 'group',
  'Aplicar material a partir da biblioteca': 'material-library',
  'Operações de material no inspetor': 'material-inspector',
  'Parâmetros de material': 'material-params',
  'Canais de textura e transformação UV': 'material-uv',
  Luzes: 'light',
  Câmeras: 'camera',
  'Nome do projeto e retorno': 'file-name',
  'Salvamento e salvamento automático': 'file-save',
  'Conflito de versões': 'file-conflict',
  Exportação: 'file-export',
  'Salvamento de convidados': 'file-guest',
  Ratakan: 'align',
  Distribusikan: 'distribute',
  'Grup / Lepas Grup': 'group',
  'Menerapkan Material dari Pustaka': 'material-library',
  'Operasi Material di Inspektur': 'material-inspector',
  'Parameter Material': 'material-params',
  'Kanal Tekstur dan Transformasi UV': 'material-uv',
  Cahaya: 'light',
  Kamera: 'camera',
  'Nama proyek dan kembali': 'file-name',
  'Simpan dan simpan otomatis': 'file-save',
  'Konflik versi': 'file-conflict',
  Ekspor: 'file-export',
  'Penyimpanan tamu': 'file-guest',
  Выравнивание: 'align',
  Распределение: 'distribute',
  'Группировка / разгруппировка': 'group',
  'Применение материала из библиотеки': 'material-library',
  'Операции с материалом в инспекторе': 'material-inspector',
  'Параметры материала': 'material-params',
  'Каналы текстур и UV-трансформация': 'material-uv',
  'Источники света': 'light',
  Камера: 'camera',
  'Название проекта и возврат': 'file-name',
  'Сохранение и автосохранение': 'file-save',
  'Конфликт версий': 'file-conflict',
  Экспорт: 'file-export',
  'Сохранение для гостя': 'file-guest',
  'Căn chỉnh': 'align',
  'Phân bố': 'distribute',
  'Nhóm / Bỏ nhóm': 'group',
  'Áp dụng vật liệu từ thư viện': 'material-library',
  'Thao tác vật liệu trong bảng thuộc tính': 'material-inspector',
  'Tham số vật liệu': 'material-params',
  'Kênh họa tiết và biến đổi UV': 'material-uv',
  Đèn: 'light',
  Camera: 'camera',
  'Tên dự án và quay lại': 'file-name',
  'Lưu và tự động lưu': 'file-save',
  'Xung đột phiên bản': 'file-conflict',
  Xuất: 'file-export',
  'Lưu cho khách': 'file-guest',
  'संरेखित करें': 'align',
  'वितरित करें': 'distribute',
  'समूहित करें / समूह हटाएँ': 'group',
  'लाइब्रेरी से मटेरियल लागू करना': 'material-library',
  'इंस्पेक्टर में मटेरियल संचालन': 'material-inspector',
  'मटेरियल पैरामीटर': 'material-params',
  'टेक्सचर चैनल और UV रूपांतरण': 'material-uv',
  लाइट: 'light',
  कैमरा: 'camera',
  'प्रोजेक्ट नाम और वापसी': 'file-name',
  'सहेजना और स्वतः सहेजना': 'file-save',
  'संस्करण टकराव': 'file-conflict',
  एक्सपोर्ट: 'file-export',
  'अतिथि सहेजना': 'file-guest',
  المحاذاة: 'align',
  التوزيع: 'distribute',
  'التجميع / فك التجميع': 'group',
  'تطبيق مادة من المكتبة': 'material-library',
  'عمليات المواد في المفتش': 'material-inspector',
  'معاملات المادة': 'material-params',
  'قنوات النسيج وتحويل UV': 'material-uv',
  الأضواء: 'light',
  الكاميرا: 'camera',
  'اسم المشروع والعودة': 'file-name',
  'الحفظ والحفظ التلقائي': 'file-save',
  'تعارض الإصدارات': 'file-conflict',
  التصدير: 'file-export',
  'حفظ الزائر': 'file-guest',
}

export interface DocsMessages {
  navDocs: string
  tocTitle: string
  tocAriaLabel: string
  heroEyebrow: string
  heroTitle: string
  heroMeta: Array<{ label: string; value: string }>
  metaTitle: string
  metaDescription: string
}

const ZH_CN_DOCS_MESSAGES: DocsMessages = {
  navDocs: '文档',
  tocTitle: '目录',
  tocAriaLabel: '文档目录',
  heroEyebrow: 'Snap3D',
  heroTitle: '模型编辑器 · 操作与快捷键手册',
  heroMeta: [
    { label: '适用', value: '云端项目编辑器 / 访客模式' },
    { label: '平台', value: 'Windows · Linux · macOS' },
  ],
  metaTitle: 'Snap3D 文档 · 模型编辑器操作与快捷键',
  metaDescription: 'Snap3D 模型编辑器的操作说明、按钮位置与键盘/鼠标快捷键手册。',
}

const EN_US_DOCS_MESSAGES: DocsMessages = {
  navDocs: 'Docs',
  tocTitle: 'Contents',
  tocAriaLabel: 'Document contents',
  heroEyebrow: 'Snap3D',
  heroTitle: 'Model editor · operations and shortcuts manual',
  heroMeta: [
    { label: 'Applies to', value: 'Cloud project editor / Guest mode' },
    { label: 'Platforms', value: 'Windows · Linux · macOS' },
  ],
  metaTitle: 'Snap3D Docs · Model editor operations and shortcuts',
  metaDescription:
    'Operating guide for the Snap3D model editor: button locations, keyboard shortcuts, and mouse controls.',
}

const ZH_TW_DOCS_MESSAGES: DocsMessages = {
  navDocs: '文件',
  tocTitle: '目錄',
  tocAriaLabel: '文件目錄',
  heroEyebrow: 'Snap3D',
  heroTitle: '模型編輯器 · 操作與快速鍵手冊',
  heroMeta: [
    { label: '適用', value: '雲端專案編輯器 / 訪客模式' },
    { label: '平台', value: 'Windows · Linux · macOS' },
  ],
  metaTitle: 'Snap3D 文件 · 模型編輯器操作與快速鍵',
  metaDescription: 'Snap3D 模型編輯器的操作說明、按鈕位置與鍵盤/滑鼠快速鍵手冊。',
}

const JA_DOCS_MESSAGES: DocsMessages = {
  navDocs: 'ドキュメント',
  tocTitle: '目次',
  tocAriaLabel: 'ドキュメント目次',
  heroEyebrow: 'Snap3D',
  heroTitle: 'モデルエディター · 操作とショートカットマニュアル',
  heroMeta: [
    { label: '対象', value: 'クラウドプロジェクトエディター / ゲストモード' },
    { label: 'プラットフォーム', value: 'Windows · Linux · macOS' },
  ],
  metaTitle: 'Snap3D ドキュメント · モデルエディターの操作とショートカット',
  metaDescription:
    'Snap3D モデルエディターの操作方法、ボタンの位置、キーボードとマウスのショートカットをまとめたマニュアル。',
}

const KO_DOCS_MESSAGES: DocsMessages = {
  navDocs: '문서',
  tocTitle: '목차',
  tocAriaLabel: '문서 목차',
  heroEyebrow: 'Snap3D',
  heroTitle: '모델 에디터 · 조작 및 단축키 매뉴얼',
  heroMeta: [
    { label: '대상', value: '클라우드 프로젝트 에디터 / 게스트 모드' },
    { label: '플랫폼', value: 'Windows · Linux · macOS' },
  ],
  metaTitle: 'Snap3D 문서 · 모델 에디터 조작 및 단축키',
  metaDescription:
    'Snap3D 모델 에디터의 조작 방법, 버튼 위치, 키보드와 마우스 단축키를 정리한 매뉴얼입니다.',
}

const FR_DOCS_MESSAGES: DocsMessages = {
  navDocs: 'Documentation',
  tocTitle: 'Sommaire',
  tocAriaLabel: 'Sommaire de la documentation',
  heroEyebrow: 'Snap3D',
  heroTitle: 'Éditeur de modèles · Manuel d’utilisation et de raccourcis',
  heroMeta: [
    { label: 'Cible', value: 'Éditeur de projet cloud / mode invité' },
    { label: 'Plateformes', value: 'Windows · Linux · macOS' },
  ],
  metaTitle: 'Documentation Snap3D · Utilisation de l’éditeur de modèles et raccourcis',
  metaDescription:
    'Manuel de l’éditeur de modèles Snap3D : opérations, emplacement des boutons et raccourcis clavier et souris.',
}

const DE_DOCS_MESSAGES: DocsMessages = {
  navDocs: 'Dokumentation',
  tocTitle: 'Inhalt',
  tocAriaLabel: 'Inhaltsverzeichnis der Dokumentation',
  heroEyebrow: 'Snap3D',
  heroTitle: 'Modell-Editor · Handbuch für Bedienung und Tastenkürzel',
  heroMeta: [
    { label: 'Zielgruppe', value: 'Cloud-Projekt-Editor / Gastmodus' },
    { label: 'Plattformen', value: 'Windows · Linux · macOS' },
  ],
  metaTitle: 'Snap3D Dokumentation · Bedienung des Modell-Editors und Tastenkürzel',
  metaDescription:
    'Handbuch für den Snap3D Modell-Editor: Bedienung, Position der Schaltflächen sowie Tastatur- und Mauskürzel.',
}

const ES_DOCS_MESSAGES: DocsMessages = {
  navDocs: 'Documentación',
  tocTitle: 'Índice',
  tocAriaLabel: 'Índice de la documentación',
  heroEyebrow: 'Snap3D',
  heroTitle: 'Editor de modelos · Manual de uso y atajos',
  heroMeta: [
    { label: 'Dirigido a', value: 'Editor de proyectos en la nube / modo invitado' },
    { label: 'Plataformas', value: 'Windows · Linux · macOS' },
  ],
  metaTitle: 'Documentación de Snap3D · Uso del editor de modelos y atajos',
  metaDescription:
    'Manual del editor de modelos Snap3D: operaciones, ubicación de los botones y atajos de teclado y ratón.',
}

const PT_DOCS_MESSAGES: DocsMessages = {
  navDocs: 'Documentação',
  tocTitle: 'Índice',
  tocAriaLabel: 'Índice da documentação',
  heroEyebrow: 'Snap3D',
  heroTitle: 'Editor de modelos · Manual de uso e atalhos',
  heroMeta: [
    { label: 'Público-alvo', value: 'Editor de projetos na nuvem / modo convidado' },
    { label: 'Plataformas', value: 'Windows · Linux · macOS' },
  ],
  metaTitle: 'Documentação do Snap3D · Uso do editor de modelos e atalhos',
  metaDescription:
    'Manual do editor de modelos Snap3D: operações, localização dos botões e atalhos de teclado e mouse.',
}

const ID_DOCS_MESSAGES: DocsMessages = {
  navDocs: 'Dokumentasi',
  tocTitle: 'Daftar isi',
  tocAriaLabel: 'Daftar isi dokumentasi',
  heroEyebrow: 'Snap3D',
  heroTitle: 'Editor Model · Panduan Penggunaan dan Pintasan',
  heroMeta: [
    { label: 'Sasaran', value: 'Editor proyek cloud / mode tamu' },
    { label: 'Platform', value: 'Windows · Linux · macOS' },
  ],
  metaTitle: 'Dokumentasi Snap3D · Penggunaan Editor Model dan Pintasan',
  metaDescription:
    'Panduan editor model Snap3D: cara penggunaan, posisi tombol, serta pintasan keyboard dan mouse.',
}

const RU_DOCS_MESSAGES: DocsMessages = {
  navDocs: 'Документация',
  tocTitle: 'Содержание',
  tocAriaLabel: 'Содержание документации',
  heroEyebrow: 'Snap3D',
  heroTitle: 'Редактор моделей · Руководство по работе и горячим клавишам',
  heroMeta: [
    { label: 'Для кого', value: 'Редактор облачных проектов / гостевой режим' },
    { label: 'Платформы', value: 'Windows · Linux · macOS' },
  ],
  metaTitle: 'Документация Snap3D · Работа с редактором моделей и горячие клавиши',
  metaDescription:
    'Руководство по редактору моделей Snap3D: приёмы работы, расположение кнопок, горячие клавиши и управление мышью.',
}

const VI_DOCS_MESSAGES: DocsMessages = {
  navDocs: 'Tài liệu',
  tocTitle: 'Mục lục',
  tocAriaLabel: 'Mục lục tài liệu',
  heroEyebrow: 'Snap3D',
  heroTitle: 'Trình chỉnh sửa mô hình · Hướng dẫn sử dụng và phím tắt',
  heroMeta: [
    { label: 'Đối tượng', value: 'Trình chỉnh sửa dự án đám mây / chế độ khách' },
    { label: 'Nền tảng', value: 'Windows · Linux · macOS' },
  ],
  metaTitle: 'Tài liệu Snap3D · Sử dụng trình chỉnh sửa mô hình và phím tắt',
  metaDescription:
    'Hướng dẫn trình chỉnh sửa mô hình Snap3D: thao tác, vị trí nút và phím tắt bàn phím, chuột.',
}

const HI_DOCS_MESSAGES: DocsMessages = {
  navDocs: 'दस्तावेज़',
  tocTitle: 'विषय-सूची',
  tocAriaLabel: 'दस्तावेज़ की विषय-सूची',
  heroEyebrow: 'Snap3D',
  heroTitle: 'मॉडल एडिटर · उपयोग और शॉर्टकट मार्गदर्शिका',
  heroMeta: [
    { label: 'लक्षित', value: 'क्लाउड प्रोजेक्ट एडिटर / अतिथि मोड' },
    { label: 'प्लेटफ़ॉर्म', value: 'Windows · Linux · macOS' },
  ],
  metaTitle: 'Snap3D दस्तावेज़ · मॉडल एडिटर का उपयोग और शॉर्टकट',
  metaDescription: 'Snap3D मॉडल एडिटर की मार्गदर्शिका: संचालन, बटनों की स्थिति और कीबोर्ड व माउस शॉर्टकट।',
}

const AR_DOCS_MESSAGES: DocsMessages = {
  navDocs: 'الدليل',
  tocTitle: 'المحتويات',
  tocAriaLabel: 'محتويات الدليل',
  heroEyebrow: 'Snap3D',
  heroTitle: 'محرر النماذج · دليل الاستخدام والاختصارات',
  heroMeta: [
    { label: 'الجمهور', value: 'محرر المشاريع السحابية / وضع الزائر' },
    { label: 'المنصات', value: 'Windows · Linux · macOS' },
  ],
  metaTitle: 'دليل Snap3D · استخدام محرر النماذج والاختصارات',
  metaDescription:
    'دليل محرر النماذج Snap3D: طرق الاستخدام، ومواضع الأزرار، واختصارات لوحة المفاتيح والفأرة.',
}

const DOCS_MESSAGES: Record<string, DocsMessages> = {
  'zh-CN': ZH_CN_DOCS_MESSAGES,
  'zh-TW': ZH_TW_DOCS_MESSAGES,
  'ja-JP': JA_DOCS_MESSAGES,
  'ko-KR': KO_DOCS_MESSAGES,
  'fr-FR': FR_DOCS_MESSAGES,
  'de-DE': DE_DOCS_MESSAGES,
  'es-ES': ES_DOCS_MESSAGES,
  'pt-BR': PT_DOCS_MESSAGES,
  'id-ID': ID_DOCS_MESSAGES,
  'ru-RU': RU_DOCS_MESSAGES,
  'vi-VN': VI_DOCS_MESSAGES,
  'hi-IN': HI_DOCS_MESSAGES,
  'ar-SA': AR_DOCS_MESSAGES,
  'en-US': EN_US_DOCS_MESSAGES,
}

/** 手册分简中、繁中、日文、韩文、法文、德文、西文、葡文、印尼文、俄文、越文、印地文、阿拉伯文、英文十四版；按语言标签选择对应版本，其余非中文读英文版。 */
export function getDocsLocale(
  locale: string,
):
  | 'zh-CN'
  | 'zh-TW'
  | 'ja-JP'
  | 'ko-KR'
  | 'fr-FR'
  | 'de-DE'
  | 'es-ES'
  | 'pt-BR'
  | 'id-ID'
  | 'ru-RU'
  | 'vi-VN'
  | 'hi-IN'
  | 'ar-SA'
  | 'en-US' {
  const tag = locale.trim().toLowerCase()
  if (tag.startsWith('zh-tw') || tag.startsWith('zh-hk') || tag.includes('zh-hant')) {
    return 'zh-TW'
  }
  if (tag.startsWith('zh')) return 'zh-CN'
  if (tag.startsWith('ja')) return 'ja-JP'
  if (tag.startsWith('ko')) return 'ko-KR'
  if (tag.startsWith('fr')) return 'fr-FR'
  if (tag.startsWith('de')) return 'de-DE'
  if (tag.startsWith('es')) return 'es-ES'
  if (tag.startsWith('pt')) return 'pt-BR'
  if (tag.startsWith('id')) return 'id-ID'
  if (tag.startsWith('ru')) return 'ru-RU'
  if (tag.startsWith('vi')) return 'vi-VN'
  if (tag.startsWith('hi')) return 'hi-IN'
  if (tag.startsWith('ar')) return 'ar-SA'
  return 'en-US'
}

export function getDocsMessages(locale: string): DocsMessages {
  return DOCS_MESSAGES[getDocsLocale(locale)]
}

export function getDocsOutline(locale: string): DocsUnit[] {
  const docsLocale = getDocsLocale(locale)
  if (docsLocale === 'zh-CN') return DOCS_OUTLINE
  if (docsLocale === 'zh-TW') return DOCS_OUTLINE_ZH_TW
  if (docsLocale === 'ja-JP') return DOCS_OUTLINE_JA
  if (docsLocale === 'ko-KR') return DOCS_OUTLINE_KO
  if (docsLocale === 'fr-FR') return DOCS_OUTLINE_FR
  if (docsLocale === 'de-DE') return DOCS_OUTLINE_DE
  if (docsLocale === 'es-ES') return DOCS_OUTLINE_ES
  if (docsLocale === 'pt-BR') return DOCS_OUTLINE_PT
  if (docsLocale === 'id-ID') return DOCS_OUTLINE_ID
  if (docsLocale === 'ru-RU') return DOCS_OUTLINE_RU
  if (docsLocale === 'vi-VN') return DOCS_OUTLINE_VI
  if (docsLocale === 'hi-IN') return DOCS_OUTLINE_HI
  if (docsLocale === 'ar-SA') return DOCS_OUTLINE_AR
  return DOCS_OUTLINE_EN
}
