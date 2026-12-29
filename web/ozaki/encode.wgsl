// A and B arrive row-major as unmodified little-endian binary64 words.
// A group represents one row of A or one column of B.
@group(0) @binding(1) var<storage,read> left: array<vec2u>;
@group(0) @binding(2) var<storage,read> right: array<vec2u>;
@group(0) @binding(3) var<storage,read_write> scales: array<u32>;
@group(0) @binding(4) var<storage,read_write> packed: array<u32>;
@group(0) @binding(5) var<storage,read_write> loss: atomic<u32>;

fn loadBits(axis:u32, p:u32) -> vec2u {
    if p < d.k {
        if axis < d.m { return left[axis*d.k+p]; }
        if axis >= d.pm && axis-d.pm < d.n { return right[p*d.n+(axis-d.pm)]; }
    }
    return vec2u(0);
}

var<workgroup> maximum: array<u32,64>;
@compute @workgroup_size(64)
fn scale(@builtin(workgroup_id) group:vec3u, @builtin(local_invocation_index) i:u32) {
    var e = 0u;
    for (var p=i; p<d.k; p+=64u) {
        e = max(e, (loadBits(group.x,p).y >> 20u) & 2047u);
    }
    maximum[i]=e;
    workgroupBarrier();
    for (var s=32u; s!=0u; s>>=1u) {
        if i<s { maximum[i] = max(maximum[i],maximum[i+s]); }
        workgroupBarrier();
    }
    if i==0u { scales[group.x] = maximum[0]; }
}

// Four consecutive K elements in parallel. Shift the full significand right
// by its exponent gap. A gap >= 53 drops all bits. Signed zero stays zero.
@compute @workgroup_size(8,8)
fn encode(@builtin(global_invocation_id) id:vec3u) {
    let axis=id.x;
    let p=id.y*4u;
    let a=loadBits(axis,p);
    let b=loadBits(axis,p+1u);
    let c=loadBits(axis,p+2u);
    let f=loadBits(axis,p+3u);
    let lo=vec4u(a.x,b.x,c.x,f.x);
    let hi=vec4u(a.y,b.y,c.y,f.y);
    let e=(hi>>vec4u(20)) & vec4u(2047);
    let gap=min(vec4u(scales[axis])-e, vec4u(53));
    let t=gap & vec4u(31);
    let mantissa=select(vec4u(0), (hi & vec4u(0xfffff)) | vec4u(0x100000), e!=vec4u(0));
    // Do not infer exactness from the size of the final dot product.
    // Record even a single significant bit discarded by either operand.
    let mask=(vec4u(1)<<t)-vec4u(1);
    let dropped=select(lo & mask,lo | (mantissa & mask),gap>=vec4u(32));
    if any(dropped!=vec4u(0)) { atomicOr(&loss,1u); }
    let upper=mantissa >> t;
    let crossWord=select(mantissa << ((vec4u(32)-t) & vec4u(31)), vec4u(0), t==vec4u(0));
    let low=select((lo>>t) | crossWord, upper, gap>=vec4u(32));
    let high=select(upper, vec4u(0), gap>=vec4u(32));
    let negative=(hi>>vec4u(31))!=vec4u(0);
    let bottom=low & vec4u(65535);
    let middle=low >> vec4u(16);
    let base=id.y*d.axes+axis;
    // ENCODE_CHANNELS
}
