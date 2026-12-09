[English](../../README.md) | [简体中文](./README.zh-CN.md) | **繁體中文** | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Français](./README.fr-FR.md) | [Deutsch](./README.de-DE.md) | [Español](./README.es-ES.md) | [Português](./README.pt-BR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar-SA.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md) | [Tiếng Việt](./README.vi-VN.md)

# Snap3D

開箱即用的輕量級 3D 建模與場景佈置工具。透過拖曳基礎素材、調整參數，在分鐘級時間內完成 3D 模型組合與場景佈置，並匯出為標準格式。

## 線上示範

[https://www.snap3d.top](https://www.snap3d.top)

## 介面總覽

### 專案類型

- **通用場景**（m）：商品、裝置、概念表達
- **家電展示**（cm）：產品詳情、電商主圖
- **空間佈置**（m）：住宅、商業空間
- **工業零件**（mm）：緊固件、齒輪、軸承

新建專案時選擇類型，編輯器會依該類型初始化單位、預設相機、可用材質與環境、素材分類和場景上限（節點數、三角面數、陰影燈數量）。

### 編輯器佈局

![Snap3D 編輯器介面佈局](../images/zh-TW/editor-layout.png)

編輯器為單頁工作區：頂部為專案與操作列，左側為素材庫，中間為 3D 畫布與視圖工具列，右側為階層與屬性停靠區，底部為狀態列。右側「階層 + 屬性」之間、畫布與停靠區之間皆有可拖曳分隔線。

### 區域說明

- **頂欄**（頁面頂部）：專案名稱與返回在左；儲存狀態置中；右側依序為復原 / 重做、版本歷史、儲存、發佈 / 分享、匯出選單和帳戶頭像。
- **素材庫**（左側）：單欄面板，包含幾何、素材、材質、場景四個頁籤和統一搜尋框；點擊或拖曳即可新增物件，預設停在材質頁籤。
- **3D 畫布**（中央）：視圖導覽、點選、拖放落點和單選 / 多選變換手柄；右上角可收合右側停靠區。
- **視圖工具列**（畫布頂部）：移動 / 旋轉 / 縮放、世界 / 局部座標、吸附、網格、聚焦選取，以及對齊、分佈、成組 / 解組按鈕。
- **右側停靠區**（右側）：左欄階層、右欄屬性，兩欄可分別收合；階層管理父子關係、顯示與鎖定，屬性面板編輯變換、幾何參數、材質、燈光、相機與環境。
- **狀態列**（頁面底部）：左側目前使用者，中間版權資訊，右側物件數 / 三角面數、專案 rev 和快速鍵說明。

## 物件編輯

### 對齊

![對齊操作示意](../images/zh-TW/align.png)

選取 2 個以上未鎖定的最上層節點後，用視圖工具列的對齊按鈕把各項的一條邊排到選取範圍的同側：左 / 右沿 X 軸，底 / 頂沿 Y 軸，後 / 前沿 Z 軸。

### 分佈

![分佈操作示意](../images/zh-TW/distribute.png)

選取 3 項以上後使用「水平等距」（X 軸）或「垂直等距」（Y 軸）：先依目前中心座標排序，固定首尾項中心，再把中間各項的中心均勻插入，使間距相等。

## 專案預覽

發佈 / 分享會產生不可變快照，透過連結即可在瀏覽器中檢視，無需登入。

- **腳踏車**：[開啟預覽](https://www.snap3d.top/share/p1bYsYWyphMz-w0iSIBebLmBUfDC_PBk)
- **電風扇**：[開啟預覽](https://www.snap3d.top/share/_l_-S3sWHc9zn4wkLQwqH-OlNpngK4Ru)

## 本地啟動

要求 Node.js ≥ 22.23.4、pnpm 12。

```bash
pnpm install
cp .env.example .env
pnpm db:bootstrap
pnpm dev
```

## 常用腳本

```bash
pnpm dev           # 並行啟動三個應用
pnpm build         # 全倉建置
pnpm lint          # ESLint
pnpm typecheck     # TypeScript
pnpm test          # 單元測試
pnpm format        # Prettier
pnpm check         # format:check + lint + typecheck
```

資料庫與 Storage：

```bash
pnpm db:bootstrap  # 遷移 + 種子 + Storage（可重複執行）
pnpm db:generate   # 依 Schema 產生遷移
pnpm db:migrate    # 執行遷移 + RLS / 守衛
pnpm db:seed       # 角色（含一般使用者）、超級管理員與業務設定（3 類型 / 16 材質 / 5 環境 / 36 素材）
pnpm db:storage    # 建立 covers / thumbnails / textures 桶並驗證讀寫
pnpm db:backup     # pg_dump 備份並還原到臨時庫演練
pnpm db:reset      # 重設 public / drizzle schema（僅開發環境）
```

## 聯絡我們

- 電子郵件：[whoitao@163.com](mailto:whoitao@163.com)
- 微信：[whoitao](https://weixin.qq.com/whoitao)

## 授權

本專案基於 [GNU AGPL v3](LICENSE) 授權發布。
&copy; [whoitao](https://whoitao.top)
