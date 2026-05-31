const { FazzGram, Markup } = require('fazzgram');
const https = require('https');
const http = require('http');

const bot = new FazzGram(process.env.BOT_TOKEN || 'YOUR_BOT_TOKEN_HERE');

// ─── Helper: HTTP Request ──────────────────────────────────────────────────────
function fetchJSON(url) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    mod.get(url, { headers: { Accept: 'application/json' } }, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch { reject(new Error('Invalid JSON')); }
      });
    }).on('error', reject);
  });
}

// ─── Helper: Poll Check Result (retry hingga semua node selesai) ───────────────
async function pollResult(requestId, maxRetries = 10, interval = 2000) {
  for (let i = 0; i < maxRetries; i++) {
    const result = await fetchJSON(`https://check-host.net/check-result/${requestId}`);
    const allDone = Object.values(result).every((v) => v !== null);
    if (allDone) return result;
    await new Promise((r) => setTimeout(r, interval));
  }
  return await fetchJSON(`https://check-host.net/check-result/${requestId}`);
}

// ─── Helper: Format Ping Result ───────────────────────────────────────────────
function formatPingResult(nodeKey, data) {
  const shortNode = nodeKey.replace('.node.check-host.net', '');
  if (!data) return `❓ <b>${shortNode}</b>: masih memproses...`;
  if (!data[0] || data[0][0] === null) return `❌ <b>${shortNode}</b>: gagal resolve domain`;

  const pings = data[0];
  const results = pings.map((p) => {
    if (!p) return '⚠️';
    if (p[0] === 'OK') return `✅ ${(p[1] * 1000).toFixed(1)}ms`;
    if (p[0] === 'TIMEOUT') return `⏱️ Timeout`;
    if (p[0] === 'MALFORMED') return `⚠️ Malformed`;
    return `❓ ${p[0]}`;
  });
  return `📍 <b>${shortNode}</b>: ${results.join(' | ')}`;
}

// ─── Helper: Format HTTP Result ───────────────────────────────────────────────
function formatHttpResult(nodeKey, data) {
  const shortNode = nodeKey.replace('.node.check-host.net', '');
  if (!data) return `❓ <b>${shortNode}</b>: masih memproses...`;
  if (!data[0]) return `❌ <b>${shortNode}</b>: tidak ada data`;

  const [ok, time, msg, code, ip] = data[0];
  const icon = ok === 1 ? '✅' : '❌';
  const timeStr = time ? `${(time * 1000).toFixed(0)}ms` : 'N/A';
  const codeStr = code ? `[${code}]` : '';
  return `${icon} <b>${shortNode}</b>: ${msg} ${codeStr} • ${timeStr}${ip ? ` • ${ip}` : ''}`;
}

// ─── Helper: Format TCP Result ────────────────────────────────────────────────
function formatTcpResult(nodeKey, data) {
  const shortNode = nodeKey.replace('.node.check-host.net', '');
  if (!data) return `❓ <b>${shortNode}</b>: masih memproses...`;
  if (!data[0]) return `❌ <b>${shortNode}</b>: tidak ada data`;

  const item = data[0];
  if (item.error) return `❌ <b>${shortNode}</b>: ${item.error}`;
  return `✅ <b>${shortNode}</b>: Connected • ${(item.time * 1000).toFixed(1)}ms • ${item.address}`;
}

// ─── Helper: Format DNS Result ────────────────────────────────────────────────
function formatDnsResult(nodeKey, data) {
  const shortNode = nodeKey.replace('.node.check-host.net', '');
  if (!data) return `❓ <b>${shortNode}</b>: masih memproses...`;
  if (!data[0]) return `❌ <b>${shortNode}</b>: tidak ada data`;

  const item = data[0];
  if (item.error) return `❌ <b>${shortNode}</b>: ${item.error}`;
  const aRec = item.A?.join(', ') || '-';
  const aaaa = item.AAAA?.join(', ') || '-';
  const ttl = item.TTL ?? 'N/A';
  return `✅ <b>${shortNode}</b>\n   IPv4: <code>${aRec}</code>\n   IPv6: <code>${aaaa}</code>\n   TTL: ${ttl}s`;
}

// ─── Helper: Format UDP Result ────────────────────────────────────────────────
function formatUdpResult(nodeKey, data) {
  const shortNode = nodeKey.replace('.node.check-host.net', '');
  if (!data) return `❓ <b>${shortNode}</b>: masih memproses...`;
  if (!data[0]) return `❌ <b>${shortNode}</b>: tidak ada data`;

  const item = data[0];
  if (item.error) return `❌ <b>${shortNode}</b>: ${item.error}`;
  return `✅ <b>${shortNode}</b>: ${item.time ? `${(item.time * 1000).toFixed(1)}ms` : 'OK'}`;
}

