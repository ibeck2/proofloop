// Local encoder for the fixed recruitment URL, adapted from admissionCode.
// Version 8 M, ASCII byte mode. QR artwork and URLs never go to an outside service.
const size = 49;
function times(a: number, b: number) {
  let result = 0;
  while (b) {
    if (b & 1) result ^= a;
    b >>= 1;
    a = (a << 1) ^ (a & 0x80 ? 0x11d : 0);
  }
  return result;
}


function encodeWords(url: string) {
  // 154 data bytes split into 38, 38, 39, 39. Each has 22 check bytes.
  const bytes = [0x40 | (url.length >> 4)];
  let low = url.length & 15;
  for (let i=0;i<url.length;i++) {
    const b = url.charCodeAt(i);
    bytes.push((low << 4) | (b >> 4));
    low = b & 15;
  }
  bytes.push(low << 4);
  let pad = 0xec;
  while (bytes.length < 154) {
    bytes.push(pad);
    pad ^= 0xec ^ 0x11;
  }
  const blocks = [bytes.slice(0,38),bytes.slice(38,76),bytes.slice(76,115),bytes.slice(115)];
  let divisor = [1];
  let alpha = 1;
  for (let i = 0; i < 22; i++) {
    const next = [...divisor, 0];
    divisor.forEach((v, j) => { next[j + 1] ^= times(v, alpha); });
    divisor = next;
    alpha = times(alpha, 2);
  }

  const checks = blocks.map(data=>{
    const check = Array<number>(22).fill(0);
    for (const word of data) {
      const factor = word ^ check[0];
      check.copyWithin(0,1);
      check[21] = 0;
      for(let i=0;i<22;i++)check[i] ^= times(divisor[i + 1],factor);
    }
    return check;
  });
  const bits:number[]=[];
  for (const group of [blocks,checks]) {
    for (let i=0;i<group[3].length;i++) {
      for (const block of group) {
        if (i<block.length) for(let j=7;j>=0;j--)bits.push((block[i]>>j)&1);
      }
    }
  }
  return bits;
}

function maskAt(x: number, y: number, mask: number) {
  const p = x * y;
  const masks = [
    (x + y) % 2, y % 2, x % 3, (x + y) % 3,
    (Math.floor(y / 2) + Math.floor(x / 3)) % 2,
    p % 2 + p % 3, (p % 2 + p % 3) % 2, ((x + y) % 2 + p % 3) % 2,
  ];
  return masks[mask] === 0;
}

function matrix(bits: number[], mask: number) {
  const grid = Array.from({length: size}, () => Array<number>(size).fill(-1));
  for (let i = 0; i < size; i++) grid[6][i] = grid[i][6] = 1 - i % 2;
  const square = (cx: number, cy: number, radius: number, fill: (d:number) => boolean) => {
    for (let y = Math.max(0, cy-radius); y <= Math.min(size-1, cy+radius); y++) {
      for (let x = Math.max(0, cx-radius); x <= Math.min(size-1, cx+radius); x++) {
        grid[y][x] = Number(fill(Math.max(Math.abs(y-cy), Math.abs(x-cx))));
      }
    }
  };

  for (const [x,y] of [[3,3],[size-4,3],[3,size-4]]) square(x,y,4,d => d === 3 || d < 2);
  for (const [x,y] of [[6,24],[24,6],[24,24],[42,24],[24,42],[42,42]]) square(x,y,2,d => d !== 1);
  const versionInfo = 0x085bc;
  for(let i=0;i<18;i++){
    const x=size-11+i%3,y=Math.floor(i/3);
    grid[y][x]=grid[x][y]=(versionInfo>>i)&1;
  }

  // Level M has format prefix 00. Place two copies of its encoded format bits.
  let raw = mask << 10;
  for (let i = 14; i >= 10; i--) if ((raw >> i) & 1) raw ^= 0x537 << (i - 10);
  const format = ((mask << 10) | raw) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const value = (format >> i) & 1;
    if (i < 8) {
      grid[i < 6 ? i : i+1][8] = value;
      grid[8][size-i-1] = value;
    } else {
      grid[8][i === 8 ? 7 : 14-i] = value;
      grid[size-15+i][8] = value;
    }
  }
  grid[size-8][8] = 1;

  let n = 0;
  let up = true;
  for (let r = size-1; r > 0; r -= 2) {
    if (r === 6) r--;
    for (let i = 0; i < size; i++) {
      const y = up ? size-1-i : i;
      for (let x = r; x >= r-1; x--) {
        if (grid[y][x] < 0) grid[y][x] = bits[n++] ^ Number(maskAt(x,y,mask));
      }
    }
    up = !up;
  }
  if (n !== bits.length) throw new Error("QR layout mismatch");
  return grid;
}

function penalty(grid: number[][]) {
  let score = 0;
  let black = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const here = grid[y][x];
      black += here;
      if (x && y && grid[y-1][x]===here && grid[y][x-1]===here && grid[y-1][x-1]===here) score += 3;
    }
    for (const row of [grid[y], grid.map(r=>r[y])]) {
      let run = 1;
      const line = row.join("");
      for (let i = 0; i < size; i++) {
        if (i) run = row[i] === row[i-1] ? run+1 : 1;
        if (run >= 5) score += run === 5 ? 3 : 1;
        if (line.startsWith("00001011101",i) || line.startsWith("10111010000",i)) score += 40;
      }
    }
  }
  return score + 10 * Math.floor(Math.abs(black * 100 / (size*size) - 50) / 5);
}


export function reachMatrix(url:string):number[][]|null {
  if (url.length>152||!/^[!-~]+$/.test(url))return null;
  const bits = encodeWords(url);
  let best = matrix(bits,0);
  let cost = penalty(best);
  for(let i=1;i<=7;i++){
    const candidate = matrix(bits,i);
    const value = penalty(candidate);
    if (value < cost) {
      best = candidate;
      cost = value;
    }
  }
  return best;
}
