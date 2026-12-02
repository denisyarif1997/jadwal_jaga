export default function Pagination({ pagination }) {
  const { page, pageCount, pageSize, startIndex, total, setPage } = pagination
  if (!total) return null

  const firstPage = Math.max(1, Math.min(page - 2, pageCount - 4))
  const lastPage = Math.min(pageCount, firstPage + 4)
  const pages = Array.from({ length: lastPage - firstPage + 1 }, (_, index) => firstPage + index)
  const firstRow = startIndex + 1
  const lastRow = Math.min(startIndex + pageSize, total)

  return (
    <nav className="table-pagination" aria-label="Pagination tabel">
      <span className="table-pagination-summary">Menampilkan {firstRow}–{lastRow} dari {total}</span>
      <div className="table-pagination-controls">
        <button type="button" className="table-page-button" disabled={page === 1} onClick={() => setPage(page - 1)}>
          Sebelumnya
        </button>
        {pages.map((pageNumber) => (
          <button
            key={pageNumber}
            type="button"
            className={`table-page-button table-page-number ${pageNumber === page ? 'active' : ''}`}
            aria-current={pageNumber === page ? 'page' : undefined}
            aria-label={`Halaman ${pageNumber}`}
            onClick={() => setPage(pageNumber)}
          >
            {pageNumber}
          </button>
        ))}
        <button type="button" className="table-page-button" disabled={page === pageCount} onClick={() => setPage(page + 1)}>
          Berikutnya
        </button>
      </div>
    </nav>
  )
}
