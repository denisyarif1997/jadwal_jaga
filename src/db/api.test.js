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
      queryStringParameters: method === 'GET'
        ? typeof body === 'string' ? { action: body } : body
        : {},
      body: method === 'POST' ? JSON.stringify(body) : null,
    })
    const shareDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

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
    expect(JSON.parse(loginResponse.body).offlineExpiresAt).toBeGreaterThan(Date.now())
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
    const accountGuidesResponse = await handler(makeEvent('POST', { action: 'panduanPenanganan' }, accountCookie))
    expect(accountGuidesResponse.statusCode).toBe(200)
    expect(JSON.parse(accountGuidesResponse.body).result.length).toBeGreaterThan(0)
    const accountAddGuideResponse = await handler(makeEvent('POST', {
      action: 'addPanduanPenanganan',
      kategori: 'Aplikasi',
      judul: 'Panduan tidak boleh dibuat support',
      gejala: 'Uji izin',
      langkah: 'Uji izin',
    }, accountCookie))
    expect(accountAddGuideResponse.statusCode).toBe(200)
    const accountGuideRowsResponse = await handler(makeEvent('POST', { action: 'panduanPenanganan' }, accountCookie))
    const accountGuide = JSON.parse(accountGuideRowsResponse.body).result.find(
      (guide) => guide.judul === 'Panduan tidak boleh dibuat support',
    )
    expect(accountGuide.no_ticket).toBe('')
    const accountUpdateGuideResponse = await handler(makeEvent('POST', {
      action: 'updatePanduanPenanganan',
      id: accountGuide.id,
      kategori: accountGuide.kategori,
      judul: 'Panduan support diperbarui',
      gejala: accountGuide.gejala,
      langkah: accountGuide.langkah,
      no_ticket: 'INC-SUPPORT-001',
    }, accountCookie))
    expect(accountUpdateGuideResponse.statusCode).toBe(200)
    const accountDeleteGuideResponse = await handler(makeEvent('POST', {
      action: 'deletePanduanPenanganan',
      id: accountGuide.id,
    }, accountCookie))
    expect(accountDeleteGuideResponse.statusCode).toBe(200)

    const initialGuidesResponse = await handler(makeEvent('POST', { action: 'panduanPenanganan' }, sessionCookie))
    const initialGuides = JSON.parse(initialGuidesResponse.body).result
    expect(initialGuides.some((guide) => guide.judul === 'Server atau database tidak dapat diakses')).toBe(true)
    const addGuideResponse = await handler(makeEvent('POST', {
      action: 'addPanduanPenanganan',
      kategori: 'Aplikasi',
      judul: 'Aplikasi tidak bisa memuat data',
      gejala: 'Halaman menampilkan pesan gagal memuat.',
      langkah: 'Periksa koneksi, lalu hubungi admin.',
      no_ticket: '',
    }, sessionCookie))
    expect(addGuideResponse.statusCode).toBe(200)
    const addedGuidesResponse = await handler(makeEvent('POST', { action: 'panduanPenanganan' }, sessionCookie))
    const addedGuide = JSON.parse(addedGuidesResponse.body).result.find(
      (guide) => guide.judul === 'Aplikasi tidak bisa memuat data',
    )
    expect(addedGuide.no_ticket).toBe('')
    const updateGuideResponse = await handler(makeEvent('POST', {
      action: 'updatePanduanPenanganan',
      id: addedGuide.id,
      kategori: addedGuide.kategori,
      judul: addedGuide.judul,
      gejala: addedGuide.gejala,
      langkah: addedGuide.langkah,
      no_ticket: 'INC-2026-002',
    }, sessionCookie))
    expect(updateGuideResponse.statusCode).toBe(200)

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

    const hospitalsResponse = await handler(makeEvent('POST', { action: 'rumahSakit' }, sessionCookie))
    const testHospital = JSON.parse(hospitalsResponse.body).result.find((hospital) => hospital.iprs === 'IPRSTEST')
    const updateHospitalResponse = await handler(makeEvent('POST', {
      action: 'updateRS',
      id: testHospital.id,
      nama: testHospital.nama,
      iprs: testHospital.iprs,
      grup: testHospital.tingkat_keramaian_grup,
      wilayahId: testHospital.wilayah_id,
      aktif: testHospital.aktif,
      kontakIt: [
        { nama: 'Helpdesk', no_hp: '08123456789' },
        { nama: 'On-call', no_hp: '+6281234567890' },
      ],
    }, sessionCookie))
    expect(updateHospitalResponse.statusCode).toBe(200)
    const updatedHospitals = await handler(makeEvent('POST', { action: 'rumahSakit' }, sessionCookie))
    expect(JSON.parse(updatedHospitals.body).result.find((hospital) => hospital.id === testHospital.id).kontak_it).toEqual([
      { nama: 'Helpdesk', no_hp: '08123456789' },
      { nama: 'On-call', no_hp: '+6281234567890' },
    ])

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
      prioritas: 'backlog',
      tanggal_tindak_lanjut: '2026-12-10',
      pinned: true,
      created_by_name: 'Nama palsu',
      updated_by_name: 'Nama palsu',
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
      operan_ke: '',
      judul: 'Koneksi SIMRS terputus',
      status: 'diproses',
      prioritas: 'backlog',
      pinned: 1,
      rs_nama: 'RS Harapan Bunda',
      created_by_name: 'Admin Utama',
      updated_by_name: 'Admin Utama',
    })

    const updateKendalaResponse = await handler(makeEvent('POST', {
      action: 'updateKendalaRS',
      id: kendalaRows[0].id,
      rumah_sakit_id: kendalaRows[0].rumah_sakit_id,
      no_ticket: 'INC-2026-001',
      judul: 'Koneksi SIMRS dipantau',
      deskripsi: 'Menunggu konfirmasi rumah sakit',
      status: 'selesai',
      prioritas: 'proses',
      operan_ke: accountRows[0].username,
      tanggal_tindak_lanjut: '',
      pinned: false,
      updated_by_name: 'Nama palsu',
    }, sessionCookie))
    expect(updateKendalaResponse.statusCode).toBe(200)

    const updatedKendalaResponse = await handler(makeEvent('POST', { action: 'kendalaRS' }, sessionCookie))
    expect(JSON.parse(updatedKendalaResponse.body).result[0]).toMatchObject({
      no_ticket: 'INC-2026-001',
      operan_ke: accountRows[0].username,
      operan_ke_nama: accountRows[0].nama,
      judul: 'Koneksi SIMRS dipantau',
      status: 'selesai',
      prioritas: 'proses',
      pinned: 0,
      created_by_name: 'Admin Utama',
      updated_by_name: 'Admin Utama',
    })

    const reenableAccountResponse = await handler(makeEvent('POST', {
      action: 'updateLoginAccount',
      id: accountRows[0].id,
      nama: 'Support Baru',
      username: 'support-baru@example.com',
      password: '',
      jabatanId: 1,
      aktif: 1,
    }, sessionCookie))
    expect(reenableAccountResponse.statusCode).toBe(200)
    const editorLoginResponse = await handler(makeEvent('POST', {
      action: 'login',
      username: 'support-baru@example.com',
      password: 'password-baru-123',
    }))
    const editorCookie = editorLoginResponse.headers['Set-Cookie'].split(';')[0]
    const editorUpdateResponse = await handler(makeEvent('POST', {
      action: 'updateKendalaRS',
      id: kendalaRows[0].id,
      rumah_sakit_id: kendalaRows[0].rumah_sakit_id,
      no_ticket: 'INC-2026-001',
      judul: 'Koneksi SIMRS dipantau',
      deskripsi: 'Menunggu konfirmasi rumah sakit',
      status: 'selesai',
      prioritas: 'tinggi',
      tanggal_tindak_lanjut: '',
      pinned: false,
      updated_by_name: 'Nama palsu',
    }, editorCookie))
    expect(editorUpdateResponse.statusCode).toBe(200)
    const editedKendalaResponse = await handler(makeEvent('POST', { action: 'kendalaRS' }, sessionCookie))
    expect(JSON.parse(editedKendalaResponse.body).result[0]).toMatchObject({
      created_by_name: 'Admin Utama',
      updated_by_name: 'Support Baru',
      prioritas: 'complete',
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
    const historyV2Response = await handler(makeEvent('POST', {
      action: 'historyV2',
      filters: { month: '2026-12' },
    }, sessionCookie))
    expect(JSON.parse(historyV2Response.body).result).toMatchObject([{
      tanggal: '2026-12-01',
      dispatcher_nama: dispatcher.nama,
      resolver_nama: resolver.nama,
      rs_nama: 'RS Harapan Bunda',
    }])
    const invalidHistoryV2Response = await handler(makeEvent('POST', {
      action: 'historyV2',
      filters: { month: '2026-13' },
    }, sessionCookie))
    expect(invalidHistoryV2Response.statusCode).toBe(400)

    const backupResponse = await handler(makeEvent('POST', { action: 'backupExport' }, sessionCookie))
    const backup = JSON.parse(backupResponse.body).result
    expect(backup.version).toBe(6)
    expect(JSON.parse(backup.tables.rumah_sakit.find((hospital) => hospital.id === testHospital.id).kontak_it)).toHaveLength(2)
    expect(backup.tables.user).toHaveLength(8)
    expect(backup.tables.user.find((user) => user.id === dispatcher.id).login_account_id).toBe(accountRows[0].id)
    expect(backup.tables.jadwal_jaga_v2).toHaveLength(1)
    expect(backup.tables.akun_login).toHaveLength(1)
    expect(backup.tables.jabatan).toHaveLength(1)
    expect(backup.tables.bookmark).toHaveLength(1)
    expect(backup.tables.kendala_rs).toHaveLength(1)
    expect(backup.tables.panduan_penanganan.find((guide) => guide.judul === 'Aplikasi tidak bisa memuat data').no_ticket).toBe('INC-2026-002')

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
    const deleteGuideResponse = await handler(makeEvent('POST', {
      action: 'deletePanduanPenanganan',
      id: addedGuide.id,
    }, sessionCookie))
    expect(deleteGuideResponse.statusCode).toBe(200)
    const afterDeleteBookmarks = await handler(makeEvent('POST', { action: 'bookmarks' }, sessionCookie))
    expect(JSON.parse(afterDeleteBookmarks.body).result).toHaveLength(0)
    const afterDeleteKendala = await handler(makeEvent('POST', { action: 'kendalaRS' }, sessionCookie))
    expect(JSON.parse(afterDeleteKendala.body).result).toHaveLength(0)

    const restoreResponse = await handler(makeEvent('POST', {
      action: 'backupImport',
      data: backup,
    }, sessionCookie))
    expect(restoreResponse.statusCode).toBe(200)
    const restoredHospitals = await handler(makeEvent('POST', { action: 'rumahSakit' }, sessionCookie))
    expect(JSON.parse(restoredHospitals.body).result.find((hospital) => hospital.id === testHospital.id).kontak_it).toHaveLength(2)
    const restoredBookmarks = await handler(makeEvent('POST', { action: 'bookmarks' }, sessionCookie))
    expect(JSON.parse(restoredBookmarks.body).result).toHaveLength(1)
    const restoredKendala = await handler(makeEvent('POST', { action: 'kendalaRS' }, sessionCookie))
    expect(JSON.parse(restoredKendala.body).result[0]).toMatchObject({
      no_ticket: 'INC-2026-001',
      judul: 'Koneksi SIMRS dipantau',
      status: 'selesai',
      prioritas: 'complete',
      created_by_name: 'Admin Utama',
      updated_by_name: 'Support Baru',
    })
    const restoredGuides = await handler(makeEvent('POST', { action: 'panduanPenanganan' }, sessionCookie))
    expect(JSON.parse(restoredGuides.body).result).toContainEqual(
      expect.objectContaining({
        judul: 'Aplikasi tidak bisa memuat data',
        no_ticket: 'INC-2026-002',
      }),
    )
    const restoredAccounts = await handler(makeEvent('POST', { action: 'loginAccounts' }, sessionCookie))
    expect(JSON.parse(restoredAccounts.body).result).toHaveLength(1)
    const restoredUsers = await handler(makeEvent('POST', { action: 'users' }, sessionCookie))
    expect(JSON.parse(restoredUsers.body).result.find((user) => user.id === dispatcher.id).login_account_id).toBe(accountRows[0].id)
    const restoredV2 = await handler(makeEvent('POST', {
      action: 'existingDateV2',
      tanggal: '2026-12-01',
    }, sessionCookie))
    expect(JSON.parse(restoredV2.body).result).toHaveLength(1)
    const shareShiftsResponse = await handler(makeEvent('POST', { action: 'shiftAll' }, sessionCookie))
    const shareShifts = JSON.parse(shareShiftsResponse.body).result
    const firstShareShift = shareShifts[0]
    const secondShareShift = shareShifts.find((shift) => shift.id !== firstShareShift.id)
    expect(secondShareShift).toBeDefined()

    const shareableV2Save = await handler(makeEvent('POST', {
      action: 'saveBatchV2',
      batchId: 'batch-v2-share-test',
      tanggal: shareDate,
      hasil: [{
        rumah_sakit_id: 1,
        dispatcher_id: dispatcher.id,
        resolver_id: resolver.id,
        shift_id: firstShareShift.id,
      }],
    }, sessionCookie))
    expect(shareableV2Save.statusCode).toBe(200)
    const createV2Share = await handler(makeEvent('POST', {
      action: 'createScheduleShare',
      version: 'v2',
      tanggal: shareDate,
      shiftId: firstShareShift.id,
    }, sessionCookie))
    expect(createV2Share.statusCode).toBe(200)
    const v2Share = JSON.parse(createV2Share.body).result
    expect(v2Share.expiresAt).toMatch(/T16:59:59\.999Z$/)
    const publicV2Share = await handler(makeEvent('GET', {
      action: 'sharedSchedule',
      token: v2Share.token,
    }))
    expect(publicV2Share.statusCode).toBe(200)
    expect(JSON.parse(publicV2Share.body).result.rows[0]).toMatchObject({
      dispatcher_nama: dispatcher.nama,
      resolver_nama: resolver.nama,
      tingkat_keramaian_grup: expect.any(String),
      shift_nama: firstShareShift.nama,
    })
    expect(JSON.parse(publicV2Share.body).result.rows[0]).not.toHaveProperty('dispatcher_id')
    const deniedShareListing = await handler(makeEvent('POST', { action: 'activeScheduleShares' }))
    expect(deniedShareListing.statusCode).toBe(401)
    const activeShareListing = await handler(makeEvent('POST', { action: 'activeScheduleShares' }, sessionCookie))
    expect(activeShareListing.statusCode).toBe(200)
    const listedV2Share = JSON.parse(activeShareListing.body).result.find((share) => share.token === v2Share.token)
    expect(listedV2Share).toMatchObject({
      version: 'v2',
      tanggal: shareDate,
      shift_id: firstShareShift.id,
      wilayah_nama: expect.any(String),
      jumlah_rs: 1,
    })
    expect(listedV2Share).not.toHaveProperty('token_ciphertext')

    const secondShiftSave = await handler(makeEvent('POST', {
      action: 'saveBatchV2',
      batchId: 'batch-v2-share-test-second-shift',
      tanggal: shareDate,
      hasil: [{
        rumah_sakit_id: 1,
        dispatcher_id: dispatcher.id,
        resolver_id: resolver.id,
        shift_id: secondShareShift.id,
      }],
    }, sessionCookie))
    expect(secondShiftSave.statusCode).toBe(200)
    const secondShiftShareResponse = await handler(makeEvent('POST', {
      action: 'createScheduleShare',
      version: 'v2',
      tanggal: shareDate,
      shiftId: secondShareShift.id,
    }, sessionCookie))
    const secondShiftShare = JSON.parse(secondShiftShareResponse.body).result
    expect((await handler(makeEvent('GET', {
      action: 'sharedSchedule',
      token: v2Share.token,
    }))).statusCode).toBe(200)
    const publicSecondShiftShare = await handler(makeEvent('GET', {
      action: 'sharedSchedule',
      token: secondShiftShare.token,
    }))
    expect(publicSecondShiftShare.statusCode).toBe(200)
    expect(JSON.parse(publicSecondShiftShare.body).result.rows[0].shift_nama).toBe(secondShareShift.nama)

    const replacementV2Share = await handler(makeEvent('POST', {
      action: 'createScheduleShare',
      version: 'v2',
      tanggal: shareDate,
      shiftId: firstShareShift.id,
    }, sessionCookie))
    const revokedV2Share = await handler(makeEvent('GET', {
      action: 'sharedSchedule',
      token: v2Share.token,
    }))
    expect(revokedV2Share.statusCode).toBe(404)
    expect((await handler(makeEvent('GET', {
      action: 'sharedSchedule',
      token: JSON.parse(replacementV2Share.body).result.token,
    }))).statusCode).toBe(200)
    expect((await handler(makeEvent('GET', {
      action: 'sharedSchedule',
      token: secondShiftShare.token,
    }))).statusCode).toBe(200)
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
    const session = JSON.parse(sessionResponse.body)
    expect(session.authenticated).toBe(true)
    expect(session.offlineExpiresAt).toBeGreaterThan(Date.now())
    expect(session.offlineExpiresAt).toBeLessThanOrEqual(Date.now() + 12 * 60 * 60 * 1000)

    const loadShareShifts = async () => {
      const response = await handler(makeEvent('POST', { action: 'shiftAll' }, sessionCookie))
      return JSON.parse(response.body).result
    }
    let v1ShareShifts = await loadShareShifts()
    if (!v1ShareShifts.length) {
      await handler(makeEvent('POST', {
        action: 'addShift',
        nama: 'Share Shift One',
        kode: 'SHARE1',
        jamMulai: '',
        jamSelesai: '',
        aktif: 1,
      }, sessionCookie))
      v1ShareShifts = await loadShareShifts()
    }
    if (v1ShareShifts.length < 2) {
      await handler(makeEvent('POST', {
        action: 'addShift',
        nama: 'Share Shift Two',
        kode: 'SHARE2',
        jamMulai: '',
        jamSelesai: '',
        aktif: 1,
      }, sessionCookie))
      v1ShareShifts = await loadShareShifts()
    }
    const firstV1Shift = v1ShareShifts[0]
    const secondV1Shift = v1ShareShifts.find((shift) => shift.id !== firstV1Shift.id)

    const saveBatchResponse = await handler(makeEvent('POST', {
      action: 'saveBatch',
      batchId: 'batch-pic-test',
      tanggal: shareDate,
      hasil: [
        { rumah_sakit_id: 1, user_id: 1, shift_id: firstV1Shift.id, bobot: 1 },
        { rumah_sakit_id: 2, user_id: 2, shift_id: firstV1Shift.id, bobot: 2 },
      ],
      shiftId: firstV1Shift.id,
    }, sessionCookie))
    expect(saveBatchResponse.statusCode).toBe(200)
    const createV1Share = await handler(makeEvent('POST', {
      action: 'createScheduleShare',
      version: 'v1',
      tanggal: shareDate,
      shiftId: firstV1Shift.id,
    }, sessionCookie))
    const v1Share = JSON.parse(createV1Share.body).result
    const publicV1Share = await handler(makeEvent('GET', {
      action: 'sharedSchedule',
      token: v1Share.token,
    }))
    expect(publicV1Share.statusCode).toBe(200)
    const publicV1Rows = JSON.parse(publicV1Share.body).result.rows
    expect(publicV1Rows[0]).toMatchObject({
      support_nama: expect.any(String),
      rumah_sakit_nama: expect.any(String),
      iprs: expect.any(String),
      tingkat_keramaian_grup: expect.any(String),
      shift_nama: firstV1Shift.nama,
    })
    expect(publicV1Rows[0]).not.toHaveProperty('user_id')
    expect(publicV1Rows.map((row) => row.support_nama)).toEqual(
      [...publicV1Rows.map((row) => row.support_nama)].sort((left, right) =>
        String(left).localeCompare(String(right), 'id', { numeric: true, sensitivity: 'base' })),
    )
    const activeV1ShareListing = await handler(makeEvent('POST', { action: 'activeScheduleShares' }, sessionCookie))
    expect(JSON.parse(activeV1ShareListing.body).result).toContainEqual(
      expect.objectContaining({
        token: v1Share.token,
        version: 'v1',
        shift_id: firstV1Shift.id,
      }),
    )
    const expiredShareAttempt = await handler(makeEvent('POST', {
      action: 'createScheduleShare',
      version: 'v1',
      tanggal: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      shiftId: firstV1Shift.id,
    }, sessionCookie))
    expect(expiredShareAttempt.statusCode).toBe(400)

    const historyResponse = await handler(makeEvent('POST', {
      action: 'history',
      filters: { tanggal: shareDate },
    }, sessionCookie))
    const historyRows = JSON.parse(historyResponse.body).result
    expect(historyRows).toHaveLength(2)
    expect(historyRows[0]).toHaveProperty('wilayah_id')

    const historyWindowResponse = await handler(makeEvent('POST', {
      action: 'historyWindow',
      days: 30,
    }, sessionCookie))
    expect(historyWindowResponse.statusCode).toBe(200)
    expect(JSON.parse(historyWindowResponse.body).result).toContainEqual(
      expect.objectContaining({ support_nama: expect.any(String) }),
    )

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
      filters: { tanggal: shareDate },
    }, sessionCookie))
    const afterSwapRows = JSON.parse(afterSwapResponse.body).result
    expect(afterSwapRows.find((row) => row.id === rowOne.id).user_id).toBe(2)
    expect(afterSwapRows.find((row) => row.id === rowTwo.id).user_id).toBe(3)

    const secondV1ShiftSave = await handler(makeEvent('POST', {
      action: 'saveBatch',
      batchId: 'batch-pic-test-second-shift',
      tanggal: shareDate,
      hasil: [
        { rumah_sakit_id: 1, user_id: 1, shift_id: secondV1Shift.id, bobot: 1 },
        { rumah_sakit_id: 2, user_id: 2, shift_id: secondV1Shift.id, bobot: 2 },
      ],
      shiftId: secondV1Shift.id,
    }, sessionCookie))
    expect(secondV1ShiftSave.statusCode).toBe(200)
    const secondV1ShareResponse = await handler(makeEvent('POST', {
      action: 'createScheduleShare',
      version: 'v1',
      tanggal: shareDate,
      shiftId: secondV1Shift.id,
    }, sessionCookie))
    const secondV1Share = JSON.parse(secondV1ShareResponse.body).result
    const stillValidFirstV1Share = await handler(makeEvent('GET', {
      action: 'sharedSchedule',
      token: v1Share.token,
    }))
    expect(stillValidFirstV1Share.statusCode).toBe(200)
    expect(JSON.parse(stillValidFirstV1Share.body).result.rows[0].shift_nama).toBe(firstV1Shift.nama)
    const publicSecondV1Share = await handler(makeEvent('GET', {
      action: 'sharedSchedule',
      token: secondV1Share.token,
    }))
    expect(publicSecondV1Share.statusCode).toBe(200)
    expect(JSON.parse(publicSecondV1Share.body).result.rows[0].shift_nama).toBe(secondV1Shift.nama)

    const logsResponse = await handler(makeEvent('POST', {
      action: 'activityLogs',
    }, sessionCookie))
    expect(logsResponse.statusCode).toBe(404)
    expect(JSON.parse(logsResponse.body).error).toBe('Operasi database tidak dikenal')
  })
})
