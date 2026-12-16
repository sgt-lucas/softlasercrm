// Monta um arquivo ZIP simples (sem pastas vazias, sem senha) a partir de uma lista de arquivos.
// Usado no "pacote do contador". Sem dependências: deflate do próprio Node.
import zlib from 'node:zlib';

const TABELA = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = TABELA[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Data e hora no formato do MS-DOS (o que o ZIP usa).
function dosData(d) {
  const t = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { t, dt };
}

// arquivos: [{ nome: 'pasta/arquivo.pdf', conteudo: Buffer|string }]
export function montarZip(arquivos, quando = new Date()) {
  const { t, dt } = dosData(quando);
  const partes = []; const central = []; let pos = 0;
  const usados = new Set();
  for (const a of arquivos) {
    let nome = String(a.nome).replace(/\\/g, '/').replace(/^\/+/, '').replace(/\.\.+/g, '.');
    // Nomes repetidos ganham um número no fim, para nenhum arquivo sumir.
    if (usados.has(nome)) { const m = /^(.*?)(\.[^./]*)?$/.exec(nome); let i = 2; while (usados.has(`${m[1]} (${i})${m[2] || ''}`)) i++; nome = `${m[1]} (${i})${m[2] || ''}`; }
    usados.add(nome);
    const nomeBuf = Buffer.from(nome, 'utf8');
    const dados = Buffer.isBuffer(a.conteudo) ? a.conteudo : Buffer.from(String(a.conteudo), 'utf8');
    const comp = zlib.deflateRawSync(dados);
    const usar = comp.length < dados.length;
    const corpo = usar ? comp : dados;
    const crc = crc32(dados);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); // UTF-8
    local.writeUInt16LE(usar ? 8 : 0, 8); local.writeUInt16LE(t, 10); local.writeUInt16LE(dt, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(corpo.length, 18); local.writeUInt32LE(dados.length, 22);
    local.writeUInt16LE(nomeBuf.length, 26); local.writeUInt16LE(0, 28);
    partes.push(local, nomeBuf, corpo);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(usar ? 8 : 0, 10); c.writeUInt16LE(t, 12); c.writeUInt16LE(dt, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(corpo.length, 20); c.writeUInt32LE(dados.length, 24);
    c.writeUInt16LE(nomeBuf.length, 28); c.writeUInt32LE(pos, 42);
    central.push(c, nomeBuf);
    pos += 30 + nomeBuf.length + corpo.length;
  }
  const cen = Buffer.concat(central);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(arquivos.length, 8); fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(cen.length, 12); fim.writeUInt32LE(pos, 16);
  return Buffer.concat([...partes, cen, fim]);
}
