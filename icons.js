const paths={
moon:"M21 14.5A9.6 9.6 0 0 1 9.5 3 9.6 9.6 0 1 0 21 14.5Z",arrowUpRight:"M5 19 19 5M6 5h13v13",cup:"M6 3h12v5c0 11-12 11-12 0ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 4v5m-5 0h10",layers:"m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",audio:"M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14",phone:"M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2ZM10 18h4",shield:"M12 2l9 4c0 9-3 13-9 16C6 19 3 15 3 6ZM8 12l3 3 5-6",pulse:"M2 12h5l3-9 4 18 3-9h5",
plus:'M5 12h14M12 5v14',minus:'M5 12h14',edit:'M13 6l5 5M3 21l5-1L21 7 17 3 4 16z',trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7',
copy:'M9 9h12v12H9zM5 16H3V3h13v2',back:'M21 12H3m8-8-8 8 8 8',right:'M9 6l6 6-6 6',down:'M6 9l6 6 6-6',up:'M6 15l6-6 6 6',check:'M4 13l5 5L20 6',x:'M6 6l12 12M6 18 18 6',more:'M5 12h.2M12 12h.2M19 12h.2',
play:'M6 4q0-2 2-1l13 8q1.5 1 0 2L8 21q-2 1-2-1Z',pause:'M8 5v14m8-14v14',stop:'M5 5h14v14H5Z',
clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
timer:'M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0M10 2h4M12 2v3M18 8l2-2M12 14l3-4',
hourglass:'M5 2h14M5 22h14M6 2c0 6 1 7 6 10-5 3-6 4-6 10m12-20c0 6-1 7-6 10 5 3 6 4 6 10M8 7h8M8 18h8',
bar:'M5 7H2v10h3M19 7h3v10h-3M5 4h3v16H5zM16 4h3v16h-3zM8 12h8',
plates:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M6 9q2-4 6-4m6 10q-2 4-6 4',
calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM7 3v4M17 3v4M3 10h18M7 14h.2m4.8 0h.2m4.8 0h.2M7 17h.2m4.8 0h.2',
history:'M3 5v5h5M3 10a9 9 0 1 1 1 7M12 7v5l3 2',
photo:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l6-6 5 5 3-3 4 4M15 8a1 1 0 1 1 2 0 1 1 0 1 1-2 0',
camera:'M3 7h4l2-3h6l2 3h4q1 0 1 1v11H2V8q0-1 1-1ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
chart:'M4 19v-5M10 19V9M16 19V5M22 19V2',user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21q0-6 8-6t8 6',
settings:'M3 7h5m5 0h8M3 17h8m5 0h5M8 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M11 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
download:'M12 3v12m-5-5 5 5 5-5M3 16v4h18v-4',upload:'M12 15V3m-5 5 5-5 5 5M3 16v4h18v-4',search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0m-2 6 6 6',filter:'M2 5h20M6 12h12m-9 7h6',swap:'M3 7h18l-5-5M21 17H3l5 5',
grip:'M9 6h.1M9 12h.1M9 18h.1M15 6h.1M15 12h.1M15 18h.1',archive:'M3 4h18v4H3zM5 8v12h14V8m-9 4h4',
star:'M12 2l3 6.5 7 1-5 5 1 7-6-3.5-6 3.5 1-7-5-5 7-1z',arrow:'M3 12h18m-8-8 8 8-8 8',book:'M5 3h14v18H5Q3 21 3 19V5q0-2 2-2M3 17h16M8 7h7',expand:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
refresh:'M3 5v5h5M3 10a9 9 0 1 1 1 7',skip:'M5 5l11 7-11 7zM19 5v14',info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.5',bolt:'M14 2 4 14h7l-1 8 10-13h-7z',scale:'M3 4h18v16H3zM7 9q5-4 10 0M12 11l2-3',chevronLeft:'M15 6l-6 6 6 6',menu:'M3 6h18M3 12h18M3 18h18',heart:'M12 21C-8 7 6-2 12 7 18-2 32 7 12 21Z'
}
paths.chevronRight=paths.right
export function icon(name,size=22){return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${name==='play'?'currentColor':'none'}" stroke="currentColor" stroke-width="${['more','grip','pause'].includes(name)?3:1.75}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.info}"/></svg>`}
