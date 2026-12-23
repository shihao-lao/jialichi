module.exports = function addProfileIcons(assets) {
  assets['/assets/family.svg'] = assets['/assets/nav3-active.svg']
  function profileIcon(shapes, stroke = '#36271f') {
    return (
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><g fill="none" stroke="' +
          stroke +
          '" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' +
          shapes +
          '</g></svg>'
      )
    )
  }
  assets['/assets/nav3.svg'] = profileIcon(
    '<circle cx="12" cy="7" r="4.3"/><path d="M3.8 21a8.2 7 0 0 1 16.4 0Z"/>',
    '#807974'
  )
  assets['/assets/nav3-active.svg'] = profileIcon(
    '<g fill="#ffcf38"><circle cx="12" cy="7" r="4.3"/><path d="M3.8 21a8.2 7 0 0 1 16.4 0Z"/></g>'
  )
  assets['/assets/pencil.svg'] = profileIcon(
    '<path d="M4 16 17 3l4 4L8 20l-5 1Z M14 6l4 4M13 21h8"/>'
  )
  assets['/assets/calendar.svg'] = profileIcon(
    '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M8 15h2M14 15h2"/>'
  )
  assets['/assets/settings.svg'] = profileIcon(
    '<path fill="#ffd974" d="m9.5 2-.7 2.7-2 1.1-2.7-.5L2 9l2 2v2l-2 2 2.1 3.7 2.7-.5 2 1.1.7 2.7h5l.7-2.7 2-1.1 2.7.5L22 15l-2-2v-2l2-2-2.1-3.7-2.7.5-2-1.1-.7-2.7Z"/><circle cx="12" cy="12" r="3.6" fill="white"/>'
  )
  assets['/assets/letter.svg'] = profileIcon(
    '<rect x="2" y="5" width="20" height="15" rx="3" fill="#ffd45f"/><path fill="#fffcef" d="M3 6l9 8 9-8Q20 5 19 5H5Q4 5 3 6Z"/><path fill="#f58d65" stroke-width="1.3" d="M12 16c-1.4-1-4-3-4-5a2.2 2.2 0 0 1 4-1 2.2 2.2 0 0 1 4 1c0 2-2.6 4-4 5Z"/>'
  )
  assets['/assets/shield.svg'] = profileIcon(
    '<path fill="#b8deaa" d="M12 2 3.5 5.5v5C3.5 16 7 20 12 22c5-2 8.5-6 8.5-11.5v-5L12 2Z"/><path d="m8.5 12 2.3 2.3 4.8-5"/>'
  )
  assets['/assets/feedback.svg'] = profileIcon(
    '<path fill="#ffda68" d="M3 7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4h-6l-5 3v-3a4 4 0 0 1-3-4Z"/><path d="M8 9h8M8 13h4"/>'
  )
  assets['/assets/clean.svg'] = profileIcon(
    '<path d="M16 11l4-6a2 2 0 0 0-3-2l-5 6"/><path fill="#ffb294" d="M11 8l6 4-2 9H3q5-3 5-8Z"/><path d="m9 12 7 4M9 21l2-3"/>'
  )
}
