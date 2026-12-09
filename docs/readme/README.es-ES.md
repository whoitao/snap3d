[English](../../README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Français](./README.fr-FR.md) | [Deutsch](./README.de-DE.md) | **Español** | [Português](./README.pt-BR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar-SA.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md) | [Tiếng Việt](./README.vi-VN.md)

# Snap3D

Una herramienta ligera y lista para usar de modelado 3D y composición de escenas. Arrastra assets básicos, ajusta parámetros y monta modelos y escenas 3D en minutos; después exporta a formatos estándar.

## Demostración en vivo

[https://www.snap3d.top](https://www.snap3d.top)

## Descripción de la interfaz

### Tipos de proyecto

- **Escena general** (m): productos, instalaciones, conceptos
- **Exhibición de electrodomésticos** (cm): fichas de producto, imágenes principales de e-commerce
- **Distribución de espacios** (m): espacios residenciales y comerciales
- **Piezas industriales** (mm): sujetadores, engranajes, rodamientos

Al crear un proyecto eliges un tipo; el editor inicializa la unidad, la cámara predeterminada, los materiales y entornos disponibles, las categorías de assets y los límites de escena (número de nodos, triángulos y luces con sombra) para ese tipo.

### Diseño del editor

![Diseño del editor de Snap3D](../images/es-ES/editor-layout.png)

El editor es un espacio de trabajo de una sola página: barra de proyecto y acciones arriba, biblioteca de assets a la izquierda, lienzo 3D con barra de herramientas de vista en el centro, panel de jerarquía e inspector a la derecha y barra de estado abajo. Los separadores entre Jerarquía e Inspector, y entre el lienzo y el panel, son arrastrables.

### Descripción de zonas

- **Barra superior** (parte superior): nombre del proyecto y volver a la izquierda; estado de guardado en el centro; deshacer / rehacer, historial de versiones, guardar, publicar / compartir, menú de exportación y avatar de la cuenta a la derecha.
- **Biblioteca de assets** (izquierda): panel de una columna con las pestañas Geometría, Assets, Materiales y Escena, además de un buscador común; haz clic o arrastra para añadir objetos; se abre en Materiales por defecto.
- **Lienzo 3D** (centro): navegación, selección, vista previa del punto de soltado y manejadores de transformación simple / múltiple; botón para plegar el panel derecho arriba a la derecha.
- **Barra de herramientas de vista** (parte superior del lienzo): mover / rotar / escalar, espacio mundo / local, imán, rejilla, enfocar selección y botones de alinear, distribuir y agrupar / desagrupar.
- **Panel derecho** (derecha): jerarquía a la izquierda e inspector a la derecha, ambos plegables; la jerarquía gestiona relaciones padre-hijo, visibilidad y bloqueo, y el inspector edita transformaciones, parámetros de geometría, materiales, luces, cámaras y entorno.
- **Barra de estado** (parte inferior): usuario actual a la izquierda, copyright en el centro, número de objetos / triángulos, rev del proyecto y ayuda de atajos a la derecha.

## Edición de objetos

### Alinear

![Ejemplo de alineación](../images/es-ES/align.png)

Con dos o más nodos raíz desbloqueados seleccionados, usa los botones de alineación de la barra de herramientas para llevar un borde de cada elemento al mismo lado de los límites de la selección: izquierda / derecha en X, abajo / arriba en Y, atrás / delante en Z.

### Distribuir

![Ejemplo de distribución](../images/es-ES/distribute.png)

Con tres o más elementos seleccionados, usa «Espaciado horizontal» (X) o «Espaciado vertical» (Y): los elementos se ordenan por su centro actual, los centros del primero y el último quedan fijos y los intermedios se insertan de forma uniforme para igualar el espaciado.

## Vistas previas de proyectos

Publicar / compartir crea una instantánea inmutable que se puede ver en el navegador mediante un enlace, sin iniciar sesión.

- **Bicicleta**: [Abrir vista previa](https://www.snap3d.top/share/p1bYsYWyphMz-w0iSIBebLmBUfDC_PBk)
- **Ventilador**: [Abrir vista previa](https://www.snap3d.top/share/_l_-S3sWHc9zn4wkLQwqH-OlNpngK4Ru)

## Primeros pasos

Requiere Node.js ≥ 22.23.4 y pnpm 12.

```bash
pnpm install
cp .env.example .env
pnpm db:bootstrap
pnpm dev
```

## Scripts

```bash
pnpm dev           # Inicia las tres aplicaciones en paralelo
pnpm build         # Compila todo el workspace
pnpm lint          # ESLint
pnpm typecheck     # TypeScript
pnpm test          # Pruebas unitarias
pnpm format        # Prettier
pnpm check         # format:check + lint + typecheck
```

Base de datos y Storage:

```bash
pnpm db:bootstrap  # Migración + seed + Storage (idempotente)
pnpm db:generate   # Genera migraciones desde el esquema
pnpm db:migrate    # Ejecuta migraciones + RLS / guards
pnpm db:seed       # Roles (incluidos usuarios normales), superadmin y datos de negocio (3 tipos / 16 materiales / 5 entornos / 36 assets)
pnpm db:storage    # Crea los buckets covers / thumbnails / textures y verifica lectura/escritura
pnpm db:backup     # Copia de seguridad con pg_dump y ensayo de restauración en una base temporal
pnpm db:reset      # Restablece los esquemas public / drizzle (solo desarrollo)
```

## Contacto

- Correo: [whoitao@163.com](mailto:whoitao@163.com)
- WeChat: [whoitao](https://weixin.qq.com/whoitao)

## Licencia

Publicado bajo la licencia [GNU AGPL v3](LICENSE).
&copy; [whoitao](https://whoitao.top)
