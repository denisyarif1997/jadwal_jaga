/** Reusable support picker prioritizing supports assigned to the same wilayah. */
export default function SupportSelect({ users, wilayahId, value, onChange, ariaLabel, className = 'input' }) {
  const candidates = users.filter((user) => (
    (user.role ? user.role === 'support' : true) && (user.aktif !== 0 || user.id === value)
  ))
  const sameRegion = wilayahId ? candidates.filter((user) => user.wilayah_id === wilayahId) : []
  const otherRegion = wilayahId ? candidates.filter((user) => user.wilayah_id !== wilayahId) : candidates

  return (
    <select
      aria-label={ariaLabel}
      className={className}
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
    >
      {sameRegion.length > 0 && otherRegion.length > 0 ? (
        <>
          <optgroup label="Wilayah sama">
            {sameRegion.map((user) => <option key={user.id} value={user.id}>{user.nama}</option>)}
          </optgroup>
          <optgroup label="Wilayah lain">
            {otherRegion.map((user) => <option key={user.id} value={user.id}>{user.nama}</option>)}
          </optgroup>
        </>
      ) : (
        candidates.map((user) => <option key={user.id} value={user.id}>{user.nama}</option>)
      )}
    </select>
  )
}
