# 👑 REINA ROJA - Documento de Mecánicas y Jugabilidad

## 1. Concepto Central
**Reina Roja** es un juego de estrategia y gestión donde el jugador debe construir y mantener un reino próspero. El núcleo del juego se basa en la **Hipótesis de la Reina Roja**: cada acción del jugador (impuestos, construcción, expansión) genera descontento y obliga a los ciudadanos a rebelarse. Estos rebeldes no desaparecen; fundan sus propios reinos enemigos que aprenden, evolucionan y se adaptan a las tácticas del jugador para hacerle frente.

## 2. Bucle de Jugabilidad (Core Loop)
1. **Gestión de Recursos:** Administrar comida, madera y oro.
2. **Gestión de Población:** Mantener alta la felicidad asignando trabajos y evitando el hambre.
3. **Contención de Rebeliones:** Lidiar con ciudadanos descontentos que abandonan el reino.
4. **Guerra de Información:** Usar el espionaje para robar tácticas enemigas y evitar que ellos roben las tuyas.
5. **Evolución y Diplomacia:** Adaptarse a las contramedidas de los rebeldes y decidir si aliarse o exterminarlos.

## 3. Economía y Gestión de Población
- **Recursos:**
  - **Comida:** Consumida por cada ciudadano en cada "tick". Si falta, la felicidad cae drásticamente.
  - **Madera:** Necesaria para la mayoría de las construcciones.
  - **Oro:** Necesario para reclutar ciudadanos, construir infraestructura avanzada (mercados/cuarteles) y financiar el espionaje.
- **Felicidad:** Aumenta si hay excedente de comida. Si un ciudadano llega a 0 de felicidad, se elimina del reino y se dispara una rebelión.
- **Trabajos:** Los ciudadanos pueden no tener trabajo o ser asignados a:
  - *Granjas:* Generan comida.
  - *Aserraderos:* Generan madera.
  - *Mercados:* Generan oro.
- **Construcciones (Edificios):** Granjas, Aserraderos, Mercados y Cuarteles. Cada construcción afecta el "Perfil Oculto" del jugador (ver sección 5).

## 4. Sistema de Rebelión
- Cuando un ciudadano se rebela, huye del reino y **funda su propio Reino Rebelde**.
- **Perfil Heredado:** El nuevo reino rebelde nace con una copia distorsionada (con un margen de error) del Perfil del Jugador en ese momento. Si el jugador era muy militarista, el rebelde nacerá con tendencias militaristas.
- **Relación Inicial:** Todos los reinos rebeldes nacen con una relación hostil (-30).
- **Mártires:** Si el jugador decide ejecutar al líder de un reino rebelde, este se convierte en mártir. La relación con ese reino baja a -100 permanentemente y el odio es eterno (no hay posibilidad de diplomacia).

## 5. El Perfil Oculto del Jugador (IA Base)
El juego registra silenciosamente el estilo de juego del jugador en 4 ejes:
- **Eco:** Aumenta al construir granjas, aserraderos y mercados.
- **Mil:** Aumenta al construir cuarteles.
- **Def:** Aumenta al construir defensas (futuro).
- **Exp:** Aumenta al construir cualquier edificio (expansión).

## 6. Inteligencia y Espionaje (Gestión de Información)
Los rebeldes no conocen las tácticas actuales del jugador a menos que lo espíen.
- **Presupuesto de Espionaje:** El jugador asigna un porcentaje de sus recursos a la agencia de inteligencia (afecta la probabilidad de éxito).
- **Entrenamiento:** Los espías requieren oro y tiempo para prepararse.
- **Infiltración:** 
  - Permite al jugador enviar espías a reinos rebeldes.
  - Si tienen éxito, la relación con el reino rebelde mejora lentamente.
  - **Aprendizaje:** El reino rebelde comienza a actualizar su Perfil de IA para igualar el Perfil actual del jugador (roban tus tácticas).
- **Contraespionaje:** Los rebeldes pueden evolucionar para tener redes de contraespías, reduciendo la probabilidad de éxito de tus infiltraciones.

## 7. La Evolución Reina Roja
- **Presión Evolutiva:** El juego evalúa constantemente si el jugador está abusando de una táctica (ej. tener demasiados cuarteles o un perfil "Mil" muy alto).
- Si el jugador es predecible, la **Presión Evolutiva** de los reinos rebeldes sube.
- Al superar un umbral, el reino rebelde desarrolla una **Contramedida** específica contra el jugador (ej. "Lanceros antimontados", "Red de contraespías", "Emboscadas de guerrilla").
- **Adaptación:** Los rebeldes se vuelven más difíciles de derrotar con la misma estrategia, obligando al jugador a cambiar de táctica constantemente.

## 8. Diplomacia y Alianzas Dinámicas
- Los rebeldes no son enemigos monolíticos. Su relación puede cambiar.
- **Comercio:** El jugador puede comerciar recursos con rebeldes para mejorar la relación.
- **Alianzas:** Si un reino rebelde enemigo (especialmente uno con Mártires) se vuelve muy poderoso, el juego permite proponer alianzas temporales a otros rebeldes moderados para luchar juntos.
- **Odio Eterno:** Los reinos liderados por Mártires nunca podrán ser aliados; solo pueden ser exterminados.