// ─── Helper: Kirim hasil dengan safe parse ────────────────────────────────────
async function sendResult(ctx, lines, header) {
  const text = `${header}\n\n${lines.join('\n')}`;
  await ctx.replyHTML(text.length > 4096 ? text.substring(0, 4090) + '...' : text);
}

// ─── Helper: Dapatkan list nodes ──────────────────────────────────────────────
async function getNodes() {
  const data = await fetchJSON('https://check-host.net/nodes/hosts');
  return data.nodes || {};
}

// ─── Fungsi utama check ───────────────────────────────────────────────────────
async function doCheck(ctx, type, host, maxNodes = 5) {
  const typeConfig = {
    ping: { label: '🏓 Ping Check', emoji: '🏓', formatter: formatPingResult },
    http: { label: '🌐 HTTP Check', emoji: '🌐', formatter: formatHttpResult },
    tcp:  { label: '🔌 TCP Check',  emoji: '🔌', formatter: formatTcpResult },
    dns:  { label: '🔍 DNS Check',  emoji: '🔍', formatter: formatDnsResult },
    udp:  { label: '📡 UDP Check',  emoji: '📡', formatter: formatUdpResult },
  };

  const cfg = typeConfig[type];
  if (!cfg) return ctx.reply('❌ Tipe check tidak valid.');

  await ctx.typing();
  const waitMsg = await ctx.replyHTML(
    `⏳ <b>${cfg.label}</b>\n🔗 Host: <code>${host}</code>\n\nMenginisiasi check dari ${maxNodes} node...`
  );

  try {
    const initData = await fetchJSON(
      `https://check-host.net/check-${type}?host=${encodeURIComponent(host)}&max_nodes=${maxNodes}`
    );

    if (!initData.ok) {
      return ctx.replyHTML(`❌ Gagal memulai check.\n<code>${JSON.stringify(initData)}</code>`);
    }

    const { request_id, permanent_link, nodes } = initData;
    const nodeList = Object.keys(nodes).map((k) => {
      const [cc, country, city] = nodes[k];
      return `  • ${city}, ${country} [${cc.toUpperCase()}]`;
    }).join('\n');

    await ctx.replyHTML(
      `${cfg.emoji} <b>${cfg.label}</b>\n` +
      `🔗 Host: <code>${host}</code>\n` +
      `🆔 ID: <code>${request_id}</code>\n\n` +
      `📌 Node yang digunakan:\n${nodeList}\n\n` +
      `⏳ Menunggu hasil...`
    );

    // Poll result
    await new Promise((r) => setTimeout(r, 3000));
    const result = await pollResult(request_id);

    const lines = Object.entries(result).map(([nodeKey, data]) =>
      cfg.formatter(nodeKey, data)
    );

    const header =
      `${cfg.emoji} <b>${cfg.label} — Selesai</b>\n` +
      `🔗 Host: <code>${host}</code>\n` +
      `🔗 <a href="${permanent_link}">Lihat Detail Online</a>`;

    await sendResult(ctx, lines, header);
  } catch (err) {
    await ctx.replyHTML(`❌ Error: <code>${err.message}</code>`);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// COMMANDS
// ═══════════════════════════════════════════════════════════════════════════════

// /start
bot.command('start', (ctx) => {
  const name = ctx.from?.first_name || 'User';
  ctx.replyHTML(
    `👋 Halo, <b>${name}</b>!\n\n` +
    `🤖 <b>CheckHost Bot</b> — powered by <i>check-host.net</i>\n\n` +
    `Gunakan perintah berikut:\n\n` +
    `🏓 /ping &lt;host&gt; — Ping check\n` +
    `🌐 /http &lt;url&gt; — HTTP check\n` +
    `🔌 /tcp &lt;host:port&gt; — TCP port check\n` +
    `📡 /udp &lt;host:port&gt; — UDP port check\n` +
    `🔍 /dns &lt;domain&gt; — DNS lookup\n` +
    `📋 /nodes — Daftar semua node\n` +
    `ℹ️ /help — Bantuan lengkap\n\n` +
    `Contoh: <code>/ping google.com</code>`
  );
});

// /help
bot.command('help', (ctx) => {
  ctx.replyHTML(
    `📖 <b>Panduan Lengkap CheckHost Bot</b>\n\n` +

    `<b>🏓 Ping Check</b>\n` +
    `<code>/ping &lt;host&gt;</code>\n` +
    `Cek latency ke host dari beberapa negara.\n` +
    `Contoh: <code>/ping google.com</code>\n\n` +

    `<b>🌐 HTTP Check</b>\n` +
    `<code>/http &lt;url&gt;</code>\n` +
    `Cek apakah website dapat diakses (status code, response time).\n` +
    `Contoh: <code>/http https://example.com</code>\n\n` +

    `<b>🔌 TCP Check</b>\n` +
    `<code>/tcp &lt;host:port&gt;</code>\n` +
    `Cek koneksi TCP ke port tertentu.\n` +
    `Contoh: <code>/tcp google.com:443</code>\n\n` +

    `<b>📡 UDP Check</b>\n` +
    `<code>/udp &lt;host:port&gt;</code>\n` +
    `Cek port UDP ke host.\n` +
    `Contoh: <code>/udp 8.8.8.8:53</code>\n\n` +

    `<b>🔍 DNS Check</b>\n` +
    `<code>/dns &lt;domain&gt;</code>\n` +
    `Lookup DNS dari berbagai node (IPv4, IPv6, TTL).\n` +
    `Contoh: <code>/dns cloudflare.com</code>\n\n` +

    `<b>📋 Nodes</b>\n` +
    `<code>/nodes</code> — Lihat semua node check-host.net\n\n` +

    `<b>⚙️ Custom Nodes</b>\n` +
    `Tambahkan jumlah node: <code>/ping google.com 10</code>\n` +
    `(default: 5, max: 15)`
  );
});

// /ping
bot.command('ping', async (ctx) => {
  const args = ctx.text?.split(' ').slice(1) || [];
  const host = args[0];
  const maxNodes = Math.min(parseInt(args[1]) || 5, 15);

  if (!host) return ctx.replyHTML('❌ Format: <code>/ping &lt;host&gt; [max_nodes]</code>\nContoh: <code>/ping google.com</code>');
  await doCheck(ctx, 'ping', host, maxNodes);
});

// /http
bot.command('http', async (ctx) => {
  const args = ctx.text?.split(' ').slice(1) || [];
  const host = args[0];
  const maxNodes = Math.min(parseInt(args[1]) || 5, 15);

  if (!host) return ctx.replyHTML('❌ Format: <code>/http &lt;url&gt; [max_nodes]</code>\nContoh: <code>/http https://google.com</code>');
  await doCheck(ctx, 'http', host, maxNodes);
});

// /tcp
bot.command('tcp', async (ctx) => {
  const args = ctx.text?.split(' ').slice(1) || [];
  const host = args[0];
  const maxNodes = Math.min(parseInt(args[1]) || 5, 15);

  if (!host) return ctx.replyHTML('❌ Format: <code>/tcp &lt;host:port&gt; [max_nodes]</code>\nContoh: <code>/tcp google.com:443</code>');
  await doCheck(ctx, 'tcp', host, maxNodes);
});

// /udp
bot.command('udp', async (ctx) => {
  const args = ctx.text?.split(' ').slice(1) || [];
  const host = args[0];
  const maxNodes = Math.min(parseInt(args[1]) || 5, 15);

  if (!host) return ctx.replyHTML('❌ Format: <code>/udp &lt;host:port&gt; [max_nodes]</code>\nContoh: <code>/udp 8.8.8.8:53</code>');
  await doCheck(ctx, 'udp', host, maxNodes);
});

// /dns
bot.command('dns', async (ctx) => {
  const args = ctx.text?.split(' ').slice(1) || [];
  const host = args[0];
  const maxNodes = Math.min(parseInt(args[1]) || 5, 15);

  if (!host) return ctx.replyHTML('❌ Format: <code>/dns &lt;domain&gt; [max_nodes]</code>\nContoh: <code>/dns cloudflare.com</code>');
  await doCheck(ctx, 'dns', host, maxNodes);
});

// /nodes — tampilkan daftar node + keyboard
bot.command('nodes', async (ctx) => {
  await ctx.typing();
  try {
    const nodes = await getNodes();
    const entries = Object.entries(nodes);

    // Group by country
    const byCountry = {};
    for (const [key, info] of entries) {
      const country = info.location[1];
      if (!byCountry[country]) byCountry[country] = [];
      byCountry[country].push({ key, ...info });
    }

    let text = `🌍 <b>Daftar Node Check-Host.net</b>\n`;
    text += `Total: <b>${entries.length} node</b>\n\n`;

    for (const [country, nodeList] of Object.entries(byCountry)) {
      text += `🏴 <b>${country}</b>\n`;
      for (const n of nodeList) {
        const shortKey = n.key.replace('.node.check-host.net', '');
        text += `  • <code>${shortKey}</code> — ${n.location[2]} | ${n.ip}\n`;
      }
      text += '\n';
    }

    // Split jika terlalu panjang
    if (text.length > 4096) {
      const parts = [];
      const lines = text.split('\n');
      let chunk = '';
      for (const line of lines) {
        if ((chunk + line).length > 3900) {
          parts.push(chunk);
          chunk = '';
        }
        chunk += line + '\n';
      }
      if (chunk) parts.push(chunk);

      for (const part of parts) {
        await ctx.replyHTML(part);
      }
    } else {
      await ctx.replyHTML(text);
    }
  } catch (err) {
    ctx.replyHTML(`❌ Gagal mengambil daftar node: <code>${err.message}</code>`);
  }
});

// /check — shortcut all-in-one dengan inline keyboard
bot.command('check', async (ctx) => {
  const args = ctx.text?.split(' ').slice(1) || [];
  const host = args[0];

  if (!host) {
    return ctx.replyHTML(
      '❌ Format: <code>/check &lt;host&gt;</code>\n' +
      'Bot akan menampilkan pilihan jenis check.\n' +
      'Contoh: <code>/check google.com</code>'
    );
  }

  const keyboard = Markup.inlineKeyboard([
    [
      Markup.button.callback('🏓 Ping', `do_ping:${host}`),
      Markup.button.callback('🌐 HTTP', `do_http:${host}`),
    ],
    [
      Markup.button.callback('🔌 TCP :80', `do_tcp:${host}:80`),
      Markup.button.callback('🔌 TCP :443', `do_tcp:${host}:443`),
    ],
    [
      Markup.button.callback('🔍 DNS', `do_dns:${host}`),
      Markup.button.callback('📡 UDP :53', `do_udp:${host}:53`),
    ],
  ]);

  await ctx.replyHTML(
    `🔧 <b>Quick Check</b>\n🔗 Host: <code>${host}</code>\n\nPilih jenis check:`,
    { reply_markup: keyboard.reply_markup }
  );
});

// Callback actions dari /check
bot.action(/^do_ping:(.+)$/, async (ctx) => {
  const host = ctx.match[1];
  await ctx.answerCallbackQuery('Memulai Ping Check...');
  await doCheck(ctx, 'ping', host);
});

bot.action(/^do_http:(.+)$/, async (ctx) => {
  const host = ctx.match[1];
  await ctx.answerCallbackQuery('Memulai HTTP Check...');
  await doCheck(ctx, 'http', host);
});

bot.action(/^do_tcp:(.+)$/, async (ctx) => {
  const host = ctx.match[1];
  await ctx.answerCallbackQuery('Memulai TCP Check...');
  await doCheck(ctx, 'tcp', host);
});

bot.action(/^do_dns:(.+)$/, async (ctx) => {
  const host = ctx.match[1];
  await ctx.answerCallbackQuery('Memulai DNS Check...');
  await doCheck(ctx, 'dns', host);
});

bot.action(/^do_udp:(.+)$/, async (ctx) => {
  const host = ctx.match[1];
  await ctx.answerCallbackQuery('Memulai UDP Check...');
  await doCheck(ctx, 'udp', host);
});

// /result — ambil hasil berdasarkan request_id
bot.command('result', async (ctx) => {
  const args = ctx.text?.split(' ').slice(1) || [];
  const requestId = args[0];

  if (!requestId) {
    return ctx.replyHTML('❌ Format: <code>/result &lt;request_id&gt;</code>');
  }

  await ctx.typing();
  try {
    const result = await fetchJSON(`https://check-host.net/check-result/${requestId}`);
    const text = JSON.stringify(result, null, 2);
    await ctx.replyHTML(
      `📊 <b>Hasil Check</b>\n🆔 ID: <code>${requestId}</code>\n\n<pre>${text.substring(0, 3800)}</pre>`
    );
  } catch (err) {
    ctx.replyHTML(`❌ Gagal: <code>${err.message}</code>`);
  }
});

// Global error handler
bot.catch((err, ctx) => {
  console.error('Bot error:', err.message);
  ctx?.replyHTML(`⚠️ Terjadi error internal.\n<code>${err.message}</code>`).catch(() => {});
});

// Launch
bot.launch();
console.log('✅ CheckHost Bot berjalan...');
