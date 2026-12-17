# PR — CuriosAI Social Search
## Integración de búsqueda social y descubrimiento inteligente de contenido

**Tipo:** Feature / Product Enhancement  
**Prioridad:** Alta  
**Ejecución:** Autónoma, modo Caffeinated, máximo 1 hora  
**Alcance inicial:** Dos partes, implementadas sobre la arquitectura y el diseño actuales de CuriosAI.

---

## 1. Contexto y objetivo

Queremos incorporar a CuriosAI una nueva capacidad de **Social Search**, que permita buscar y descubrir contenido procedente de redes sociales y plataformas de vídeo.

El objetivo no es crear simplemente otro buscador de enlaces, sino ampliar las capacidades de CuriosAI para encontrar conversaciones, publicaciones, opiniones, tendencias, creadores y vídeos relevantes.

Esta funcionalidad debe integrarse de forma natural en el producto actual, respetando su arquitectura, componentes, navegación y lenguaje visual.

### Contexto tecnológico y de producto

CuriosAI es un buscador inteligente que ya cuenta con diferentes fuentes de información y tipos de búsqueda, incluyendo búsqueda web, imágenes, vídeos y mapas.

El proyecto utiliza tecnologías web modernas con TypeScript y una arquitectura de búsqueda que ya incorpora proveedores como Brave, Tavily, Serper y otras fuentes.

Antes de implementar, inspecciona el repositorio y las conversaciones/contexto disponibles para identificar:

- El selector automático del tipo de búsqueda.
- El sistema actual de clasificación de intención.
- Las páginas de Search, Search Magazine y Video.
- El menú principal y el sistema de navegación.
- Los componentes existentes para resultados, tarjetas, thumbnails y filtros.
- Los servicios, hooks y adaptadores de los buscadores actuales.
- La gestión de configuración y variables de entorno.

**No reconstruyas funcionalidades que ya existen. Reutiliza y amplía la implementación actual.**

## 2. Alcance: dos partes

# PARTE 1 — Social Search Engine + Automatic Search Routing

### 2.1. Nuevo tipo de búsqueda: Social

Agregar `social` como un nuevo tipo de búsqueda dentro del selector automático de CuriosAI.

El sistema debe ser capaz de identificar cuándo una consulta busca información social.

Ejemplos:

- "What are people saying about Claude Code on Reddit?"
- "Find TikTok videos about AI agents."
- "Show me Instagram posts about Barcelona startups."
- "Find discussions about the latest OpenAI models."
- "What are developers saying about Cursor?"
- "Find videos showing people building AI agents."

Cuando se detecte una intención social:

1. El clasificador automático identifica el tipo `social`.
2. El selector de búsqueda activa Social.
3. CuriosAI dirige automáticamente al usuario a la nueva página Social Search.
4. Se ejecuta la búsqueda utilizando los proveedores sociales disponibles.
5. Se presentan los resultados en la nueva página.

La detección debe distinguir entre una búsqueda general sobre un tema y una búsqueda que realmente pretende descubrir publicaciones, conversaciones o contenido social.

El usuario también debe poder seleccionar Social manualmente cuando la clasificación automática no lo detecte.

### 2.2. Fallback a la búsqueda convencional

Es fundamental no dejar al usuario frente a una página vacía.

Cuando Social Search no devuelva resultados utilizables:

- Ejecutar automáticamente el fallback hacia la búsqueda convencional de CuriosAI.
- Mantener la consulta original.
- Redirigir al usuario a Search.
- No mostrar una pantalla de error ni un listado vacío.
- Si hay un error de API, una API key ausente o un proveedor temporalmente no disponible, aplicar el mismo comportamiento de fallback.

No confundir resultados vacíos con resultados parciales: si un proveedor falla pero otro devuelve resultados válidos, mostrar los resultados disponibles.

### 2.3. Proveedores de datos

Implementar inicialmente una arquitectura que permita integrar dos proveedores:

**A. Monid / Free Social API**

Repositorio:
https://github.com/monid-ai/monid

Priorizar sus capacidades de:

- Reddit: publicaciones y comentarios.
- TikTok: búsqueda y contenido.
- YouTube: búsqueda y vídeos.
- Transcripciones cuando estén disponibles.
- Información del autor y métricas sociales.

**B. Oriane API**

