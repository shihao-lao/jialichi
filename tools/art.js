const put = (name, body, v = '0 0 200 190') =>
  require('fs').writeFileSync(
    'mini/assets/' + name + '.svg',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' +
      v +
      '">' +
      body +
      '</svg>'
  )
const oval = (a, b, c, x = 0, y = 0) =>
  `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="#${c}"/>`
put(
  'pot',
  `<g stroke="#572817" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><ellipse cx="120" cy="177" rx="103" ry="10" fill="#e9a461" stroke="none"/><path d="M50 110Q4 88 25 126L55 139M188 112Q236 90 216 126L184 139" fill="#bd3921"/><path d="M40 99Q43 177 80 177H162Q194 174 199 99Z" fill="#f55227"/>${oval(81, 20, 'fff3cc', 119, 99) + oval(69, 13, '80330d', 120, 102) + oval(39, 12, 'ffb127', 100, 98)}<path d="M139 99Q135 62 157 78Q190 58 174 96" fill="#6e9b4b"/><g transform="rotate(-13 124 65)"><path d="M40 68Q110 -3 198 68Z" fill="#f85625"/>${oval(20, 9, '583121', 119, 35)}<rect x="36" y="64" width="168" height="12" fill="#ff8544" rx="6"/></g><path d="M83 130v6M151 130v6M108 138Q118 152 128 138" fill="none"/><path d="M40 45Q54 32 39 20M185 30Q194 24 190 12M61 128l6 17" stroke="#fff7da" fill="none" stroke-width="7"/></g>`,
  '0 0 240 200'
)
for (let i = 0; i < 6; i++) {
  let s =
    oval(91, 67, 'e8c69f', 100, 113) +
    oval(91, 73, 'fffefa', 100, 97) +
    oval(79, 62, 'dde6dc', 100, 95) +
    oval(
      76,
      59,
      ['ae4319', 'f8a22d', 'be651b', 'e7da90', 'bcd562', 'f8bc45'][i],
      100,
      97
    )
  function scatter(num, fn) {
    for (let j = 0; j < num; j++) {
      let a = j * 2.4,
        r = Math.sqrt(j / num)
      s += `<g transform="translate(${Math.round(100 + 58 * r * Math.cos(a))} ${Math.round(93 + 42 * r * Math.sin(a))}) rotate(${((j * 73) % 120) - 60})">${fn(j)}</g>`
    }
  }
  if (!i)
    scatter(
      11,
      (j) =>
        `<rect x="-21" y="-16" width="42" height="40" rx="9" fill="#83240f"/><rect x="-20" y="-18" width="40" height="34" rx="7" fill="#ee8434"/><rect x="-20" y="-19" width="40" height="26" rx="7" fill="${j % 2 ? '#b63a10' : '#cd4917'}"/>` +
        oval(10, 2, 'ffb967', -5, -13)
    )
  if (i === 1)
    scatter(21, (j) =>
      j % 2
        ? '<path d="M-23 -11Q-2 42 24 -11Z" fill="#dc3011"/><path d="M-16 -9Q-1 28 17 -9Z" fill="#ff6842"/>'
        : '<path d="M-21 4Q-25 -17 -8 -11Q7 -25 13 -11Q36 9 9 11Q-15 24 -21 4" fill="#ffda56"/>'
    )
  if (i === 2)
    for (let x of [65, 120])
      s += `<g transform="translate(${x} 88) rotate(38)"><rect x="-8" y="5" width="16" height="61" fill="#fff1cc"/>${oval(16, 9, 'fff1cc', 0, 64) + oval(32, 47, '973610', 0, -4) + oval(29, 40, 'de681b', -4, -8) + oval(10, 19, 'f59432', -13, -15)}</g>`
  if (i === 3 || i === 4)
    scatter(17, (j) =>
      i === 3 && j % 2
        ? '<rect x="-13" y="-12" width="27" height="27" fill="#fffbdf" rx="3"/>'
        : oval(14, 28, j % 3 ? '49812f' : '7cb73a') +
          '<path d="M-4 27L0 -15L5 28" fill="#cde777"/>'
    )
  if (i === 5)
    scatter(140, (j) => oval(7, 4, ['ffe992', 'fff1b9', 'f68a25'][j % 3]))
  scatter(
    16,
    (j) =>
      `<rect width="9" height="6" rx="2" fill="${j % 3 ? '#398637' : '#9bc944'}"/>`
  )
  put(i, s)
}

