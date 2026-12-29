@group(0) @binding(1) var<storage,read> packed: array<vec4u>;
@group(0) @binding(2) var<storage,read_write> products: array<vec4i>;

// 32x32 outputs per workgroup, 4x4 register tile per invocation.
// The third dispatch dimension evaluates the 16 independent channels.
var<workgroup> tileA: array<vec4u,64>;
var<workgroup> tileB: array<vec4u,64>;

// SIGNED_DOT

@compute @workgroup_size(8,8)
fn multiply(@builtin(workgroup_id) group:vec3u, @builtin(local_invocation_id) lane:vec3u) {
    let row=group.y*8u;
    let col=group.x*8u;
    let i=lane.y*8u+lane.x;
    var z0=vec4i(0);
    var z1=vec4i(0);
    var z2=vec4i(0);
    var z3=vec4i(0);
    for (var t=0u; t<d.quads; t+=8u) {
        let base=((group.z*d.quads+t+lane.y)*d.axes)/4u + lane.x;
        tileA[i]=packed[base+row];
        tileB[i]=packed[base+d.pm/4u+col];
        workgroupBarrier();
        for (var p=0u; p<8u; p++) {
            let a=tileA[p*8u+lane.y];
            let b=tileB[p*8u+lane.x];
            // ACCUMULATE
        }
        workgroupBarrier();
    }
    let stride=d.pn/4u;
    let destination=(group.z*d.pm+(row+lane.y)*4u)*stride+col+lane.x;
    products[destination]=z0;
    products[destination+stride]=z1;
    products[destination+2u*stride]=z2;
    products[destination+3u*stride]=z3;
}
