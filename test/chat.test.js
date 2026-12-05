const { test } = require('brittle')
const chat = require('../lib/chat.js')
const { WORDS, ES, EN } = require('../lib/chat-words.js')

// Un reloj que la prueba mueve a mano.
function clock(start = 1000) {
  const time = { now: start }
  time.fn = () => time.now
  return time
}

test('clean deja texto plano de una linea y con tope', (t) => {
  t.is(chat.clean('  hola   mundo  '), 'hola mundo')
  t.is(chat.clean('uno\ndos\r\ntres\tcuatro'), 'uno dos tres cuatro', 'sin saltos ni tabs')
  t.is(chat.clean('a\u0000b\u0007c'), 'a b c', 'los controles quedan como espacio')
  t.is(chat.clean('ho\u200bla\u202e!'), 'hola!', 'lo invisible y el bidi se borran')
  t.is(
    chat.clean('<b>hola</b>'),
    '<b>hola</b>',
    'el html queda como texto: la pagina no lo interpreta'
  )
  t.is(chat.clean('cancio\u0301n'), 'canci\u00f3n', 'NFC')
  t.is(chat.clean('x\u0301\u0301\u0301\u0301\u0301'), 'x\u0301\u0301', 'sin pilas de marcas')
  t.is(chat.clean(''), '')
  t.is(chat.clean('   '), '')
  t.is(chat.clean(42), '', 'solo texto')
  t.is(chat.clean(null), '')
  t.is(chat.clean({ text: 'hola' }), '')
  t.is(chat.clean('x'.repeat(chat.CHAT_RAW_MAX + 1)), '', 'lo enorme ni se mira')
  const long = chat.clean('a'.repeat(500))
  t.is(long.length, chat.CHAT_MAX, 'se corta en el tope')
  const emoji = chat.clean('\u{1F600}'.repeat(200))
  t.is(Array.from(emoji).length, chat.CHAT_MAX, 'el tope cuenta caracteres, no unidades UTF-16')
  t.is(chat.CHAT_MAX, 140)
})

test('mask tapa las palabras de la lista y deja el resto', (t) => {
  t.is(chat.mask('hola que tal'), 'hola que tal')
  t.is(chat.mask('sos un pelotudo'), 'sos un ********')
  t.is(chat.mask('Sos un PELOTUDO!'), 'Sos un ********!', 'sin importar mayusculas')
  t.is(chat.mask('what the fuck'), 'what the ****')
  t.is(chat.mask('fucking hell'), '******* hell', 'con * tapa lo que empieza asi')
  t.is(chat.mask('fuuuuck'), '*******', 'letras repetidas')
  t.is(chat.mask('f.u.c.k'), '*******', 'con puntos en el medio')
  t.is(chat.mask('sh1t y b1tch'), '**** y *****', 'numeros por letras')
  t.is(chat.mask('$hit y @sshole'), '**** y *******', 'signos por letras')
  t.is(chat.mask('Que puto!'), 'Que ****!', 'el signo del final no es una letra')
  t.is(chat.mask('mierd\u00e1'), '******', 'con tilde')
  t.is(chat.mask('hijo de puta'), 'hijo de ****')
  t.is(chat.mask('disputa'), 'disputa', 'solo palabras enteras')
  t.is(chat.mask('Scunthorpe'), 'Scunthorpe', 'adentro de otra palabra no')
  t.is(chat.mask('fag'), '***')
  t.is(chat.mask('fagot'), 'fagot', 'sin * es la palabra justa')
  t.is(chat.mask('\u{1F600} fuck \u{1F600}'), '\u{1F600} **** \u{1F600}', 'con emojis al lado')
  t.is(chat.mask('pelotudo', ['otra']), 'pelotudo', 'otra lista')
  t.is(chat.mask('una otra', ['otra']), 'una ****')
  t.is(chat.mask('ok', []), 'ok', 'lista vacia')
})

test('la lista tiene castellano e ingles y se extiende sumando', (t) => {
  t.ok(ES.length > 5 && EN.length > 5)
  t.is(WORDS.length, ES.length + EN.length)
  t.ok(Object.isFrozen(WORDS))
  for (const word of WORDS) {
    t.ok(/^[a-z]+\*?$/.test(word), `${word}: minusculas sin tildes`)
    const sample = word.replace('*', '')
    t.is(chat.mask(sample), '*'.repeat(sample.length), `${word} se tapa`)
  }
})