// Keep the page IDs stable even though the home tab is shown first.
const navigation = [
  [
    'M12 6Q8 3 2.5 4.5V19Q8 17.5 12 21Q16 17.5 21.5 19V4.5Q16 3 12 6Z',
    'M12 6.5V19M6 9l2.5.5M6 13l2.5.5M15.5 9.5L18 9'
  ],
  [
    'M2 11L12 2.5 22 11 20 11V20Q20 21 18 21H6Q4 21 4 20V11Z',
    'M9 14Q12 18 15 14'
  ],
  [
    'M5 14a4.6 4.6 0 0 1 2-9 5.7 5.7 0 0 1 10 0 4.6 4.6 0 0 1 2 9v7H5Z',
    'M5.5 17h13M10 13l-.5-2.5M14 13l.5-2.5'
  ],
  [
    'M2 20C2 10 16 10 16 20Z M13 7A4 4 0 1 1 5 7A4 4 0 1 1 13 7Z',
    'M16 5Q22 8 17 11M18 14Q22 15 22 20'
  ]
]
function icon(name, body, color, width = 1.9) {
  put(
    name,
    '<g fill="none" stroke="' +
      color +
      '" stroke-width="' +
      width +
      '" stroke-linecap="round" stroke-linejoin="round">' +
      body +
      '</g>',
    '0 0 24 24'
  )
}
navigation.forEach(([outline, inside, outside], i) => {
  for (const active of [false, true]) {
    const color = active ? '#34251b' : '#807974'
    icon(
      'nav' + i + (active ? '-active' : ''),
      '<path d="' +
        outline +
        '" fill="' +
        (active ? '#ffcf38' : 'none') +
        '"/>' +
        '<path d="' +
        inside +
        '" stroke="' +
        color +
        '"/>' +
        (outside ? '<path d="' + outside + '"/>' : ''),
      color
    )
  }
})
icon(
  'profile',
  '<circle cx="12" cy="7.5" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/>',
  '#36271f'
)
icon('add', '<path d="M5 12h14M12 5v14"/>', '#34251b', 2.6)
icon(
  'wish',
  '<path d="M8 19l-5 2 1-5A9.5 8.5 0 1 1 12 19.5Q10 19.5 8 19Z M8 11h8"/>',
  '#36271f'
)

const ink = '#36271f'
icon('check', '<path d="M4.5 12.5L10 18 20 6"/>', 'white', 3)
icon(
  'camera',
  '<path d="M3 6H7L9 3H15L17 6H21Q23 6 23 9V19Q23 21 21 21H3Q1 21 1 19V9Q1 6 3 6Z"/><circle cx="12" cy="13" r="4"/>',
  ink
)
icon(
  'house',
  '<path d="M2 11L12 3L22 11H20V21H4V11Z" fill="#fff8e8"/><path d="M9 14Q12 18 15 14"/>',
  ink
)
icon(
  'meal0',
  '<path fill="#ffe178" d="M5 15a7 7 0 1 1 14 0Z"/><path d="M2 15H22M6 20H18M12 2V4M3 6L5 8M21 6L19 8"/>',
  ink
)
icon(
  'meal1',
  '<circle cx="12" cy="12" r="5.5" fill="#ffbf37"/><path d="M12 1V3M12 21V23M1 12H3M21 12H23M4 4L5.5 5.5M18.5 18.5L20 20M4 20L5.5 18.5M18.5 5.5L20 4"/>',
  ink
)
icon(
  'meal2',
  '<path fill="#ffcd3b" d="M10 2C-3 6 3 27 17 21Q21 19 22 15C12 18 7 9 10 2Z"/><path d="M18 3V9M15 6H21"/>',
  ink
)
;[
  '<path fill="#ffc645" d="M3 17C3 4 21 4 21 17Z"/><path d="M2 20H22M12 5V3M10 3H14M7 14L9 11"/>',
  '<path fill="#ff996b" d="M10 16C-3 16 2 1 12 2C23 3 19 14 10 16Z"/><path d="M12 15L16 20Q15 24 20 21Q25 20 21 17L17 16L15 13"/><path d="M6 10Q6 7 10 6"/>',
  '<path fill="#a8d46b" d="M9 20Q1 18 3 7Q7 7 10 10Q12 4 21 2Q23 21 9 20Z"/><path d="M4 22Q12 18 16 10"/>',
  '<path fill="#ffc16f" d="M2 11H22Q20 21 12 21Q4 21 2 11Z"/><path d="M8 8Q11 5 8 2M14 8Q17 5 14 2M17 11L22 5"/>',
  '<path fill="#fffdf5" d="M3 13Q1 8 6 7Q6 2 11 4Q15 1 18 6Q22 6 21 13Z"/><path fill="#9acadb" d="M2 12H22Q20 21 12 21Q4 21 2 12Z"/>'
].forEach((body, i) => icon('kind' + i, body, ink, 1.6))
