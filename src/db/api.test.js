import { describe, expect, it, vi } from 'vitest'

vi.mock('@libsql/client/http', async () => {
  const actual = await vi.importActual('@libsql/client')
  return { createClient: actual.createClient }
})

import { handler } from '../../netlify/functions/api.mjs'

describe('Turso API authentication and data access', () => {
  it('requires an admin session and serves database actions after login', async () => {
    process.env.TURSO_DATABASE_URL = 'file::memory:'
    process.env.TURSO_AUTH_TOKEN = 'local-test-token'
    process.env.ADMIN_USERNAME = 'admin-test'
    process.env.ADMIN_PASSWORD = 'password-test'
    process.env.SESSION_SECRET = 'test-session-secret-with-at-least-32-characters'

    const makeEvent = (method, body, cookie = '') => ({
      httpMethod: method,
      path: '/api',
      headers: {
        host: 'localhost:8888',
        origin: 'http://localhost:8888',
        cookie,
      },
      queryStringParameters: method === 'GET' ? { action: body } : {},
      body: method === 'POST' ? JSON.stringify(body) : null,
    })

    const denied = await handler(makeEvent('POST', { action: 'users' }))
    expect(denied.statusCode).toBe(401)

    const wrongOriginEvent = makeEvent('POST', { action: 'users' })
    wrongOriginEvent.headers.origin = 'https://attacker.example'
    expect((await handler(wrongOriginEvent)).statusCode).toBe(403)

    const invalidLogin = await handler(makeEvent('POST', {
      action: 'login',
      username: 'admin-test',
      password: 'wrong-password',
    }))
    expect(invalidLogin.statusCode).toBe(401)

    const loginResponse = await handler(makeEvent('POST', {
      action: 'login',
      username: 'admin-test',
      password: 'password-test',
    }))
    expect(loginResponse.statusCode).toBe(200)
    const sessionCookie = loginResponse.headers['Set-Cookie'].split(';')[0]

    const usersResponse = await handler(makeEvent('POST', { action: 'users' }, sessionCookie))
    expect(usersResponse.statusCode).toBe(200)
    expect(JSON.parse(usersResponse.body).result).toHaveLength(6)

    const addResponse = await handler(makeEvent('POST', {
      action: 'addUser',
      nama: 'Test Support',
      noHp: '',
      role: 'support',
      wilayahId: null,
      aktif: 1,
    }, sessionCookie))
    expect(addResponse.statusCode).toBe(200)

    const importResponse = await handler(makeEvent('POST', {
      action: 'importRS',
      rows: [{
        nama: 'RS Turso Test',
        iprs: 'IPRSTEST',
        grup: 'kuning',
        wilayah: 'Wilayah Test',
        aktif: 1,
      }],
    }, sessionCookie))
    expect(importResponse.statusCode).toBe(200)
    expect(JSON.parse(importResponse.body).result).toEqual({ added: 1, updated: 0 })

    const backupResponse = await handler(makeEvent('POST', { action: 'backupExport' }, sessionCookie))
    expect(JSON.parse(backupResponse.body).result.tables.user).toHaveLength(7)
    const restoreResponse = await handler(makeEvent('POST', {
      action: 'backupImport',
      data: JSON.parse(backupResponse.body).result,
    }, sessionCookie))
    expect(restoreResponse.statusCode).toBe(200)

    const sessionResponse = await handler(makeEvent('GET', 'session', sessionCookie))
    expect(JSON.parse(sessionResponse.body).authenticated).toBe(true)
  })
})