test('Bucket deja una rafaga y recarga con el tiempo', (t) => {
  const bucket = new chat.Bucket({ burst: 2, everyMs: 1000, at: 0 })
  t.ok(bucket.take(0))
  t.ok(bucket.take(0))
  t.absent(bucket.take(0), 'la tercera seguida no')
  t.is(bucket.wait(0), 1000)
  t.absent(bucket.take(500))
  t.ok(bucket.take(1000), 'recargo una')
  t.absent(bucket.take(1000))
  t.ok(bucket.take(10000))
  t.ok(bucket.take(10000), 'no guarda mas que la rafaga')
  t.absent(bucket.take(10000))
  t.absent(bucket.take(5000), 'un reloj para atras no recarga')
})

test('send limpia, tapa y limita el ritmo propio', (t) => {
  const time = clock()
  const room = new chat.Chat({ now: time.fn })
  t.alike(room.send('me', 'Ana', '   '), { ok: false, reason: 'empty', text: '' })
  const first = room.send('me', 'Ana', 'hola  \n puto')
  t.ok(first.ok)
  t.is(first.text, 'hola ****')
  t.is(first.entry.self, true)
  for (let i = 1; i < chat.SEND_BURST; i++) t.ok(room.send('me', 'Ana', 'msg ' + i).ok)
  const over = room.send('me', 'Ana', 'otra')
  t.is(over.reason, 'rate', 'pasada la rafaga')
  t.ok(over.wait > 0 && over.wait <= chat.SEND_EVERY_MS)
  time.now += chat.SEND_EVERY_MS
  t.ok(room.send('me', 'Ana', 'ya').ok, 'recargo')
  t.is(room.log().length, chat.SEND_BURST + 1)
})

test('receive corta la inundacion de un peer sin tocar a los demas', (t) => {
  const time = clock()
  const room = new chat.Chat({ now: time.fn })
  let shown = 0
  for (let i = 0; i < 50; i++) if (room.receive('ana', 'Ana', { text: 'flood ' + i })) shown++
  t.is(shown, chat.RECEIVE_BURST, 'pasa la rafaga y nada mas')
  t.is(room.dropped, 50 - chat.RECEIVE_BURST)
  t.ok(room.receive('beto', 'Beto', { text: 'hola' }), 'otro peer tiene su propio cupo')
  time.now += chat.RECEIVE_EVERY_MS
  t.ok(room.receive('ana', 'Ana', { text: 'de nuevo' }), 'recarga con el tiempo')
  t.absent(room.receive('ana', 'Ana', { text: 'y otra' }))
})

test('receive no acepta basura y tapa lo que llega', (t) => {
  const room = new chat.Chat({ now: () => 0 })
  t.is(room.receive('', 'X', { text: 'hola' }), null, 'sin id')
  t.is(room.receive('ana', 'Ana', 'hola'), null, 'solo {text}')
  t.is(room.receive('ana', 'Ana', { text: 5 }), null)
  t.is(room.receive('ana', 'Ana', null), null)
  t.is(room.receive('ana', 'Ana', { text: '\u200b\u200b' }), null, 'vacio despues de limpiar')
  const line = room.receive('ana', 'Ana', { text: 'vos sos un boludo y un PELOTUDO', name: 'Rey' })
  t.is(line.text, 'vos sos un boludo y un ********')
  t.is(line.name, 'Ana', 'el nombre lo pone quien recibe, no el mensaje')
  t.is(line.from, 'ana')
  t.is(line.self, false)
})

test('silenciar oculta al peer, tambien lo de antes, y se puede deshacer', (t) => {
  const room = new chat.Chat({ now: () => 0 })
  room.receive('ana', 'Ana', { text: 'antes' })
  room.receive('beto', 'Beto', { text: 'hola' })
  t.ok(room.mute('ana'))
  t.ok(room.isMuted('ana'))
  t.is(room.receive('ana', 'Ana', { text: 'despues' }), null, 'lo nuevo no entra')
  t.alike(
    room.log().map((entry) => entry.text),
    ['hola'],
    'lo de antes tampoco se ve'
  )
  room.mute('ana', false)
  t.absent(room.isMuted('ana'))
  t.alike(
    room.log().map((entry) => entry.text),
    ['antes', 'hola'],
    'al volver a escucharlo reaparece lo guardado'
  )
  t.absent(room.mute(''), 'sin id no hace nada')
  room.forget('ana')
  t.absent(room.inbox.has('ana'), 'forget suelta el cupo')
})

test('el historial guarda los ultimos', (t) => {
  const time = clock()
  const room = new chat.Chat({ now: time.fn })
  for (let i = 0; i < chat.HISTORY + 10; i++) {
    time.now += chat.RECEIVE_EVERY_MS
    room.receive('ana', 'Ana', { text: 'n' + i })
  }
  const log = room.log()
  t.is(log.length, chat.HISTORY)
  t.is(log[log.length - 1].text, 'n' + (chat.HISTORY + 9))
  log[0].text = 'tocado'
  t.not(room.log()[0].text, 'tocado', 'log devuelve copias')
})
