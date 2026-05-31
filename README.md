# CheckHost Bot 🤖

Telegram bot full-featured untuk cek status website/server menggunakan [check-host.net](https://check-host.net) API — dibangun dengan **fazzgram**.

## Install

```bash
npm install
```

## Konfigurasi

Set token bot via environment variable:

```bash
export BOT_TOKEN=your_telegram_bot_token
node index.js
```

Atau langsung ganti di `index.js`:
```js
const bot = new FazzGram('YOUR_BOT_TOKEN_HERE');
```

## Fitur & Commands

| Command | Deskripsi | Contoh |
|---------|-----------|--------|
| `/start` | Intro bot | `/start` |
| `/help` | Panduan lengkap | `/help` |
| `/ping <host>` | Ping check dari multi-node | `/ping google.com` |
| `/http <url>` | HTTP status & response time | `/http https://example.com` |
| `/tcp <host:port>` | TCP connection check | `/tcp google.com:443` |
| `/udp <host:port>` | UDP port check | `/udp 8.8.8.8:53` |
| `/dns <domain>` | DNS lookup (A, AAAA, TTL) | `/dns cloudflare.com` |
| `/check <host>` | All-in-one dengan inline keyboard | `/check google.com` |
| `/nodes` | Daftar semua node tersedia | `/nodes` |
| `/result <id>` | Ambil hasil by request ID | `/result 806df9` |

## Custom Max Nodes

Tambahkan angka di akhir command (default: 5, max: 15):
```
/ping google.com 10
/http https://site.com 8
```
