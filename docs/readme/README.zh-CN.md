[English](../../README.md) | **简体中文** | [繁體中文](./README.zh-TW.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Français](./README.fr-FR.md) | [Deutsch](./README.de-DE.md) | [Español](./README.es-ES.md) | [Português](./README.pt-BR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar-SA.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md) | [Tiếng Việt](./README.vi-VN.md)

# Snap3D

开箱即用的轻量级 3D 建模与场景布置工具。通过拖拽基础素材、调整参数，在分钟级时间内完成 3D 模型组合与场景布置，并导出为标准格式。

## 在线演示

[https://www.snap3d.top](https://www.snap3d.top)

## 界面总览

### 项目类型

- **通用场景**（m）：商品、装置、概念表达
- **家电展示**（cm）：产品详情、电商主图
- **空间布置**（m）：住宅、商业空间
- **工业零件**（mm）：紧固件、齿轮、轴承

新建项目时选择类型，编辑器会按该类型初始化单位、默认相机、可用材质与环境、素材分类和场景上限（节点数、三角面数、阴影灯数量）。

### 编辑器布局

![Snap3D 编辑器界面布局](../images/zh-CN/editor-layout.png)

编辑器为单页工作区：顶部是项目与操作栏，左侧是素材库，中间是 3D 画布与视图工具栏，右侧是层级与属性停靠区，底部是状态栏。右侧「层级 + 属性」之间、画布与停靠区之间都有可拖动分隔条。

### 区域说明

- **顶栏**（页面顶部）：项目名与返回在左；保存状态居中；右侧依次为撤销 / 重做、版本历史、保存、发布 / 分享、导出菜单和账户头像。
- **素材库**（左侧）：单栏面板，包含几何、素材、材质、场景四个页签和统一搜索框；点击或拖拽即可添加对象，默认停在材质页签。
- **3D 画布**（中央）：视图导航、点选、拖放落点和单选 / 多选变换手柄；右上角可收起右侧停靠区。
- **视图工具栏**（画布顶部）：移动 / 旋转 / 缩放、世界 / 局部坐标、吸附、网格、聚焦所选，以及对齐、分布、成组 / 解组按钮。
- **右侧停靠区**（右侧）：左列层级、右列属性，两栏可分别收起；层级管理父子关系、显隐与锁定，属性面板编辑变换、几何参数、材质、灯光、相机与环境。
- **底栏**（页面底部）：左侧当前用户，中间版权信息，右侧对象数 / 三角面数、项目 rev 和快捷键帮助。

## 对象编辑

### 对齐

![对齐操作示意](../images/zh-CN/align.png)

选中 2 个及以上未锁定的最上层节点后，用视图工具栏的对齐按钮把各项的一条边排到选择范围的同侧：左 / 右沿 X 轴，底 / 顶沿 Y 轴，后 / 前沿 Z 轴。

### 分布

![分布操作示意](../images/zh-CN/distribute.png)

选中 3 项及以上后使用「水平等距」（X 轴）或「垂直等距」（Y 轴）：先按当前中心坐标排序，固定首尾项中心，再把中间各项的中心均匀插入，使间距相等。

## 项目预览

发布 / 分享会生成不可变快照，通过链接即可在浏览器中查看，无需登录。

- **自行车**：[打开预览](https://www.snap3d.top/share/p1bYsYWyphMz-w0iSIBebLmBUfDC_PBk)
- **电风扇**：[打开预览](https://www.snap3d.top/share/_l_-S3sWHc9zn4wkLQwqH-OlNpngK4Ru)

## 本地启动

要求 Node.js ≥ 22.23.4、pnpm 12。

```bash
pnpm install
cp .env.example .env
pnpm db:bootstrap
pnpm dev
```

## 常用脚本

```bash
pnpm dev           # 并行启动三个应用
pnpm build         # 全仓构建
pnpm lint          # ESLint
pnpm typecheck     # TypeScript
pnpm test          # 单元测试
pnpm format        # Prettier
pnpm check         # format:check + lint + typecheck
```

数据库与 Storage：

```bash
pnpm db:bootstrap  # 迁移 + 种子 + Storage（可重复执行）
pnpm db:generate   # 根据 Schema 生成迁移
pnpm db:migrate    # 执行迁移 + RLS / 守卫
pnpm db:seed       # 角色（含普通用户）、超级管理员与业务配置（3 类型 / 16 材质 / 5 环境 / 36 素材）
pnpm db:storage    # 创建 covers / thumbnails / textures 桶并验证读写
pnpm db:backup     # pg_dump 备份并恢复到临时库演练
pnpm db:reset      # 重置 public / drizzle schema（仅开发环境）
```

## 联系我们

- 邮箱：[whoitao@163.com](mailto:whoitao@163.com)
- 微信：[whoitao](https://weixin.qq.com/whoitao)

## 协议

本项目基于 [GNU AGPL v3](LICENSE) 许可发布。
&copy; [whoitao](https://whoitao.top)
