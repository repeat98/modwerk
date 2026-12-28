// SPDX-License-Identifier: GPL-3.0-or-later
// A fresh key for each listener. Only a challenge response goes over the socket.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { chmodSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const privateDir = () => join(homedir(), '.modwerk-bridge')
export function keyPath(address, dir = privateDir()) {
  const name = /^\d+$/.test(address) ? 'tcp:' + Number(address) : resolve(address)
  return join(dir, createHash('sha256').update(name).digest('hex') + '.key')
}
function checkPrivate(path, folder) {
  const stat = lstatSync(path)
  if (!(folder ? stat.isDirectory() : stat.isFile()) ||
      (process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) throw new Error('Bridge credentials must be private to this user.')
}
export function readKey(address) {
  const dir = process.env.MODWERK_BRIDGE_DIR || privateDir(), path = keyPath(address, dir)
  try {
    checkPrivate(dir, true)
    checkPrivate(path, false)
    const key = readFileSync(path, 'utf8')
    if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('Invalid bridge key.')
    return key
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return null // ot_emu has no bridge or key
  }
}
export function publishKey(address, key) {
  mkdirSync(privateDir(), { recursive: true, mode: 0o700 })
  checkPrivate(privateDir(), true)
  const path = keyPath(address), next = path + '.' + randomBytes(12).toString('hex')
  writeFileSync(next, key, { flag: 'wx', mode: 0o600 })
  renameSync(next, path)
  return () => {
    try { if (readFileSync(path, 'utf8') === key) unlinkSync(path) } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
}
export const proof = (key, nonce) => createHmac('sha256', key).update(nonce).digest('hex')
export function protect(server, address, accept, busy = () => false) {
  const key = randomBytes(32).toString('hex')
  server.once('listening', () => {
    try {
      const endpoint = server.address()
      if (typeof endpoint === 'string') chmodSync(endpoint, 0o600)
      const forget = publishKey(typeof endpoint === 'string' ? address : String(endpoint.port), key)
      server.once('close', forget)
    } catch (error) { server.close(); server.emit('error', error) }
  })
  server.on('connection', socket => {
    if (busy()) { socket.end('err another client is using the bridge\n'); return }
    const nonce = randomBytes(32).toString('hex')
    const timer = setTimeout(() => socket.destroy(), 3000)
    socket.once('close', () => clearTimeout(timer)).on('error', () => {})
    socket.setEncoding('utf8')
    socket.write('challenge ' + nonce + '\n')
    let input = ''
    function authenticate(data) {
      input += data
      if (input.length < 70 && !input.includes('\n')) return
      socket.off('data', authenticate)
      clearTimeout(timer)
      if (!/^auth [0-9a-f]{64}\n$/.test(input) || !timingSafeEqual(Buffer.from(input.slice(5, 69)), Buffer.from(proof(key, nonce)))) {
        socket.end('err bridge authentication required\n')
        return
      }
      if (busy()) { socket.end('err another client is using the bridge\n'); return }
      socket.write('ok\n')
      accept(socket)
    }
    socket.on('data', authenticate)
  })
  return server
}
