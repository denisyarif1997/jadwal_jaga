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

    process.env.TURSO_AUTH_TOKEN = ''
    const missingTokenLogin = await handler(makeEvent('POST', {
      action: 'login',
      username: 'admin-test',
      password: 'password-test',
    }))
    expect(missingTokenLogin.statusCode).toBe(503)
    expect(JSON.parse(missingTokenLogin.body).error).toContain('TURSO_AUTH_TOKEN')
    process.env.TURSO_AUTH_TOKEN = 'local-test-token'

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
    expect(JSON.parse(usersResponse.body).result.every((user) => user.role === 'support')).toBe(true)

    const addResponse = await handler(makeEvent('POST', {
      action: 'addUser',
      nama: 'Test Support',
      noHp: '',
      wilayahId: null,
      aktif: 1,
    }, sessionCookie))
    expect(addResponse.statusCode).toBe(200)

    const secondUserResponse = await handler(makeEvent('POST', {
      action: 'addUser',
      nama: 'Petugas Kedua',
      noHp: '',
      wilayahId: null,
      aktif: 1,
    }, sessionCookie))
    expect(secondUserResponse.statusCode).toBe(200)
    const roleUsersResponse = await handler(makeEvent('POST', { action: 'users' }, sessionCookie))
    const roleUsers = JSON.parse(roleUsersResponse.body).result
    const dispatcher = roleUsers.find((user) => user.nama === 'Test Support')
    const resolver = roleUsers.find((user) => user.nama === 'Petugas Kedua')
    expect(roleUsers.every((user) => user.role === 'support')).toBe(true)
    const activeSupportResponse = await handler(makeEvent('POST', { action: 'activeSupport' }, sessionCookie))
    expect(JSON.parse(activeSupportResponse.body).result).toHaveLength(8)

    const jabatanResponse = await handler(makeEvent('POST', {
      action: 'addJabatan',
      nama: 'Koordinator',
    }, sessionCookie))
    expect(jabatanResponse.statusCode).toBe(200)
    const jabatanRows = await handler(makeEvent('POST', { action: 'jabatan' }, sessionCookie))
    expect(JSON.parse(jabatanRows.body).result).toHaveLength(1)

    const invalidEmailResponse = await handler(makeEvent('POST', {
      action: 'addLoginAccount',
      nama: 'Email Tidak Valid',
      username: 'support-baru',
      password: 'password-baru-123',
      jabatanId: 1,
      aktif: 1,
    }, sessionCookie))
    expect(invalidEmailResponse.statusCode).toBe(400)
    expect(JSON.parse(invalidEmailResponse.body).error).toBe('Email tidak valid')

    const createAccountResponse = await handler(makeEvent('POST', {
      action: 'addLoginAccount',
      nama: 'Support Baru',
      username: 'support-baru@example.com',
      password: 'password-baru-123',
      jabatanId: 1,
      aktif: 1,
    }, sessionCookie))
    expect(createAccountResponse.statusCode).toBe(200)
    const accountListResponse = await handler(makeEvent('POST', { action: 'loginAccounts' }, sessionCookie))
    const accountRows = JSON.parse(accountListResponse.body).result
    expect(accountRows[0]).toMatchObject({ nama: 'Support Baru', username: 'support-baru@example.com', jabatan_nama: 'Koordinator' })
    expect(accountRows[0]).not.toHaveProperty('password_hash')

    const mapAccountResponse = await handler(makeEvent('POST', {
      action: 'updateUser',
      id: dispatcher.id,
      nama: dispatcher.nama,
      noHp: dispatcher.no_hp,
      wilayahId: dispatcher.wilayah_id,
      loginAccountId: accountRows[0].id,
      aktif: dispatcher.aktif,
    }, sessionCookie))
    expect(mapAccountResponse.statusCode).toBe(200)
    const mappedUsersResponse = await handler(makeEvent('POST', { action: 'users' }, sessionCookie))
    const mappedUsers = JSON.parse(mappedUsersResponse.body).result
    expect(mappedUsers.find((user) => user.id === dispatcher.id)).toMatchObject({
      login_account_id: accountRows[0].id,
      login_account_nama: 'Support Baru',
      login_account_username: 'support-baru@example.com',
    })

    const duplicateMappingResponse = await handler(makeEvent('POST', {
      action: 'updateUser',
      id: resolver.id,
      nama: resolver.nama,
      noHp: resolver.no_hp,
      wilayahId: resolver.wilayah_id,
      loginAccountId: accountRows[0].id,
      aktif: resolver.aktif,
    }, sessionCookie))
    expect(duplicateMappingResponse.statusCode).toBe(400)
    expect(JSON.parse(duplicateMappingResponse.body).error).toContain('sudah dipetakan')

    const accountLoginResponse = await handler(makeEvent('POST', {
      action: 'login',
      username: 'SUPPORT-BARU@EXAMPLE.COM',
      password: 'password-baru-123',
    }))
    expect(accountLoginResponse.statusCode).toBe(200)
    const accountCookie = accountLoginResponse.headers['Set-Cookie'].split(';')[0]
    const accountSession = await handler(makeEvent('GET', 'session', accountCookie))
    expect(JSON.parse(accountSession.body).authenticated).toBe(true)
    const accountUsersResponse = await handler(makeEvent('POST', { action: 'users' }, accountCookie))
    expect(accountUsersResponse.statusCode).toBe(200)

    const disableAccountResponse = await handler(makeEvent('POST', {
      action: 'updateLoginAccount',
      id: accountRows[0].id,
      nama: 'Support Baru',
      username: 'support-baru@example.com',
      password: '',
      jabatanId: 1,
      aktif: 0,
    }, sessionCookie))
    expect(disableAccountResponse.statusCode).toBe(200)
    const disabledSession = await handler(makeEvent('GET', 'session', accountCookie))
    expect(JSON.parse(disabledSession.body).authenticated).toBe(false)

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

    const addBookmarkResponse = await handler(makeEvent('POST', {
      action: 'addBookmark',
      nama: 'SIMRS Pusat',
      url: 'https://simrs.example.com',
      deskripsi: 'Portal monitoring SIMRS',
    }, sessionCookie))
    expect(addBookmarkResponse.statusCode).toBe(200)

    const invalidBookmarkResponse = await handler(makeEvent('POST', {
      action: 'addBookmark',
      nama: 'Bad Link',
      url: 'javascript:alert(1)',
      deskripsi: '',
    }, sessionCookie))
    expect(invalidBookmarkResponse.statusCode).toBe(400)

    const bookmarksResponse = await handler(makeEvent('POST', { action: 'bookmarks' }, sessionCookie))
    const bookmarkRows = JSON.parse(bookmarksResponse.body).result
    expect(bookmarkRows).toHaveLength(1)
    expect(bookmarkRows[0]).toMatchObject({
      nama: 'SIMRS Pusat',
      url: 'https://simrs.example.com',
      deskripsi: 'Portal monitoring SIMRS',
    })

    const updateBookmarkResponse = await handler(makeEvent('POST', {
      action: 'updateBookmark',
      id: bookmarkRows[0].id,
      nama: 'SIMRS Update',
      url: '192.168.1.10:8080',
      deskripsi: 'IP lokal SIMRS',
    }, sessionCookie))
    expect(updateBookmarkResponse.statusCode).toBe(200)

    const addKendalaResponse = await handler(makeEvent('POST', {
      action: 'addKendalaRS',
      rumah_sakit_id: 1,
      no_ticket: 'INC-2026-001',
      judul: 'Koneksi SIMRS terputus',
      deskripsi: 'Sudah koordinasi dengan tim jaringan',
      status: 'diproses',
      prioritas: 'tinggi',
      tanggal_tindak_lanjut: '2026-12-10',
      pinned: true,
    }, sessionCookie))
    expect(addKendalaResponse.statusCode).toBe(200)

    const invalidKendalaResponse = await handler(makeEvent('POST', {
      action: 'addKendalaRS',
      rumah_sakit_id: 1,
      no_ticket: '',
      judul: 'Kendala dengan tanggal tidak valid',
      tanggal_tindak_lanjut: '2026-02-30',
    }, sessionCookie))
    expect(invalidKendalaResponse.statusCode).toBe(400)

    const kendalaResponse = await handler(makeEvent('POST', { action: 'kendalaRS' }, sessionCookie))
    const kendalaRows = JSON.parse(kendalaResponse.body).result
    expect(kendalaRows).toHaveLength(1)
    expect(kendalaRows[0]).toMatchObject({
      no_ticket: 'INC-2026-001',
      judul: 'Koneksi SIMRS terputus',
      status: 'diproses',
      prioritas: 'tinggi',
      pinned: 1,
      rs_nama: 'RS Harapan Bunda',
    })

    const updateKendalaResponse = await handler(makeEvent('POST', {
      action: 'updateKendalaRS',
      id: kendalaRows[0].id,
      rumah_sakit_id: kendalaRows[0].rumah_sakit_id,
      no_ticket: 'INC-2026-001',
      judul: 'Koneksi SIMRS dipantau',
      deskripsi: 'Menunggu konfirmasi rumah sakit',
      status: 'selesai',
      prioritas: 'sedang',
      tanggal_tindak_lanjut: '',
      pinned: false,
    }, sessionCookie))
    expect(updateKendalaResponse.statusCode).toBe(200)

    const updatedKendalaResponse = await handler(makeEvent('POST', { action: 'kendalaRS' }, sessionCookie))
    expect(JSON.parse(updatedKendalaResponse.body).result[0]).toMatchObject({
      no_ticket: 'INC-2026-001',
      judul: 'Koneksi SIMRS dipantau',
      status: 'selesai',
      pinned: 0,
    })

    const duplicateRoleV2Response = await handler(makeEvent('POST', {
      action: 'saveBatchV2',
      batchId: 'batch-v2-duplicate-test',
      tanggal: '2026-12-01',
      hasil: [{
        rumah_sakit_id: 1,
        dispatcher_id: dispatcher.id,
        resolver_id: dispatcher.id,
        shift_id: 1,
      }],
    }, sessionCookie))
    expect(duplicateRoleV2Response.statusCode).toBe(400)

    const overlappingRoleV2Response = await handler(makeEvent('POST', {
      action: 'saveBatchV2',
      batchId: 'batch-v2-overlap-test',
      tanggal: '2026-12-01',
      hasil: [
        { rumah_sakit_id: 1, dispatcher_id: dispatcher.id, resolver_id: resolver.id, shift_id: 1 },
        { rumah_sakit_id: 2, dispatcher_id: resolver.id, resolver_id: dispatcher.id, shift_id: 1 },
      ],
    }, sessionCookie))
    expect(overlappingRoleV2Response.statusCode).toBe(400)

    const saveBatchV2Response = await handler(makeEvent('POST', {
      action: 'saveBatchV2',
      batchId: 'batch-v2-test',
      tanggal: '2026-12-01',
      hasil: [{
        rumah_sakit_id: 1,
        dispatcher_id: dispatcher.id,
        resolver_id: resolver.id,
        shift_id: 1,
      }],
    }, sessionCookie))
    expect(saveBatchV2Response.statusCode).toBe(200)
    const existingDateV2Response = await handler(makeEvent('POST', {
      action: 'existingDateV2',
      tanggal: '2026-12-01',
    }, sessionCookie))
    expect(JSON.parse(existingDateV2Response.body).result).toHaveLength(1)

    const backupResponse = await handler(makeEvent('POST', { action: 'backupExport' }, sessionCookie))
    const backup = JSON.parse(backupResponse.body).result
    expect(backup.version).toBe(4)
    expect(backup.tables.user).toHaveLength(8)
    expect(backup.tables.user.find((user) => user.id === dispatcher.id).login_account_id).toBe(accountRows[0].id)
    expect(backup.tables.jadwal_jaga_v2).toHaveLength(1)
    expect(backup.tables.akun_login).toHaveLength(1)
    expect(backup.tables.jabatan).toHaveLength(1)
    expect(backup.tables.bookmark).toHaveLength(1)
    expect(backup.tables.kendala_rs).toHaveLength(1)

    const deleteBookmarkResponse = await handler(makeEvent('POST', {
      action: 'deleteBookmark',
      id: bookmarkRows[0].id,
    }, sessionCookie))
    expect(deleteBookmarkResponse.statusCode).toBe(200)
    const deleteKendalaResponse = await handler(makeEvent('POST', {
      action: 'deleteKendalaRS',
      id: kendalaRows[0].id,
    }, sessionCookie))
    expect(deleteKendalaResponse.statusCode).toBe(200)
    const afterDeleteBookmarks = await handler(makeEvent('POST', { action: 'bookmarks' }, sessionCookie))
    expect(JSON.parse(afterDeleteBookmarks.body).result).toHaveLength(0)
    const afterDeleteKendala = await handler(makeEvent('POST', { action: 'kendalaRS' }, sessionCookie))
    expect(JSON.parse(afterDeleteKendala.body).result).toHaveLength(0)

    const restoreResponse = await handler(makeEvent('POST', {
      action: 'backupImport',
      data: backup,
    }, sessionCookie))
    expect(restoreResponse.statusCode).toBe(200)
    const restoredBookmarks = await handler(makeEvent('POST', { action: 'bookmarks' }, sessionCookie))
    expect(JSON.parse(restoredBookmarks.body).result).toHaveLength(1)
    const restoredKendala = await handler(makeEvent('POST', { action: 'kendalaRS' }, sessionCookie))
    expect(JSON.parse(restoredKendala.body).result[0]).toMatchObject({
      no_ticket: 'INC-2026-001',
      judul: 'Koneksi SIMRS dipantau',
      status: 'selesai',
    })
    const restoredAccounts = await handler(makeEvent('POST', { action: 'loginAccounts' }, sessionCookie))
    expect(JSON.parse(restoredAccounts.body).result).toHaveLength(1)
    const restoredUsers = await handler(makeEvent('POST', { action: 'users' }, sessionCookie))
    expect(JSON.parse(restoredUsers.body).result.find((user) => user.id === dispatcher.id).login_account_id).toBe(accountRows[0].id)
    const restoredV2 = await handler(makeEvent('POST', {
      action: 'existingDateV2',
      tanggal: '2026-12-01',
    }, sessionCookie))
    expect(JSON.parse(restoredV2.body).result).toHaveLength(1)
    const legacyRestore = await handler(makeEvent('POST', {
      action: 'backupImport',
      data: {
        version: 1,
        tables: {
          wilayah: backup.tables.wilayah,
          user: backup.tables.user.map((user) => {
            const legacyUser = { ...user, role: user.id === dispatcher.id ? 'admin' : 'support' }
            delete legacyUser.jenis_support
            return legacyUser
          }),
          rumah_sakit: backup.tables.rumah_sakit,
          nama_support_jaga: backup.tables.nama_support_jaga,
        },
      },
    }, sessionCookie))
    expect(legacyRestore.statusCode).toBe(200)
    const legacyKendala = await handler(makeEvent('POST', { action: 'kendalaRS' }, sessionCookie))
    expect(JSON.parse(legacyKendala.body).result).toHaveLength(0)
    const restoredLegacyUsers = await handler(makeEvent('POST', { action: 'users' }, sessionCookie))
    expect(JSON.parse(restoredLegacyUsers.body).result.every((user) => user.role === 'support')).toBe(true)
    const preservedAccounts = await handler(makeEvent('POST', { action: 'loginAccounts' }, sessionCookie))
    expect(JSON.parse(preservedAccounts.body).result).toHaveLength(1)

    const deleteMappedAccountResponse = await handler(makeEvent('POST', {
      action: 'deleteLoginAccount',
      id: accountRows[0].id,
    }, sessionCookie))
    expect(deleteMappedAccountResponse.statusCode).toBe(200)
    const unmappedUsersResponse = await handler(makeEvent('POST', { action: 'users' }, sessionCookie))
    expect(JSON.parse(unmappedUsersResponse.body).result.find((user) => user.id === dispatcher.id)).toMatchObject({
      login_account_id: null,
      login_account_nama: null,
      login_account_username: null,
    })

    const sessionResponse = await handler(makeEvent('GET', 'session', sessionCookie))
    expect(JSON.parse(sessionResponse.body).authenticated).toBe(true)

    const saveBatchResponse = await handler(makeEvent('POST', {
      action: 'saveBatch',
      batchId: 'batch-pic-test',
      tanggal: '2026-12-02',
      hasil: [
        { rumah_sakit_id: 1, user_id: 1, bobot: 1 },
        { rumah_sakit_id: 2, user_id: 2, bobot: 2 },
      ],
    }, sessionCookie))
    expect(saveBatchResponse.statusCode).toBe(200)

    const historyResponse = await handler(makeEvent('POST', {
      action: 'history',
      filters: { tanggal: '2026-12-02' },
    }, sessionCookie))
    const historyRows = JSON.parse(historyResponse.body).result
    expect(historyRows).toHaveLength(2)
    expect(historyRows[0]).toHaveProperty('wilayah_id')

    const rowOne = historyRows.find((row) => row.rumah_sakit_id === 1)
    const rowTwo = historyRows.find((row) => row.rumah_sakit_id === 2)

    const updateJagaResponse = await handler(makeEvent('POST', {
      action: 'updateJagaUser',
      id: rowOne.id,
      userId: 3,
    }, sessionCookie))
    expect(updateJagaResponse.statusCode).toBe(200)

    const swapJagaResponse = await handler(makeEvent('POST', {
      action: 'swapJagaUsers',
      firstId: rowOne.id,
      secondId: rowTwo.id,
    }, sessionCookie))
    expect(swapJagaResponse.statusCode).toBe(200)

    const afterSwapResponse = await handler(makeEvent('POST', {
      action: 'history',
      filters: { tanggal: '2026-12-02' },
    }, sessionCookie))
    const afterSwapRows = JSON.parse(afterSwapResponse.body).result
    expect(afterSwapRows.find((row) => row.id === rowOne.id).user_id).toBe(2)
    expect(afterSwapRows.find((row) => row.id === rowTwo.id).user_id).toBe(3)

    const logsResponse = await handler(makeEvent('POST', {
      action: 'activityLogs',
      filters: {},
    }, sessionCookie))
    expect(logsResponse.statusCode).toBe(200)
    const logRows = JSON.parse(logsResponse.body).result
    expect(logRows.some((row) => row.kategori === 'Autentikasi' && row.aksi === 'Login')).toBe(true)
    expect(logRows.some((row) => row.kategori === 'Jadwal' && row.aksi === 'Tukar PIC jaga')).toBe(true)

    const filteredLogsResponse = await handler(makeEvent('POST', {
      action: 'activityLogs',
      filters: { kategori: 'Bookmark' },
    }, sessionCookie))
    const filteredLogs = JSON.parse(filteredLogsResponse.body).result
    expect(filteredLogs.length).toBeGreaterThan(0)
    expect(filteredLogs.every((row) => row.kategori === 'Bookmark')).toBe(true)
  })
})
