import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

/**
 * 管理员密码使用 Node 内置 scrypt 加盐哈希，格式：scrypt$<salt>$<hash>（base64url）。
 * 不引入额外依赖，数据库只保存哈希值。
 */

const SCHEME = 'scrypt'
const SALT_BYTES = 16
const KEY_BYTES = 64

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_BYTES, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES)
  const hash = await derive(password, salt)
  return `${SCHEME}$${salt.toString('base64url')}$${hash.toString('base64url')}`
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false

  const [scheme, salt, hash] = stored.split('$')
  if (scheme !== SCHEME || !salt || !hash) return false

  let expected: Buffer
  try {
    expected = Buffer.from(hash, 'base64url')
  } catch {
    return false
  }

  if (expected.length !== KEY_BYTES) return false

  const actual = await derive(password, Buffer.from(salt, 'base64url'))
  return timingSafeEqual(actual, expected)
}
