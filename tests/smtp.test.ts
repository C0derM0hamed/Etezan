import { expect, it } from 'vitest'
import { sendSmtp, smtpConfigured, type SmtpSocket } from '../server/smtp'
import type { Bindings } from '../server/types'

const env = {
  SMTP_HOST: 'smtp.example.test', SMTP_PORT: '465',
  SMTP_USERNAME: 'fake-user', SMTP_PASSWORD: 'fake-pass', MAIL_FROM_ADDRESS: 'sender@example.test',
} as Bindings
const recipient = 'owner@example.test'

function endpoint(greeting: string, responses: string[]) {
  const commands: string[] = []
  let incoming: ReadableStreamDefaultController<Uint8Array>
  let closed = false
  const encoder = new TextEncoder()
  const push = (reply: string) => {
    if (!reply) return
    incoming.enqueue(encoder.encode(reply.slice(0, 2)))
    incoming.enqueue(encoder.encode(reply.slice(2)))
  }
  const socket: SmtpSocket = {
    opened: Promise.resolve({}),
    closed: Promise.resolve(),
    readable: new ReadableStream<Uint8Array>({start(controller) { incoming = controller; push(greeting) }}),
    writable: new WritableStream<Uint8Array>({write(chunk) {
      commands.push(new TextDecoder().decode(chunk))
      push(responses.shift() ?? '')
    }}),
    async close() { closed = true },
    startTls() { throw Error('Unexpected TLS upgrade') },
  }
  return { socket, commands, get closed() { return closed } }
}

it('submits a private reminder over implicit TLS after advertised authentication', async () => {
  const server = endpoint('220 ready\r\n', ['250-server\r\n250 AUTH PLAIN LOGIN\r\n',
    '235 ok\r\n', '250 ok\r\n', '251 forwarded\r\n', '354 go\r\n', '250 accepted\r\n'])
  const id = await sendSmtp(env, recipient, 'private outbox identifier', (address, options) => {
    expect(address).toEqual({hostname: 'smtp.example.test', port: 465})
    expect(options.secureTransport).toBe('on')
    return server.socket
  })
  expect(server.commands.slice(0, 5)).toEqual([
    'EHLO example.test\r\n', 'AUTH PLAIN ' + btoa('\0fake-user\0fake-pass') + '\r\n',
    'MAIL FROM:<sender@example.test>\r\n', 'RCPT TO:<owner@example.test>\r\n', 'DATA\r\n',
  ])
  expect(server.commands[5]).toContain('Message-ID: ' + id)
  expect(server.commands[5]).not.toContain('private outbox identifier')
  expect(server.commands[5]).toMatch(/\r\n\.\r\n$/)
  expect(server.closed).toBe(true)
})

it('requires STARTTLS and uses only the renewed EHLO capabilities to authenticate', async () => {
  const initial = endpoint('220 ready\r\n', ['250-server\r\n250-AUTH PLAIN\r\n250 STARTTLS\r\n', '220 upgrade\r\n'])
  const secure = endpoint('', ['250-server\r\n250 AUTH LOGIN\r\n', '334 username\r\n', '334 password\r\n',
    '235 ok\r\n', '250 ok\r\n', '250 ok\r\n', '354 go\r\n', '554 rejected\r\n'])
  initial.socket.startTls = options => {
    expect(options?.expectedServerHostname).toBe(env.SMTP_HOST)
    expect(initial.socket.readable.locked || initial.socket.writable.locked).toBe(false)
    return secure.socket
  }
  await expect(sendSmtp({...env, SMTP_PORT:'587'}, recipient, 'key', (_, options) => {
    expect(options.secureTransport).toBe('starttls')
    return initial.socket
  })).rejects.toThrow('554')
  expect(initial.commands).toEqual(['EHLO example.test\r\n', 'STARTTLS\r\n'])
  expect(secure.commands.slice(0, 4)).toEqual(['EHLO example.test\r\n', 'AUTH LOGIN\r\n',
    btoa('fake-user')+'\r\n', btoa('fake-pass')+'\r\n'])
  expect(secure.closed).toBe(true)
})

it('closes on missing STARTTLS, malformed or oversized replies, and stalled reads', async () => {
  for (const reply of ['250-server\r\n250 AUTH PLAIN\r\n', '250-server\r\n220 STARTTLS\r\n',
    '250 '+ 'x'.repeat(600) + '\r\n', '']) {
    const server = endpoint('220 ready\r\n', [reply])
    await expect(sendSmtp({...env,SMTP_PORT:'587'}, recipient, 'key', () => server.socket, 100)).rejects.toThrow(/SMTP/)
    expect(server.commands).toEqual(['EHLO example.test\r\n'])
    expect(server.closed).toBe(true)
  }
})

it('rejects unsupported ports and malformed addresses before opening the socket', async () => {
  expect(smtpConfigured({...env,SMTP_PORT:'25'})).toBe(false)
  expect(smtpConfigured({...env,MAIL_FROM_ADDRESS:'Sender <sender@example.test>'})).toBe(false)
  await expect(sendSmtp(env, recipient + '\r\nRCPT TO:<bad@example.test>', 'key', () => {
    throw Error('Unexpected connection')
  })).rejects.toThrow('Invalid SMTP recipient')
})
