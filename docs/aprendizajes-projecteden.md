# Aprendizajes de ProjectEden para Runa

Fuente: la charla "Tripo で踏み出した 3D MMORPG 開発" de kokushin (Makery Inc.)
en el meetup de apertura de TripoAI Tokio, el 17 de diciembre de 2026 (29
slides en Speaker Deck). Se leyó el texto de todas las slides; no las imágenes
ni el video teaser. El deck no trae el desglose del costo del servidor: el de
abajo sale de los precios oficiales de Cloudflare, leídos el 18 de diciembre
de 2026.

Este documento es una propuesta. No cambia nada del juego ni decide nada del
plan de `multijugador.md`.

## Qué hizo ProjectEden

- **Juego:** Project EDEN Online, un MMORPG 3D donde una IA rearma el mundo
  según lo que hacen los jugadores. Empezó como demo 2D y se rehízo en 3D.
- **Equipo:** una persona que dirige 8 agentes de Claude Code en paralelo con
  un orquestador propio.
- **Stack:** Godot con GDScript, cliente para PC y celular. Un vault de
  Obsidian de unas 2.800 notas (reglas, glosario, errores conocidos,
  decisiones) que los agentes consultan.
- **Tripo:** 550 modelos, cerca del 90% del 3D del juego. Hoy los genera por
  MCP.
- **Infraestructura:** Cloudflare Workers (API, login, comunicación), Durable
  Objects (estado del mundo), D1 y R2 (cuentas y datos) y S3 en Tokio para los
  datos del juego. Unos USD 5 por mes con una alfa cerrada de decenas de
  testers.
- **Pruebas:** bots de misiones, movimiento, enjambre de conexiones, cliente y
  login; las personas prueban la sensación de juego y la historia.
- **Desafíos que él mismo marca:** el diseño de niveles cuesta más que lo
  visual, la especificación se le escapa por el ritmo, y los tokens de IA son
  un riesgo de costo serio.

## De dónde salen los USD 5

- El plan pago de Cloudflare Workers cobra un mínimo de USD 5 por mes. Incluye
  10 millones de pedidos, y para Durable Objects 1 millón de pedidos y 400.000
  GB-s de duración por mes.
- Un Durable Object con WebSockets abiertos que está quieto no cobra duración
  si usa la API de hibernación. Los mensajes entrantes cuentan como pedidos,
  20 mensajes por pedido; los salientes no se cobran.
- No hay costo de tráfico de salida.

Con decenas de testers no se sale del mínimo. Cómo escala con miles de
jugadores no lo mostró.

## Qué conviene copiar en Runa

### 1. Probar Durable Objects para la web, sin tocar la terminal

`multijugador.md` descartó Durable Objects con un costo estimado de USD 15 a 55
por mes y recomendó un puente Bare en São Paulo. ProjectEden muestra que una
alfa con hibernación entra en los USD 5 del plan base.

- **Prueba:** una sala por mapa (ciudad, Coliseo) como un Durable Object con
  hibernación y un Worker como puerta. Solo presencia: quién está y dónde.
- **La terminal sigue P2P** sobre Hyperswarm, como hoy.
- **Esfuerzo:** medio día para la prueba de presencia. Si anda, cubre parte de
  la fase F1 (estimada en 10 a 16 días).
- **Costo:** USD 5 por mes fijos mientras sea una alfa.
- **Antes de decidir:** medir la latencia desde Argentina, porque
  `multijugador.md` marca que no hay región de Durable Objects en Sudamérica,
  y tener en cuenta que el cross-play con la terminal (F3b) no sale gratis con
  esta opción.

### 2. Modelos clave con imagen y multivista

Hoy `scripts/chapter-zero/tripo-assets.json` genera solo con texto y sin
referencias. ProjectEden saca sus mejores resultados así: boceto o imagen, 4
vistas con un modelo de imagen y Tripo H3.5 multivista.

- **Dónde:** los 7 guardianes de Babel y el Coloso.
- **Esfuerzo:** 1 día para sumar el paso al lado de `tripo-batch.js` y guardar
  el flujo como script reutilizable.
- **Costo:** H3.5 cuesta 30 créditos por modelo, rig y animación 40 más. El
  plan Pro de Tripo trae 3.000 créditos por USD 20 al mes.
- **Concurrencia:** Chapter Zero ya chocó con el límite del plan; el Pro
  permite 10 tareas a la vez.

### 3. Armas y objetos de la forja en hojas

Varias piezas en una sola referencia, una sola generación, y después se
separan. Sirve para el yelmo, las armas y los materiales de la forja: una
generación en lugar de tres o cuatro.

### 4. Un bot de enjambre para el multijugador

`multijugador.md` dice que la presencia solo se probó a mano. Un script que
levante N clientes contra el mismo tema y verifique que todos se ven cerraría
ese hueco. Esfuerzo: 1 a 2 días, sin costo.

### 5. Glosario y registro de decisiones para los agentes

Runa ya tiene mucho escrito en `docs/` y un `CLAUDE.md` que reparte el trabajo
entre Codex y Claude. Un índice corto de términos y decisiones evita que los
agentes repitan discusiones. Esfuerzo: medio día.

## Qué no aplica

- **Pasarse a Godot:** Runa vive en la terminal y en el navegador.
- **Cara como calco sobre un cuerpo sin cara:** en ASCII no se ve. Puede servir
  para los NPC de la página 2.5D, sin apuro.
- **8 agentes en paralelo:** el propio autor dice que el costo de tokens es su
  riesgo principal.

## Fuentes

- Charla en Speaker Deck: https://speakerdeck.com/kokushin/projecteden-tripo-meetup-20261217
- Precios de Cloudflare Workers: https://developers.cloudflare.com/workers/platform/pricing/
- Planes y créditos de Tripo: https://www.tripo3d.ai/product-doc/getting-started/pricing-credits
