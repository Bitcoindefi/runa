// El grupo (lib/party.js) en la pagina, sin DOM ni three.js: que se lee en el panel
// (tripo-grupo.js), en la ficha y en los botones. .mjs para que las pruebas lo
// carguen en Bare.
//
// Las reglas son del juego: cuanto cobra cada uno, si se lo puede contratar y por que
// no salen de Runa.partyModel(); quien va con el heroe y con quien se puede hablar
// de plata, de live().party y live().fight (tripo-estado.js). Aca solo se decide como
// se dice. L(en, es) elige el idioma y tr(texto) traduce lo que escribe el juego.

const title = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '')

// El oficio de cada uno (craft en lib/aventureros.js), por su arma.
const CRAFTS = {
  sword: ['Sword', 'Espada'],
  spear: ['Spear', 'Lanza'],
  bow: ['Bow', 'Arco'],
  hammer: ['Hammer', 'Martillo'],
  staff: ['Staff', 'Baculo']
}

/** El nombre de un oficio, o '' si no se conoce. */
export function craftName(L, craft) {
  const pair = Object.hasOwn(CRAFTS, craft) ? CRAFTS[craft] : null
  return pair ? L(pair[0], pair[1]) : ''
}

/** Las peleas que le quedan de contrato. */
export function fightsLeft(L, n) {
  if (n === 1) return L('1 fight left', 'le queda 1 pelea')
  return L(`${n} fights left`, `le quedan ${n} peleas`)
}

/** Los segundos entre golpe y golpe, con la coma o el punto de cada idioma. */
export function seconds(L, value) {
  return Number(value).toFixed(1).replace('.', L('.', ','))
}

/**
 * Con quien se puede contratar en este momento (live().party.hire), o null: sin nadie
 * al lado, con uno ya contratado, si esta peleando, o si U no lo abriria (una pelea, un
 * duelo, un desafio, otra pantalla). Desde la charla si: U la cierra y abre el grupo.
 */
export function hireHere(st) {
  const party = st && st.party
  if (!party || !party.hire || party.hire.busy || party.ally) return null
  if (st.title || st.naming || (st.overlay && st.overlay !== 'talk') || st.invite) return null
  if (st.duel || st.combat || st.fight) return null
  return party.hire
}

/** Si a ese NPC se le puede hablar de contratar: el posadero o el que esta al lado. */
export function offersHire(st, npc) {
  const hire = hireHere(st)
  if (!hire || !npc) return false
  return hire.id ? hire.id === npc.id : hire.name === npc.name
}

/**
 * El companero para la ficha, o null: en una pelea, con la vida que tiene ahi, o con
 * `shown`, la que se ve: baja cuando cae el golpe (pradera.js allyHp).
 * `beside` es false donde no entra (el Coliseo, las ruinas del Coloso).
 */
export function cardOf(st, shown = null) {
  const party = st && st.party
  if (!party || !party.ally) return null
  const { ally } = party
  const inFight = st.fight && st.fight.ally
  const now = inFight && inFight.id === ally.id ? inFight : ally
  const hp = typeof shown === 'number' ? shown : now.hp
  return {
    id: ally.id,
    name: ally.name,
    hp,
    maxhp: now.maxhp,
    left: ally.left,
    out: hp <= 0,
    beside: !!party.beside
  }
}

/** Lo que dice esa ficha: el texto de la barra, el de al lado y el completo. */
export function cardText(card, L) {
  const life = card.out ? L('out', 'fuera') : `${card.hp}/${card.maxhp}`
  const fights = L(
    card.left === 1 ? '1 fight' : `${card.left} fights`,
    card.left === 1 ? '1 pelea' : `${card.left} peleas`
  )
  const parts = [
    `${card.name}: ${L('HP', 'vida')} ${card.hp}/${card.maxhp}`,
    fightsLeft(L, card.left)
  ]
  if (card.out) parts.push(outText(L))
  if (!card.beside) parts.push(L('waits for you outside', 'te espera afuera'))
  return {
    bar: `${card.name} ${life}`,
    side: card.beside ? fights : L('waits outside', 'espera afuera'),
    full: parts.join(', ')
  }
}

/** Que hacer con uno que cayo. */
export function outText(L) {
  return L(
    'out of action until healed at the church or the tavern',
    'fuera de combate hasta curarse en la iglesia o en la taberna'
  )
}

// En una palabra, si se lo puede contratar: la razon entera va en el detalle.
function stateOf(row, model, L) {
  if (row.hired) return L('with you', 'va con vos')
  if (row.ok) return L('for hire', 'disponible')
  if (!row.here) return L('not here', 'no esta aca')
  if (model.ally) return L('one at a time', 'uno por vez')
  if (model.gold < row.price) return L('not enough gold', 'falta oro')
  return L('busy', 'ocupado')
}

