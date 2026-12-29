// Generate only constant arithmetic. No f64 -> f32 conversion at any stage.
export const primes = [
  251, 241, 239, 233, 229, 227, 223, 211, 199, 197, 193, 191, 181, 179, 173, 167,
];
const P = primes.reduce((p, m) => p * BigInt(m), 1n);
export const maxK = 16384;
if (P <= 8n * BigInt(maxK) * (1n << 106n) || P >= 1n << 124n)
  throw Error('Invalid reconstruction range');

const header = `
struct Shape { m:u32,k:u32,n:u32,pm:u32,pn:u32,quads:u32,axes:u32,plane:u32 }
@group(0) @binding(0) var<uniform> d:Shape;
`;
function encode(p, i) {
  return `{
    let r=(bottom + middle*${65536 % p}u + high*${4294967296 % p}u) % vec4u(${p});
    let v=select(r,vec4u(${p})-r,negative);
    let u=select(v,v-vec4u(${p}),v>vec4u(${p >> 1})) & vec4u(255);
    packed[base+${i}u*d.plane]=u.x | (u.y<<8u) | (u.z<<16u) | (u.w<<24u);
  }`;
}
function limbs(x, odd) {
  const words = [0, 1, 2, 3].map((j) => Number((x >> BigInt(32 * j + 16 * odd)) & 65535n));
  return 'vec4i(' + words.join(',') + ')';
}
function reconstruct(p, i) {
  const partial = P / BigInt(p);
  const inverse = Array.from({ length: p }, (_, j) => j).find(
    (j) => (BigInt(j) * partial) % BigInt(p) === 1n,
  );
  if (inverse === undefined) throw Error('Non-coprime channel ' + p);
  return `{
    let s=products[base+${i}u*d.pm*d.pn];
    let w=(((s % ${p}) + ${p})*${inverse}) % ${p};
    estimate+=(u32(w)<<16u)/${p}u;
    even+=w*${limbs(partial, 0)};
    odd+=w*${limbs(partial, 1)};
  }`;
}

const scalar = `
fn signedDot(a:u32,b:u32)->i32 {
  let shifts=vec4u(24,16,8,0);
  let x=bitcast<vec4i>(vec4u(a)<<shifts)>>vec4u(24);
  let y=bitcast<vec4i>(vec4u(b)<<shifts)>>vec4u(24);
  let p=x*y;
  return p.x+p.y+p.z+p.w;
}`;
export function shaders(sources, packed) {
  const dot = packed ? 'dot4I8Packed' : 'signedDot';
  const components = [...'xyzw'];
  const lines = components.map(
    (a, i) =>
      'z' +
      i +
      '+=vec4i(' +
      components.map((b) => dot + '(a.' + a + ',b.' + b + ')').join(',') +
      ');',
  );
  return [
    header + sources.encode.replace('// ENCODE_CHANNELS', primes.map(encode).join('\n')),
    header +
      sources.multiply
        .replace('// SIGNED_DOT', packed ? '' : scalar)
        .replace('// ACCUMULATE', lines.join('\n')),
    header +
      sources.decode
        .replace('// RECONSTRUCT_CHANNELS', primes.map(reconstruct).join('\n'))
        .replace(
          '// SUBTRACT_PRODUCT',
          `even-=quotient*${limbs(P, 0)}; odd-=quotient*${limbs(P, 1)};`,
        ),
  ];
}
