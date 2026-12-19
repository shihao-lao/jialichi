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
}
