import { useState } from 'react'

const PAGE_SIZE = 10

export function usePagination(rows, resetKey = '') {
  const [selection, setSelection] = useState({ key: resetKey, page: 1 })
  const requestedPage = selection.key === resetKey ? selection.page : 1
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const page = Math.min(requestedPage, pageCount)
  const startIndex = (page - 1) * PAGE_SIZE

  return {
    rows: rows.slice(startIndex, startIndex + PAGE_SIZE),
    page,
    pageCount,
    pageSize: PAGE_SIZE,
    startIndex,
    total: rows.length,
    setPage: (nextPage) => setSelection({
      key: resetKey,
      page: Math.max(1, Math.min(nextPage, pageCount)),
    }),
  }
}
