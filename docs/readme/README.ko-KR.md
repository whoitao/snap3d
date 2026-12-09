[English](../../README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [日本語](./README.ja-JP.md) | **한국어** | [Français](./README.fr-FR.md) | [Deutsch](./README.de-DE.md) | [Español](./README.es-ES.md) | [Português](./README.pt-BR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar-SA.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md) | [Tiếng Việt](./README.vi-VN.md)

# Snap3D

바로 사용할 수 있는 가벼운 3D 모델링 및 장면 구성 도구입니다. 기본 에셋을 끌어다 놓고 파라미터를 조정해 몇 분 안에 3D 모델 조합과 장면 배치를 마치고 표준 포맷으로 내보낼 수 있습니다.

## 라이브 데모

[https://www.snap3d.top](https://www.snap3d.top)

## 인터페이스 개요

### 프로젝트 유형

- **일반 장면** (m): 제품, 설치물, 콘셉트 표현
- **가전 쇼케이스** (cm): 제품 상세, 이커머스 대표 이미지
- **공간 배치** (m): 주거 및 상업 공간
- **산업 부품** (mm): 체결구, 기어, 베어링

프로젝트를 만들 때 유형을 선택하면 편집기가 해당 유형에 맞춰 단위, 기본 카메라, 사용 가능한 재질과 환경, 에셋 분류, 장면 한도(노드 수, 삼각형 수, 그림자 조명 수)를 초기화합니다.

### 편집기 레이아웃

![Snap3D 편집기 레이아웃](../images/ko-KR/editor-layout.png)

편집기는 단일 페이지 작업 공간입니다. 상단에 프로젝트와 작업 바, 왼쪽에 에셋 라이브러리, 가운데에 3D 캔버스와 뷰 툴바, 오른쪽에 계층과 속성 도크, 하단에 상태 바가 있습니다. 계층과 속성 사이, 캔버스와 도크 사이에는 드래그 가능한 분할선이 있습니다.

### 영역 설명

- **상단 바** (페이지 상단): 왼쪽에 프로젝트 이름과 뒤로 가기, 가운데에 저장 상태, 오른쪽에 실행 취소 / 다시 실행, 버전 기록, 저장, 게시 / 공유, 내보내기 메뉴, 계정 아바타.
- **에셋 라이브러리** (왼쪽): 기하, 에셋, 재질, 장면 4개 탭과 공통 검색 상자가 있는 단일 열 패널입니다. 클릭하거나 끌어다 놓아 객체를 추가하며 기본은 재질 탭입니다.
- **3D 캔버스** (가운데): 뷰 탐색, 선택, 드롭 지점 미리보기, 단일 / 다중 선택 변형 핸들. 오른쪽 상단에 오른쪽 도크 접기 버튼.
- **뷰 툴바** (캔버스 상단): 이동 / 회전 / 크기 조절, 월드 / 로컬 좌표, 스냅, 그리드, 선택 항목 포커스, 정렬, 분포, 그룹 / 그룹 해제 버튼.
- **오른쪽 도크** (오른쪽): 왼쪽 계층, 오른쪽 속성, 각각 접을 수 있습니다. 계층은 부모-자식 관계, 표시, 잠금을 관리하고 속성은 변형, 기하 파라미터, 재질, 조명, 카메라, 환경을 편집합니다.
- **상태 바** (페이지 하단): 왼쪽 현재 사용자, 가운데 저작권, 오른쪽 객체 수 / 삼각형 수, 프로젝트 rev, 단축키 도움말.

## 객체 편집

### 정렬

![정렬 작업 예시](../images/ko-KR/align.png)

잠기지 않은 최상위 노드를 2개 이상 선택한 뒤 뷰 툴바의 정렬 버튼으로 각 항목의 한쪽 모서리를 선택 범위의 같은 쪽에 맞춥니다. 왼쪽 / 오른쪽은 X축, 아래 / 위는 Y축, 뒤 / 앞은 Z축입니다.

### 분포

![분포 작업 예시](../images/ko-KR/distribute.png)

3개 이상 선택한 뒤 '가로 등간격'(X축) 또는 '세로 등간격'(Y축)을 사용합니다. 현재 중심 좌표로 정렬하고 첫 항목과 마지막 항목의 중심은 고정한 채 나머지 중심을 균등하게 배치해 간격을 같게 만듭니다.

## 프로젝트 미리보기

게시 / 공유하면 불변 스냅샷이 생성되며 링크로 브라우저에서 볼 수 있고 로그인이 필요 없습니다.

- **자전거**: [미리보기 열기](https://www.snap3d.top/share/p1bYsYWyphMz-w0iSIBebLmBUfDC_PBk)
- **선풍기**: [미리보기 열기](https://www.snap3d.top/share/_l_-S3sWHc9zn4wkLQwqH-OlNpngK4Ru)

## 시작하기

Node.js ≥ 22.23.4, pnpm 12가 필요합니다.

```bash
pnpm install
cp .env.example .env
pnpm db:bootstrap
pnpm dev
```

## 스크립트

```bash
pnpm dev           # 세 앱을 병렬로 실행
pnpm build         # 워크스페이스 전체 빌드
pnpm lint          # ESLint
pnpm typecheck     # TypeScript
pnpm test          # 단위 테스트
pnpm format        # Prettier
pnpm check         # format:check + lint + typecheck
```

데이터베이스와 Storage: 

```bash
pnpm db:bootstrap  # 마이그레이션 + 시드 + Storage(재실행 가능)
pnpm db:generate   # 스키마에서 마이그레이션 생성
pnpm db:migrate    # 마이그레이션 + RLS / 가드 실행
pnpm db:seed       # 역할(일반 사용자 포함), 슈퍼 관리자, 업무 데이터(3유형 / 16재질 / 5환경 / 36에셋)
pnpm db:storage    # covers / thumbnails / textures 버킷 생성 및 읽기/쓰기 검증
pnpm db:backup     # pg_dump로 백업하고 임시 DB 복원 리허설
pnpm db:reset      # public / drizzle 스키마 초기화(개발 환경 전용)
```

## 문의

- 이메일: [whoitao@163.com](mailto:whoitao@163.com)
- WeChat: [whoitao](https://weixin.qq.com/whoitao)

## 라이선스

이 프로젝트는 [GNU AGPL v3](LICENSE) 라이선스로 배포됩니다.
&copy; [whoitao](https://whoitao.top)
