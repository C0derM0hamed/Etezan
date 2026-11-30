import type { Bindings } from './types'

const encoder = new TextEncoder()
const base64 = (value: string) => btoa(Array.from(encoder.encode(value), byte => String.fromCharCode(byte)).join(''))
const domain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i
const atom = "[a-z0-9!#$%&'*+/=?^_`{|}~-]+"
const localPart = new RegExp('^' + atom + '(?:\\.' + atom + ')*$', 'i')

function mailbox(value: string) {
  const [local, host, extra] = value.split('@')
  return value.length <= 254 && local.length <= 64 && localPart.test(local)
    && host !== undefined && domain.test(host) && extra === undefined && !/\s/.test(value)
}

function smtpConfig(env: Bindings) {
  const { SMTP_HOST: hostname, SMTP_PORT: port, SMTP_USERNAME: user, SMTP_PASSWORD: password, MAIL_FROM_ADDRESS: from } = env
  if (!hostname || hostname.length > 253 || !domain.test(hostname) || /\s/.test(hostname)
    || (port !== '465' && port !== '587') || !user || !password
    || encoder.encode(user + password).length > 340 || /[\x00-\x1f\x7f]/.test(user + password)
    || !from || !mailbox(from)) return
  return { hostname, port: Number(port), user, password, from }
}

export const smtpConfigured = (env: Bindings) => Boolean(smtpConfig(env))

export type SmtpSocket = Pick<Socket, 'opened' | 'closed' | 'readable' | 'writable' | 'close'> & {
  startTls(options?: TlsOptions): SmtpSocket
}
type Connect = (address: SocketAddress, options: SocketOptions) => SmtpSocket

function conversation(socket: SmtpSocket) {
  const reader = socket.readable.getReader()
  const writer = socket.writable.getWriter()
  const decoder = new TextDecoder()
  let pending = ''

  async function line() {
    let end = pending.indexOf('\r\n')
    while (end < 0) {
      if (pending.length > 512) throw Error('SMTP reply line too long')
      const chunk = await reader.read()
      if (chunk.done) throw Error('SMTP reply interrupted')
      if (chunk.value.byteLength > 32768) throw Error('SMTP reply too large')
      pending += decoder.decode(chunk.value, { stream: true })
      end = pending.indexOf('\r\n')
    }
    if (end > 510) throw Error('SMTP reply line too long')
    const result = pending.slice(0, end)
    pending = pending.slice(end + 2)
    return result
  }

  async function reply(...expected: number[]) {
    const lines: string[] = []
    let code: number | undefined
    for (let i = 0; i < 64; i++) {
      const match = /^([2-5][0-9]{2})(?:([ -])(.*))?$/.exec(await line())
      if (!match || (code !== undefined && Number(match[1]) !== code)) throw Error('Invalid SMTP reply')
      code = Number(match[1])
      lines.push(match[3] ?? '')
      if (match[2] !== '-') {
        if (!expected.includes(code)) throw Error('SMTP rejected command (' + code + ')')
        return lines
      }
    }
    throw Error('SMTP reply too long')
  }

  return {
    reply,
    async command(value: string, ...expected: number[]) {
      await writer.write(encoder.encode(value + '\r\n'))
      return reply(...expected)
    },
    releaseForTls() {
      if (pending.length) throw Error('Unexpected data before SMTP TLS upgrade')
      reader.releaseLock()
      writer.releaseLock()
    },
  }
}

export async function sendSmtp(env: Bindings, to: string, key: string, connect?: Connect, timeoutMs = 10000) {
  const config = smtpConfig(env)
  if (!config) throw Error('SMTP unconfigured')
  if (!mailbox(to)) throw Error('Invalid SMTP recipient')
  const { hostname, port, user, password, from } = config
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(key))
  const id = '<' + Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, '0')).join('') + '@' + from.split('@')[1] + '>'
  const open = connect ?? (await import('cloudflare:sockets')).connect
  let socket: SmtpSocket | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  async function submit() {
    socket = open({ hostname, port }, { secureTransport: port === 465 ? 'on' : 'starttls', allowHalfOpen: false })
    void socket.closed.catch(() => {})
    await socket.opened
    let smtp = conversation(socket)
    await smtp.reply(220)
    const ehlo = 'EHLO ' + from.split('@')[1]
    let capabilities = (await smtp.command(ehlo, 250)).slice(1)
    if (port === 587) {
      if (!capabilities.some(value => /^STARTTLS$/i.test(value))) throw Error('SMTP STARTTLS unavailable')
      await smtp.command('STARTTLS', 220)
      smtp.releaseForTls()
      socket = socket.startTls({ expectedServerHostname: hostname })
      void socket.closed.catch(() => {})
      await socket.opened
      smtp = conversation(socket)
      capabilities = (await smtp.command(ehlo, 250)).slice(1)
    }
    const auth = capabilities.flatMap(value => value.toUpperCase().match(/^AUTH[ =](.+)$/)?.[1].trim().split(/\s+/) ?? [])
    if (auth.includes('PLAIN')) {
      await smtp.command('AUTH PLAIN ' + base64('\0' + user + '\0' + password), 235)
    } else if (auth.includes('LOGIN')) {
      await smtp.command('AUTH LOGIN', 334)
      await smtp.command(base64(user), 334)
      await smtp.command(base64(password), 235)
    } else {
      throw Error('SMTP authentication unavailable')
    }
    await smtp.command('MAIL FROM:<' + from + '>', 250)
    await smtp.command('RCPT TO:<' + to + '>', 250, 251)
    await smtp.command('DATA', 354)
    const body = base64('حان وقت مراجعة خطتك في اتزان. افتح حسابك للاطلاع على التفاصيل.')
    await smtp.command([
      'From: ' + from, 'To: ' + to,
      'Subject: =?UTF-8?B?' + base64('تذكير من اتزان') + '?=',
      'Date: ' + new Date().toUTCString(), 'Message-ID: ' + id,
      'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64', '', ...(body.match(/.{1,76}/g) ?? []), '.',
    ].join('\r\n'), 250)
    return id
  }

  try {
    return await Promise.race([
      submit(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error('SMTP timed out')), timeoutMs) }),
    ])
  } finally {
    clearTimeout(timer)
    if (socket) void socket.close().catch(() => {})
  }
}
