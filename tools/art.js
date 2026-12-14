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

// 点菜、餐桌、厨房、家庭。轮廓和内部细节分开，实心时保留白色细节。
const navigation = [
  [
    'M12 6Q8 3 2.5 4.5V19Q8 17.5 12 21Q16 17.5 21.5 19V4.5Q16 3 12 6Z',
    'M12 6.5V19M6 9l2.5.5M6 13l2.5.5M15.5 9.5L18 9'
  ],
  ['M3 16a9 9 0 0 1 18 0Z', 'M7.5 12.5Q8 11 10 10', 'M10 4h4M12 4v3M2 19.5h20'],
  [
    'M5 14a4.6 4.6 0 0 1 2-9 5.7 5.7 0 0 1 10 0 4.6 4.6 0 0 1 2 9v7H5Z',
    'M5.5 17h13M10 13l-.5-2.5M14 13l.5-2.5'
  ],
  [
    'M3 10L12 2.8 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
    'M12 16.8l-3.2-3.1c-2.3-2.5 1.1-5.5 3.2-3 2.1-2.5 5.5.5 3.2 3Z'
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
    const color = active ? '#bc421b' : '#74695e'
    icon(
      'nav' + i + (active ? '-active' : ''),
      '<path d="' +
        outline +
        '" fill="' +
        (active ? color : 'none') +
        '"/>' +
        '<path d="' +
        inside +
        '" stroke="' +
        (active ? 'white' : color) +
        '"/>' +
        (outside ? '<path d="' + outside + '"/>' : ''),
      color
    )
  }
})
icon(
  'profile',
  '<circle cx="12" cy="7.5" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/>',
  '#367059'
)
icon('add', '<path d="M5 12h14M12 5v14"/>', '#bc421b', 2.6)
icon(
  'wish',
  '<path d="M8 19l-5 2 1-5A9.5 8.5 0 1 1 12 19.5Q10 19.5 8 19Z M8 11h8"/>',
  '#367059'
)