function mateView(ally, L, tr) {
  return {
    id: ally.id,
    name: ally.name,
    role: title(tr(ally.role)),
    craft: craftName(L, ally.craft),
    level: `${L('Lv', 'Nv')} ${ally.level}`,
    life: `${L('HP', 'Vida')} ${ally.hp}/${ally.maxhp}`,
    share: ally.maxhp > 0 ? Math.max(0, Math.min(1, ally.hp / ally.maxhp)) : 0,
    left: title(fightsLeft(L, ally.left)),
    out: ally.out ? title(outText(L)) : ''
  }
}

function rowView(row, model, L, tr) {
  return {
    id: row.id,
    name: row.name,
    role: title(tr(row.role)),
    level: `${L('Lv', 'Nv')} ${row.level}`,
    weapon: title(tr(row.weapon)),
    blow: L(
      `${row.damage} damage every ${seconds(L, row.seconds)} s`,
      `${row.damage} de dano cada ${seconds(L, row.seconds)} s`
    ),
    reach: row.ranged ? L('ranged', 'de lejos') : L('melee', 'de cerca'),
    life: L(`${row.maxhp} HP`, `${row.maxhp} de vida`),
    price: L(`${row.price} gold`, `${row.price} de oro`),
    fights: L(`${row.fights} fights`, `${row.fights} peleas`),
    state: stateOf(row, model, L),
    ok: row.ok,
    hired: row.hired
  }
}

function detailView(row, L, tr) {
  return {
    name: row.name,
    lines: [
      L(
        `Level ${row.level}, ${row.maxhp} HP, defense ${row.defense}`,
        `Nivel ${row.level}, ${row.maxhp} de vida, defensa ${row.defense}`
      ),
      row.ranged
        ? L('Ranged: attacks from behind you', 'De lejos: ataca desde atras tuyo')
        : L('Melee: fights at your side', 'De cerca: pelea al lado tuyo'),
      L(
        `Paid up front for ${row.fights} finished fights; a retreat does not count`,
        `Se paga por adelantado por ${row.fights} peleas terminadas; una retirada no cuenta`
      )
    ],
    no: row.ok || row.hired ? '' : `${L('Not now', 'Ahora no')}: ${tr(row.reason)}`,
    yes: row.hired ? L('Already goes with you', 'Ya va con vos') : ''
  }
}

/**
 * Todo lo que se lee en el panel, de Runa.partyModel(). `hire` y `dismiss` son los dos
 * botones; con `confirm` en true, el proximo toque lo hace, y `warn` dice que se pierde.
 */
export function panelOf(model, L, tr) {
  const pick = model.rows[model.cursor] || model.rows[0]
  const { ally } = model
  const paying = model.confirm === 'hire:' + pick.id
  const leaving = !!ally && model.confirm === 'dismiss'
  let warn = ''
  if (paying) {
    warn = L(
      `${pick.name} asks ${pick.price} gold for ${pick.fights} fights. It does not come back.`,
      `${pick.name} pide ${pick.price} de oro por ${pick.fights} peleas. No se devuelve.`
    )
  } else if (leaving) {
    warn = L(
      `${ally.name} leaves and the gold you paid does not come back.`,
      `${ally.name} se va y el oro que pagaste no vuelve.`
    )
  }
  return {
    title: L('[ PARTY ]', '[ GRUPO ]'),
    gold: `${L('Gold', 'Oro')} ${model.gold}`,
    mate: ally ? mateView(ally, L, tr) : null,
    nobody: L(
      'Nobody goes with you. Adventurers can be hired at the tavern or face to face in the meadow, one at a time.',
      'No va nadie con vos. Se contrata en la taberna o cara a cara en la pradera, uno por vez.'
    ),
    cursor: model.rows.indexOf(pick),
    rows: model.rows.map((row) => rowView(row, model, L, tr)),
    detail: detailView(pick, L, tr),
    hire: {
      label: paying
        ? L(`Confirm: pay ${pick.price} gold`, `Confirmar: pagar ${pick.price} de oro`)
        : L(`Hire for ${pick.price} gold`, `Contratar por ${pick.price} de oro`),
      ok: pick.ok,
      confirm: paying
    },
    dismiss: ally
      ? {
          label: leaving
            ? L(`Confirm: ${ally.name} leaves`, `Confirmar: ${ally.name} se va`)
            : L(`Dismiss ${ally.name}`, `Despedir a ${ally.name}`),
          confirm: leaving
        }
      : null,
    warn
  }
}

/**
 * Lo ultimo que dijo el juego desde `before` (una copia del registro), o ''. El
 * registro guarda las ultimas 40 lineas: no alcanza con mirar si crecio.
 */
export function newLine(before, log) {
  if (!before || !log.length) return ''
  const same = before.length === log.length && before.every((line, i) => line === log[i])
  return same ? '' : String(log[log.length - 1])
}