Documentación:
https://oriane.xyz/api

Dashboard:
https://app.oriane.xyz

Oriane es especialmente importante para la búsqueda de vídeos.

Según la información compartida en esta conversación, su tecnología permite búsqueda multimodal sobre vídeos, utilizando:

- Análisis visual de frames.
- Reconocimiento de objetos y escenas.
- OCR y texto presente en pantalla.
- Reconocimiento de voz.
- Transcripciones.
- Información audiovisual.
- Búsqueda sobre vídeos de TikTok, Instagram y YouTube.

Nos interesa especialmente poder encontrar un vídeo incluso cuando el término buscado no aparece en su título, descripción o hashtags, pero sí dentro de sus imágenes, audio o contenido hablado.

**Estrategia de utilización:**

- Monid: proveedor principal para búsquedas sociales generales, conversaciones y publicaciones.
- Oriane: proveedor especializado para descubrir vídeos mediante contenido visual, voz y texto en pantalla.
- Utilizar ambos cuando la consulta lo justifique.
- Evitar ejecutar todas las APIs en cada búsqueda indiscriminadamente.
- Seleccionar los proveedores adecuados según la intención de búsqueda.

No integrar inicialmente otros proveedores de pago. Dejar una arquitectura preparada para incorporar posteriormente Desearch o SocialCrawl.

### 2.4. Arquitectura de integración

Crear una capa de abstracción para que los proveedores no queden acoplados a la interfaz.

Cada proveedor debe tener su propio adaptador, normalizando las respuestas a un formato común.

Ejemplo orientativo:

```typescript
interface SocialResult {
  id: string;
  platform: string;
  type: "video" | "post" | "thread";
  title: string;
  author: string;
  url: string;

  thumbnail?: string;
  embedUrl?: string;

  views?: number;
  likes?: number;
  comments?: number;

  transcript?: string;
  summary?: string;

  relevantFrames?: {
    timestamp: number;
    description: string;
  }[];

  publishedAt?: string;
  source: string;
}
```

Adapta este modelo a las respuestas reales de las APIs. No inventes campos ni supongas que todos los proveedores entregan la misma información.

La arquitectura debe permitir incorporar nuevas fuentes posteriormente sin modificar la página principal de resultados.

### 2.5. Gestión de llamadas y costes

CuriosAI se encuentra en una fase en la que debemos priorizar el uso de servicios gratuitos y minimizar gastos hasta tener una base de usuarios de pago.

Por tanto:

- Aprovechar los créditos gratuitos de Oriane.
- Aprovechar los límites gratuitos de Monid.
- Implementar caché de consultas.
- Evitar llamadas duplicadas.
- Utilizar límites razonables de resultados.
- Gestionar rate limits.
- Incorporar timeouts.
- Manejar errores parciales con `Promise.allSettled` o un mecanismo equivalente.
- No bloquear la búsqueda convencional cuando un proveedor social falla.

Registrar, cuando sea posible, el proveedor utilizado, número de resultados, latencia y coste o créditos consumidos.

---

# PARTE 2 — Nueva página Social Search + Integración en la navegación

### 3.1. Crear una nueva página Social

Desarrollar una página independiente de búsqueda social.

Debe estar muy inspirada en nuestras páginas actuales de:

- Search Magazine.
- Video Search.

No queremos una interfaz genérica de API ni una tabla técnica de resultados.

Debe sentirse como una funcionalidad nativa de CuriosAI.

**Requisitos visuales:**

- Mantener el lenguaje visual actual.
- Reutilizar tipografía, colores, espaciado y componentes.
- Diseño limpio, moderno y editorial.
- Cards visuales con thumbnails.
- Buena presentación del contenido audiovisual.
- Adaptación responsive para desktop y mobile.
- Coherencia con el resto de páginas.
- Evitar introducir una nueva estética o excesos de colores.

### 3.2. Presentación de resultados

Los resultados deben mostrarse en tarjetas visuales.

Cuando la información esté disponible, presentar:

- Thumbnail o imagen original del contenido.
- Plataforma de origen.
- Título o descripción.
- Autor o creador.
- Fecha de publicación.
- Views, likes y comentarios.
- Duración del vídeo.
- Extracto relevante de la publicación.
- Transcripción o resumen, cuando esté disponible.

