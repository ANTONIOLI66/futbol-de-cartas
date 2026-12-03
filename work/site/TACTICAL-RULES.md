# Modo táctico — beta (versión 2: mazo único)

El modo clásico mantiene sus 13 casillas, su mano de 10 cartas y sus reglas. Las partidas previas sin campo `mode` se reanudan como clásicas. Las bases de datos no se reescriben al iniciar partidas.

## Campo y posiciones

11 casillas: `0 = Tiro A`, `1-9` duelos y `10 = Tiro B`. El balón empieza en la 5 (centro).

| Casilla | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|---|---|---|---|---|---|---|---|---|---|
| Atributo | Defensa | Físico | Pase | **Ritmo o Regate** | Centro (variable) | **Ritmo o Regate** | Pase | Físico | Defensa |

El tablero es **simétrico**: los dos equipos encuentran los mismos atributos a la misma distancia de la portería rival. En las casillas 4 y 6 **elige el atacante** (Ritmo o Regate) antes de revelar; el defensor usa el mismo atributo. Desborde vale con cualquiera de los dos.

Cada jugador tiene un rol `DEF`, `MED` o `DEL`. En las casillas de duelo recibe **+1 en su zona natural** (tercios 1-3, 4-6 y 7-9, invertidos para el rival). **Al disparar no hay bonus de zona.** Los porteros nunca tienen bonus.

Formación obligatoria: 4 DEF / 3 MED / 3 DEL. Los roles se editan en el editor y se proponen a partir de la posición principal de PES, nunca de las estadísticas. Si faltan roles se asignan provisionalmente por orden (4/3/3) solo en la copia del partido; si con eso la formación no es 4/3/3, el partido táctico no empieza y se pide corregirlo en el editor.

## Elección de tácticas

Antes del partido, cada equipo elige **3 tácticas distintas** de las 6. La CPU las elige según su plantilla (por ejemplo, Pared si tiene buenos pasadores, Presión alta o Fuera de juego si defiende peor). En el descanso se pueden cambiar (opcional, botón «Descanso · cambiar tácticas» antes de la primera jugada de la segunda parte); la CPU también puede cambiarlas según el marcador.

## Mazo único y mano

- Mazo = 10 jugadores + 3 tácticas, barajado.
- **Mano inicial de 5 cartas con al menos 3 jugadores.** Si no, se vuelve a barajar y repartir.
- **Al empezar cada turno** (duelo o disparo) cada equipo **roba 1 carta**. Al **jugar una táctica** se roba **1 carta más** al momento.
- **Máximo 6 cartas en mano.** Con 7 hay que descartar una a elección antes de jugar (la CPU descarta la de menor valor esperado).
- El jugador usado va al **descarte**. Cuando el mazo se agota, se baraja el descarte (solo contiene jugadores).
- La táctica usada, o descartada por el límite de mano, queda **gastada hasta el descanso**: no va al descarte ni vuelve al rebarajar.
- **Descanso:** las tácticas gastadas vuelven al mazo y se baraja. Si cambias tácticas, las retiradas salen de la mano, del mazo y de las gastadas; robas una carta por cada una que tuvieras en la mano, y las nuevas entran en el mazo barajado.
- **Regla de emergencia:** si al tener que jugar no hay ningún jugador en la mano, se revelan cartas del mazo hasta sacar uno; las tácticas reveladas vuelven al fondo del mazo. En la práctica casi nunca ocurre (0 veces en 20.000 partidos simulados).
- El portero siempre está disponible y no es una carta. En un disparo solo consume carta quien tira.

El contador «Tácticas: 2/3 esta parte» indica cuántas tácticas te quedan por gastar en la parte actual.

## Orden y efectos

El atacante revela jugador, táctica opcional y (en las casillas 4 y 6) atributo; el defensor responde después. Se permite revisar la elección antes de tirar; la respuesta de la CPU se recalcula si cambias de jugador, de táctica o de atributo. El ataque de la CPU queda fijado antes de que elijas tu defensa. Una táctica por equipo y jugada.

- Pared: +2 Pase, solo atacante en duelo de campo.
- Desborde: +2 Ritmo o Regate, solo atacante en duelo de campo.
- Presión alta: +2 al atributo actual, solo defensor en duelo de campo.
- Cobertura: si el defensor pierde, el avance rival baja 2 casillas (mínimo 1).
- Fuera de juego: si el defensor pierde y el rival alcanza la línea de tiro, el balón retrocede dos casillas. El ganador conserva el ataque, sin disparo todavía.
- Disparo colocado: **+1** Tiro, solo quien dispara.

Duelo: valor + zona + táctica + d6. Disparo: tiro + táctica + d6 contra un atributo aleatorio del portero + d6. Gol si el tiro es mayor; si el portero gana por 3 o más, ataca el rival. El balón vuelve al centro.

## IA

La CPU solo ve su propia mano. Al atacar estima las respuestas posibles con la plantilla pública del rival (no con su mano); al defender conoce el ataque y su táctica. Usa probabilidades exactas de 2d6.

- **Precio de gastar una táctica:** depende de cuántas le quedan esta parte y de los turnos que faltan para el descanso o el final. Es caro al principio de cada parte y casi gratis en los últimos turnos (lo que no se usa, se pierde).
- **Fuera de juego y Cobertura** solo se usan si, con los dados, el rival puede llegar a la línea de tiro; su valor se calcula con todas las tiradas posibles.
- Elige el atributo en las casillas 4 y 6, sus 3 tácticas antes del partido y en el descanso, y qué carta descartar.

## Guardado

El estado táctico se guarda con `version: 2`. Una partida táctica guardada con la versión anterior no se puede continuar: el juego avisa, borra ese guardado y ofrece empezar una nueva. Las partidas clásicas no cambian. Recargar no vuelve a robar ni a tirar un duelo resuelto.

## Validación y equilibrio

`npm test` incluye `check-tactical-deck` (reglas puras: integridad del mazo, mano inicial válida, límite de mano, tácticas gastadas y recuperadas, cambio en el descanso, regla de emergencia, tablero simétrico, disparos) y `check-tactical` (navegador, móvil y escritorio).

`npm run sim -- 20000` (o `node tools/sim-tactical.cjs 20000 --seed=1`) simula partidos CPU contra CPU con las bases de `datos/` y muestra goles, tiros, conversión, tácticas por equipo y parte, descartes y veces sin jugador. Objetivos: 2-2,5 goles por partido, 50-55 % de conversión, ≤3 tácticas por equipo y parte y casi nunca sin jugador.

Frente a un portero de valor 7, un tiro de base 7 marca el 41,7 % de las veces; con Disparo colocado (+1), el 58,3 %. Los resultados de la simulación dependen de las plantillas y de la IA; conviene confirmarlos con partidas reales.
