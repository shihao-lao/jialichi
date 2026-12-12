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
;[
  'M3 10h18q-1 10-9 10T3 10M8 7V4m4 3V3m4 4V4',
  'M5 4h14v17H5zM9 9h6m-6 5h6',
  'M5 14Q-2 8 6 6Q12 -1 18 6Q26 8 19 14v6H5zM6 16h12',
  'M3 11L12 3l9 8v10H3zM10 21v-7h4v7'
].forEach((d, i) =>
  put(
    'nav' + i,
    `<path d="${d}" stroke="#643b24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    '0 0 24 24'
  )
)
