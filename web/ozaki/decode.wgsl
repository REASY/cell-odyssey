@group(0) @binding(1) var<storage,read> products: array<i32>;
@group(0) @binding(2) var<storage,read> scales: array<u32>;
@group(0) @binding(3) var<storage,read_write> outputBits: array<vec2u>;

// Four little-endian words, two's complement. Input limits ensure a
// nonzero result is a normal binary64 number, even after cancellation.
fn toBinary64(bits:vec4u, exponentSum:u32) -> vec2u {
    if all(bits==vec4u(0)) { return vec2u(0); }
    let sign=bits.w & 0x80000000u;
    var v=bits;
    if sign!=0u {
        v=~v;
        v.x+=1u;
        v.y+=u32(v.x==0u);
        v.z+=u32((v.x|v.y)==0u);
        v.w+=u32((v.x|v.y|v.z)==0u);
    }
    // Normalize the highest one into bit 127. The next 52 bits are
    // the fraction, then guard, then all remaining sticky bits.
    var top=127u;
    if (v.w|v.z)==0u { v=vec4u(0u,0u,v.xy); top-=64u; }
    if v.w==0u { v=vec4u(0u,v.xyz); top-=32u; }
    let shift=countLeadingZeros(v.w);
    if shift!=0u {
        v=(v<<vec4u(shift)) | (vec4u(0u,v.xyz)>>vec4u(32u-shift));
    }
    let lo=(v.w<<21u) | (v.z>>11u);
    let roundUp=(v.z & 1024u)!=0u && ((v.z & 1023u) | v.x | v.y | (lo & 1u))!=0u;
    let rounded=lo+u32(roundUp);
    // Both input exponent fields are biased. Remove one bias and two
    // 52-bit shifts. The implicit leading one supplies one exponent unit.
    let hi=((exponentSum+top-shift-1128u)<<20u)+(v.w>>11u)+u32(rounded<lo);
    return vec2u(rounded,hi|sign);
}

@compute @workgroup_size(8,8)
fn decode(@builtin(global_invocation_id) id:vec3u) {
    if id.x>=d.n || id.y>=d.m { return; }
    let base=id.y*d.pn+id.x;
    var even=vec4i(0);
    var odd=vec4i(0);
    var estimate=0u;
    // RECONSTRUCT_CHANNELS

    // Rounded sum of the channel fractions. Error below 16/65536,
    // |exact dot|/P < 1/8, so this identifies the unique signed lift.
    let quotient=i32((estimate+32768u)>>16u);
    // SUBTRACT_PRODUCT
    var words=vec4u(0);
    var carry=0i;
    for(var i=0u; i<4u; i++) {
        let a=even[i]+carry;
        let b=odd[i]+(a>>16u);
        words[i]=(u32(a)&65535u) | (u32(b)<<16u);
        carry=b>>16u;
    }
    outputBits[id.y*d.n+id.x]=toBinary64(words,scales[id.y]+scales[d.pm+id.x]);
}
