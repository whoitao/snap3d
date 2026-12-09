[English](../../README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | **日本語** | [한국어](./README.ko-KR.md) | [Français](./README.fr-FR.md) | [Deutsch](./README.de-DE.md) | [Español](./README.es-ES.md) | [Português](./README.pt-BR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar-SA.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md) | [Tiếng Việt](./README.vi-VN.md)

# Snap3D

すぐに使える軽量な 3D モデリング／シーン構成ツール。基本アセットをドラッグし、パラメータを調整して、数分で 3D モデルの組み立てとシーン配置を完了し、標準フォーマットで書き出せます。

## ライブデモ

[https://www.snap3d.top](https://www.snap3d.top)

## インターフェース概要

### プロジェクトタイプ

- **汎用シーン**（m）：商品、インスタレーション、コンセプト表現
- **家電ショーケース**（cm）：製品詳細、EC メイン画像
- **空間レイアウト**（m）：住宅、商業空間
- **産業部品**（mm）：締結部品、歯車、ベアリング

プロジェクト作成時にタイプを選ぶと、エディターがそのタイプに合わせて単位、既定カメラ、使用可能なマテリアルと環境、アセット分類、シーン上限（ノード数、三角形数、シャドウライト数）を初期化します。

### エディターレイアウト

![Snap3D エディターのレイアウト](../images/ja-JP/editor-layout.png)

エディターは単一ページのワークスペースです。上部にプロジェクトと操作バー、左にアセットライブラリ、中央に 3D キャンバスとビューツールバー、右に階層とインスペクターのドック、下部にステータスバーがあります。階層とインスペクターの間、キャンバスとドックの間にはドラッグ可能なスプリッターがあります。

### エリア説明

- **トップバー**（ページ上部）：左にプロジェクト名と戻る；中央に保存状態；右に元に戻す／やり直し、バージョン履歴、保存、公開／共有、書き出しメニュー、アカウントアバター。
- **アセットライブラリ**（左）：幾何、素材、マテリアル、シーンの 4 タブと共通検索ボックスを備えた単一カラムパネル。クリックまたはドラッグでオブジェクトを追加でき、既定はマテリアルタブです。
- **3D キャンバス**（中央）：ビュー操作、選択、ドロップ位置のプレビュー、単一／複数選択の変形ハンドル。右上に右ドックを折りたたむボタンがあります。
- **ビューツールバー**（キャンバス上部）：移動／回転／スケール、ワールド／ローカル座標、スナップ、グリッド、選択にフォーカス、および整列、分布、グループ化／解除ボタン。
- **右ドック**（右）：左が階層、右がインスペクターで、それぞれ折りたためます。階層は親子関係、表示、ロックを管理し、インスペクターは変形、ジオメトリパラメータ、マテリアル、ライト、カメラ、環境を編集します。
- **ステータスバー**（ページ下部）：左に現在のユーザー、中央に著作権表示、右にオブジェクト数／三角形数、プロジェクト rev、ショートカットヘルプ。

## オブジェクト編集

### 整列

![整列の操作例](../images/ja-JP/align.png)

ロックされていない最上位ノードを 2 つ以上選択し、ビューツールバーの整列ボタンで各項目の辺を選択範囲の同じ側に揃えます。左／右は X 軸、下／上は Y 軸、奥／手前は Z 軸です。

### 分布

![分布の操作例](../images/ja-JP/distribute.png)

3 つ以上選択したら「水平等間隔」（X 軸）または「垂直等間隔」（Y 軸）を使用します。現在の中心座標で並べ替え、先頭と末尾の中心を固定し、中間の中心を均等に挿入して間隔を揃えます。

## プロジェクトプレビュー

公開／共有すると不変スナップショットが生成され、リンクからブラウザで閲覧できます。ログインは不要です。

- **自転車**：[プレビューを開く](https://www.snap3d.top/share/p1bYsYWyphMz-w0iSIBebLmBUfDC_PBk)
- **扇風機**：[プレビューを開く](https://www.snap3d.top/share/_l_-S3sWHc9zn4wkLQwqH-OlNpngK4Ru)

## はじめに

Node.js ≥ 22.23.4、pnpm 12 が必要です。

```bash
pnpm install
cp .env.example .env
pnpm db:bootstrap
pnpm dev
```

## スクリプト

```bash
pnpm dev           # 3 つのアプリを並列起動
pnpm build         # ワークスペース全体をビルド
pnpm lint          # ESLint
pnpm typecheck     # TypeScript
pnpm test          # ユニットテスト
pnpm format        # Prettier
pnpm check         # format:check + lint + typecheck
```

データベースと Storage：

```bash
pnpm db:bootstrap  # マイグレーション + シード + Storage（再実行可能）
pnpm db:generate   # スキーマからマイグレーションを生成
pnpm db:migrate    # マイグレーション + RLS / ガードを実行
pnpm db:seed       # ロール（一般ユーザーを含む）、スーパー管理者、業務データ（3 タイプ / 16 マテリアル / 5 環境 / 36 アセット）
pnpm db:storage    # covers / thumbnails / textures バケットを作成し読み書きを検証
pnpm db:backup     # pg_dump でバックアップし、一時 DB への復元をリハーサル
pnpm db:reset      # public / drizzle スキーマをリセット（開発環境のみ）
```

## お問い合わせ

- メール：[whoitao@163.com](mailto:whoitao@163.com)
- WeChat：[whoitao](https://weixin.qq.com/whoitao)

## ライセンス

[GNU AGPL v3](LICENSE) ライセンスで公開されています。
&copy; [whoitao](https://whoitao.top)
