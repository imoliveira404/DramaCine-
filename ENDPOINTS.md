# Requisições e endpoints — ReelsCine+

## Externos (ReelsCine)
- GET `https://reelscine.site/catalogo/categoria/{slug}`
- GET `https://reelscine.site/assistir/{slug}`
- GET `https://reelscine.site/sitemap.xml`
- GET `https://reelscine.site/api/playback/manifest?videoId=...&seriesSlug=...`

## CDN (Bunny)
- GET manifest `.m3u8` e segmentos em `*.b-cdn.net` (acessados via `/api/proxy`)

## Externos (ReelShort — metadados)
- GET `https://www.reelshort.com/{lang}`
- GET `https://www.reelshort.com/_next/data/{BUILD_ID}/...json`

## Internos
- Server functions: `getCatalog`, `getTitle`, `getPlayback`, `syncStart`, `syncBatch`, `syncFinish`, `checkSource`
- API route: `GET /api/proxy?url=...`