Dar prioridad visual al contenido audiovisual.

Para vídeos:

1. Mostrar la thumbnail original.
2. Mostrar la plataforma y el autor.
3. Permitir acceder al vídeo original.
4. Incorporar reproducción embebida cuando la plataforma y sus condiciones lo permitan.
5. Si la API devuelve transcripciones, ofrecer acceso al contenido hablado.
6. Si devuelve timestamps o frames relevantes, permitir visualizar los momentos relacionados con la búsqueda.

No descargar ni alojar vídeos de terceros. Utilizar thumbnails, enlaces y mecanismos oficiales de reproducción cuando estén permitidos.

No presentar métricas ni información que el proveedor no haya devuelto.

### 3.3. Navegación principal

Agregar una nueva entrada al menú principal:

**Social**

Debe aparecer justo debajo de **Maps**.

Al pulsarla, debe abrir la página Social Search y permitir introducir una consulta social.

Conservar la estructura, comportamiento responsive y estilo del menú existente.

### 3.4. Nueva pestaña Social en Search

También debemos incorporar Social como una pestaña dentro de la búsqueda convencional.

Orden esperado de las pestañas:

- All
- Videos (si es el orden actual)
- Images
- Social

Respeta todas las pestañas actuales y sus posiciones. La condición específica es que Social aparezca inmediatamente después de Images.

**Comportamiento dinámico:**

- Cuando se realiza una búsqueda convencional, CuriosAI puede consultar también las fuentes sociales cuando resulte pertinente.
- Si existen resultados sociales válidos, mostrar la pestaña Social después de Images.
- Al seleccionar Social, presentar los resultados normalizados utilizando el diseño de Social Search.
- Si la respuesta social está vacía, no mostrar la pestaña.
- Si los resultados dejan de estar disponibles o se determina que están vacíos, eliminar la pestaña.
- No dejar una pestaña Social que lleve a una página sin resultados.

Para optimizar costes, utilizar criterios de relevancia, caché y carga eficiente. No ejecutar llamadas innecesarias a todos los proveedores para cada consulta convencional.

La pestaña y la página independiente deben compartir los mismos componentes y servicios, evitando implementar dos experiencias diferentes.

---

## 4. Experiencia de usuario y comportamiento esperado

### Escenario A: búsqueda social automática

Usuario:

"Find videos about people building AI agents with Claude Code."

Resultado esperado:

1. Automatic Search Selector detecta intención social.
2. Activa Social.
3. Navega a Social Search.
4. Oriane y/o Monid ejecutan la búsqueda correspondiente.
5. Se presentan vídeos y publicaciones relevantes.
6. El usuario puede acceder al contenido original.

### Escenario B: búsqueda social sin resultados

Usuario:

"Find social discussions about an obscure topic."

Resultado esperado:

1. Social Search no encuentra resultados válidos.
2. CuriosAI ejecuta el fallback.
3. Navega automáticamente a Search.
4. La consulta original se mantiene.
5. El usuario recibe resultados de búsqueda convencional.

### Escenario C: búsqueda web convencional con resultados sociales

Usuario:

"What is the future of AI agents?"

Resultado esperado:

1. CuriosAI realiza su búsqueda convencional.
2. Cuando sea pertinente, consulta también fuentes sociales.
3. Si hay resultados sociales válidos, aparece la pestaña Social después de Images.
4. Si no hay resultados, la pestaña no aparece.
5. La experiencia convencional continúa funcionando normalmente.

### Escenario D: búsqueda social manual

Usuario selecciona Social manualmente.

Resultado esperado:

1. Se activa el tipo Social.
2. Se abre Social Search.
3. Se mantiene la consulta introducida.
4. Se ejecuta la búsqueda.

---

## 5. Seguridad y configuración de API keys

Solicitar las credenciales necesarias antes de realizar llamadas autenticadas.

Las credenciales se proporcionarán mediante el archivo local `.env`.

Variables orientativas:

```env
MONID_API_KEY=
ORIANE_API_KEY=
```

Comprueba las convenciones del proyecto antes de establecer los nombres definitivos.

Requisitos:

- No hardcodear API keys.
- No exponer claves en el frontend ni en bundles públicos.
- Las llamadas autenticadas deben realizarse desde el backend o el entorno server-side adecuado.
- No guardar claves en el repositorio.
- No sobrescribir variables de entorno existentes.
- Mantener un `.env.example` actualizado con placeholders.
- Comprobar que `.env` está incluido en `.gitignore`.
- No imprimir secretos en logs.

Si falta una API key, desarrollar igualmente la funcionalidad hasta donde sea posible mediante mocks o fixtures, dejando el proveedor desactivado y mostrando correctamente el fallback.

Cuando necesites una API key para continuar con una prueba real, solicítamela explícitamente. Te proporcionaré la credencial para incorporarla al `.env` local.

---

## 6. Requisitos de calidad y compatibilidad

Es imprescindible:

- No romper la búsqueda convencional.
- No modificar innecesariamente páginas existentes.
- Reutilizar componentes.
- Mantener el comportamiento de las pestañas actuales.
- Conservar las rutas y navegación existentes.
- Evitar regresiones en Video, Images, Maps y Search.
- Mantener estados de carga, error y vacío.
- Evitar resultados duplicados.
- No introducir dependencias pesadas sin justificación.
- Mantener buenas prácticas TypeScript.
- No crear una segunda arquitectura de búsqueda paralela.

Implementar tests o verificaciones razonables para los siguientes casos:

1. Detección de intención social.
2. Activación y selección de Social.
3. Navegación a la nueva página.
4. Respuestas exitosas de proveedores.
5. Respuestas vacías.
6. Fallos de API.
7. Fallback a Search.
8. Aparición y desaparición dinámica de la pestaña Social.
9. Funcionamiento de las búsquedas convencionales existentes.

---

## 7. Ejecución autónoma — Instrucciones al agente

**Trabaja de manera autónoma en modo Caffeinated con un límite máximo de 1 hora.**

No te limites a proponer una solución ni a generar un plan: inspecciona, implementa, prueba y deja la funcionalidad desarrollada hasta donde sea posible dentro de ese tiempo.

Orden de trabajo:

**Primero:** inspeccionar el proyecto, arquitectura, sistema de navegación y selector automático.

**Segundo:** implementar la Parte 1 (Social Search Engine, providers, clasificación y routing).

**Tercero:** implementar la Parte 2 (página Social, menú principal y pestaña dinámica en Search).

**Cuarto:** ejecutar pruebas, revisar errores y comprobar que la búsqueda original sigue funcionando.

**Quinto:** informar de lo desarrollado y de cualquier dependencia pendiente.

### Autonomía y comunicación

- Toma decisiones técnicas razonables basándote en los patrones existentes.
- No solicites confirmación para decisiones menores de implementación.
- No detengas el desarrollo por cuestiones que puedas resolver inspeccionando el código.
- Pregunta cuando exista una ambigüedad que pueda afectar significativamente al producto.
- Solicita las API keys que necesites para completar las integraciones reales.
- Si una API requiere una configuración especial, consulta su documentación oficial antes de implementarla.
- Si no puedes verificar algún endpoint, no inventes su estructura: deja documentada la limitación.
- Prioriza una implementación funcional y bien integrada antes que añadir funcionalidades accesorias.

Si alguna parte excede el tiempo disponible, deja la implementación en un estado coherente, sin romper el producto, e indica exactamente qué falta.

## 8. Resultado esperado

Al terminar, entrega un informe que incluya:

1. Funcionalidades implementadas.
2. Nuevos archivos y componentes.
3. Archivos existentes modificados.
4. Proveedores integrados y endpoints utilizados.
5. Variables de entorno necesarias.
6. API keys pendientes, si las hubiera.
7. Tests ejecutados y resultados.
8. Limitaciones encontradas.
9. Tareas pendientes para una segunda iteración.

**Criterio final de aceptación:**

CuriosAI debe disponer de un nuevo tipo de búsqueda Social, detectado automáticamente cuando corresponda, accesible desde el menú principal y desde una pestaña dinámica en Search.

La nueva página debe sentirse como parte nativa de CuriosAI, ofrecer resultados sociales visuales y audiovisuales, y utilizar el fallback a Search cuando no existan resultados sociales utilizables.

El usuario nunca debe experimentar una búsqueda rota o una página vacía por la falta de resultados de un proveedor social.

**Empieza por inspeccionar el proyecto y ejecuta la implementación dentro del límite máximo de una hora.**