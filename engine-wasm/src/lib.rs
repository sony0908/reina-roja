//! Reina Roja — Motor Procedural Isométrico Infinito (Rust -> WebAssembly)
//! Cero dependencias externas: compila en segundos directo a `wasm32-unknown-unknown`.

const HALF_W: f32 = 12.0;
const HALF_H: f32 = 6.0;
const ELEV_H: f32 = 7.4;
const MAX_ELEV: f32 = 22.0;

const BAYER4: [[f32; 4]; 4] = [
    [0.5 / 16.0, 8.5 / 16.0, 2.5 / 16.0, 10.5 / 16.0],
    [12.5 / 16.0, 4.5 / 16.0, 14.5 / 16.0, 6.5 / 16.0],
    [3.5 / 16.0, 11.5 / 16.0, 1.5 / 16.0, 9.5 / 16.0],
    [15.5 / 16.0, 7.5 / 16.0, 13.5 / 16.0, 5.5 / 16.0],
];

// Rampas de color otoñales desaturadas (tierras vírgenes)
const RAMP_OCEAN: [[u8; 3]; 6] = [
    [40, 58, 70], [51, 73, 87], [64, 88, 102],
    [80, 105, 118], [100, 124, 135], [124, 146, 154],
];
const RAMP_WET_COAST: [[u8; 3]; 5] = [
    [66, 65, 57], [84, 82, 71], [103, 99, 86], [122, 117, 101], [141, 136, 118],
];
const RAMP_SAND: [[u8; 3]; 5] = [
    [116, 110, 91], [139, 132, 109], [161, 153, 128], [181, 173, 146], [199, 191, 165],
];
const RAMP_OCHRE: [[u8; 3]; 6] = [
    [121, 104, 56], [146, 128, 69], [173, 154, 84],
    [198, 180, 101], [217, 200, 122], [230, 215, 145],
];
const RAMP_AMBER: [[u8; 3]; 5] = [
    [112, 88, 52], [136, 109, 63], [161, 132, 76], [185, 156, 92], [205, 178, 112],
];
const RAMP_OLIVE: [[u8; 3]; 6] = [
    [54, 67, 45], [69, 85, 55], [86, 104, 67],
    [107, 124, 81], [128, 143, 98], [148, 161, 115],
];
const RAMP_HIGHLAND: [[u8; 3]; 5] = [
    [38, 49, 36], [50, 63, 45], [64, 78, 55], [81, 94, 68], [99, 110, 82],
];
const RAMP_CLIFF: [[u8; 3]; 6] = [
    [40, 35, 30], [54, 47, 40], [70, 61, 51],
    [88, 77, 65], [109, 96, 81], [129, 115, 98],
];
const RAMP_PEAK: [[u8; 3]; 6] = [
    [64, 62, 57], [84, 81, 75], [107, 103, 95],
    [132, 128, 118], [158, 154, 143], [184, 180, 169],
];

struct TreePal {
    out: [u8; 3],
    dark: [u8; 3],
    mid: [u8; 3],
    hi: [u8; 3],
}

const TREE_PALS: [TreePal; 4] = [
    TreePal { out: [24, 31, 25], dark: [36, 48, 35], mid: [52, 69, 47], hi: [75, 94, 62] },
    TreePal { out: [31, 38, 28], dark: [52, 65, 43], mid: [76, 92, 59], hi: [108, 124, 79] },
    TreePal { out: [54, 44, 24], dark: [122, 95, 42], mid: [176, 141, 56], hi: [216, 184, 86] },
    TreePal { out: [56, 32, 24], dark: [116, 59, 41], mid: [158, 86, 52], hi: [194, 120, 70] },
];

#[derive(Clone, Copy)]
enum RampId {
    WetCoast,
    Sand,
    Ochre,
    Amber,
    Olive,
    Highland,
    Cliff,
    Peak,
}

#[inline(always)]
fn clamp_f(v: f32, lo: f32, hi: f32) -> f32 {
    if v < lo { lo } else if v > hi { hi } else { v }
}

#[inline(always)]
fn smoothstep(a: f32, b: f32, x: f32) -> f32 {
    let t = clamp_f((x - a) / (b - a), 0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

#[inline(always)]
fn hash2d(ix: i32, iy: i32, seed: i32) -> f32 {
    let mut n = ix.wrapping_mul(374_761_393)
        .wrapping_add(iy.wrapping_mul(668_265_263))
        .wrapping_add(seed.wrapping_mul(1_442_695_041));
    n = (n ^ ((n as u32) >> 13) as i32).wrapping_mul(1_274_126_177);
    let u = (n as u32) ^ ((n as u32) >> 16);
    (u as f32) * (1.0 / 4_294_967_295.0)
}

#[inline(always)]
fn smooth_noise(x: f32, y: f32, seed: i32) -> f32 {
    let fx_floor = x.floor();
    let fy_floor = y.floor();
    let ix = fx_floor as i32;
    let iy = fy_floor as i32;
    let fx = x - fx_floor;
    let fy = y - fy_floor;
    let ux = fx * fx * (3.0 - 2.0 * fx);
    let uy = fy * fy * (3.0 - 2.0 * fy);
    let a = hash2d(ix, iy, seed);
    let b = hash2d(ix + 1, iy, seed);
    let c = hash2d(ix, iy + 1, seed);
    let d = hash2d(ix + 1, iy + 1, seed);
    a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

#[inline(always)]
fn fbm(x: f32, y: f32, seed: i32, octaves: i32) -> f32 {
    let mut val = 0.0f32;
    let mut amp = 0.5f32;
    let mut freq = 1.0f32;
    let mut norm = 0.0f32;
    let mut i = 0;
    while i < octaves {
        val += smooth_noise(x * freq, y * freq, seed + i * 97) * amp;
        norm += amp;
        amp *= 0.5;
        freq *= 2.03;
        i += 1;
    }
    val / norm
}

#[inline(always)]
fn pick_slice(ramp: &[[u8; 3]], v: f32, px: i32, py: i32) -> [u8; 3] {
    let clamped = clamp_f(v, 0.0, 0.999);
    let max_i = ramp.len() - 1;
    let scaled = clamped * (max_i as f32);
    let lo = scaled as usize;
    let frac = scaled - (lo as f32);
    let bayer = BAYER4[(py & 3) as usize][(px & 3) as usize];
    let idx = if frac > bayer && lo < max_i { lo + 1 } else { lo };
    ramp[idx]
}

#[inline(always)]
fn pick_ramp(id: RampId, v: f32, px: i32, py: i32) -> [u8; 3] {
    match id {
        RampId::WetCoast => pick_slice(&RAMP_WET_COAST, v, px, py),
        RampId::Sand => pick_slice(&RAMP_SAND, v, px, py),
        RampId::Ochre => pick_slice(&RAMP_OCHRE, v, px, py),
        RampId::Amber => pick_slice(&RAMP_AMBER, v, px, py),
        RampId::Olive => pick_slice(&RAMP_OLIVE, v, px, py),
        RampId::Highland => pick_slice(&RAMP_HIGHLAND, v, px, py),
        RampId::Cliff => pick_slice(&RAMP_CLIFF, v, px, py),
        RampId::Peak => pick_slice(&RAMP_PEAK, v, px, py),
    }
}

#[derive(Clone, Copy)]
pub struct Sample {
    pub is_water: u8,
    pub h: f32,
    pub depth: f32,
    pub shore_dist: f32,
    pub moisture: f32,
    pub meadow: f32,
    pub forest: f32,
}

#[inline]
pub fn sample_terrain(gx: f32, gy: f32, seed: i32) -> Sample {
    let wx = gx + (fbm(gx * 0.016, gy * 0.016, seed + 31, 3) - 0.5) * 32.0;
    let wy = gy + (fbm(gx * 0.016, gy * 0.016, seed + 73, 3) - 0.5) * 32.0;

    let cont_macro = fbm(wx * 0.0082, wy * 0.0082, seed + 101, 4);
    let cont_mid = fbm(wx * 0.022, wy * 0.022, seed + 157, 3);
    let cont_fine = smooth_noise(gx * 0.065, gy * 0.065, seed + 193);
    let land_raw = cont_macro * 0.68 + cont_mid * 0.24 + cont_fine * 0.08;

    let river_wx = gx + (fbm(gx * 0.024, gy * 0.024, seed + 349, 2) - 0.5) * 20.0;
    let river_wy = gy + (fbm(gx * 0.024, gy * 0.024, seed + 389, 2) - 0.5) * 20.0;
    let river_field = (fbm(river_wx * 0.0125, river_wy * 0.0125, seed + 431, 3) - 0.5).abs();
    let river_width = 0.026 + smoothstep(0.46, 0.34, land_raw) * 0.024;
    let river_carve = smoothstep(river_width * 2.4, 0.0, river_field) * smoothstep(0.68, 0.44, land_raw);

    let land_mask = (land_raw - 0.425) - river_carve * 0.24;
    if land_mask <= 0.0 {
        return Sample {
            is_water: 1,
            h: 0.0,
            depth: clamp_f(-land_mask * 4.2, 0.05, 1.0),
            shore_dist: -land_mask * 22.0,
            moisture: fbm(gx * 0.028, gy * 0.028, seed + 409, 3),
            meadow: 0.5,
            forest: 0.0,
        };
    }

    let inland = land_mask * 28.0;
    let mtn_region = fbm(wx * 0.0105, wy * 0.0105, seed + 521, 3);
    let mtn_mask = smoothstep(0.44, 0.75, mtn_region);

    let r1 = clamp_f(1.0 - (fbm(wx * 0.036, wy * 0.036, seed + 211, 3) * 2.0 - 1.0).abs(), 0.0, 1.0).powf(1.65);
    let r2 = clamp_f(1.0 - (fbm(gx * 0.088, gy * 0.088, seed + 263, 2) * 2.0 - 1.0).abs(), 0.0, 1.0).powf(1.55);
    let hills = fbm(wx * 0.026, wy * 0.026, seed + 283, 3);
    let canyon = (fbm(wx * 0.038, wy * 0.038, seed + 317, 3) * 2.0 - 1.0).abs().powf(0.72);

    let mut elev = 0.55 + hills * 3.8 + smoothstep(0.0, 4.5, inland) * 1.4;
    elev += mtn_mask * (5.8 + r1 * 12.6 + r2 * 3.2 - (1.0 - canyon) * 3.4);
    elev += (1.0 - mtn_mask) * (r1 * 2.4 + r2 * 0.9);

    let inland_factor = smoothstep(0.6, 2.8, inland);
    if elev > 1.3 {
        elev += (elev * 1.12).sin() * 0.34 * inland_factor;
    }

    let cliff_factor = smoothstep(0.45, 0.66, smooth_noise(gx * 0.045, gy * 0.045, seed + 503));
    let shore_ramp = smoothstep(0.0, 2.4, inland);
    let coast_scale = shore_ramp * (1.0 - cliff_factor) + (0.48 + 0.52 * shore_ramp) * cliff_factor;
    elev *= 0.28 + 0.72 * coast_scale;

    Sample {
        is_water: 0,
        h: clamp_f(elev, 0.25, MAX_ELEV),
        depth: 0.0,
        shore_dist: inland,
        moisture: fbm(gx * 0.028, gy * 0.028, seed + 409, 3),
        meadow: fbm(wx * 0.042, wy * 0.042, seed + 601, 3),
        forest: fbm(gx * 0.052, gy * 0.052, seed + 1511, 3),
    }
}

struct FoliageItem {
    is_tree: bool,
    x: i32,
    y: i32,
    pal_idx: usize,
    size: i32,
    seed: i32,
}

// Buffers persistentes reutilizables en memoria lineal WASM (cero reallocs por chunk)
struct EngineState {
    rgba: Vec<u8>,
    foam_tag: Vec<i32>,
    foam_meta: Vec<f32>,
    foam_spans: Vec<f32>,
    foliage: Vec<FoliageItem>,
    out_w: u32,
    out_h: u32,
    out_min_wx: f32,
    out_min_wy: f32,
    out_world_w: f32,
    out_world_h: f32,
}

impl EngineState {
    const fn new() -> Self {
        Self {
            rgba: Vec::new(),
            foam_tag: Vec::new(),
            foam_meta: Vec::new(),
            foam_spans: Vec::new(),
            foliage: Vec::new(),
            out_w: 0,
            out_h: 0,
            out_min_wx: 0.0,
            out_min_wy: 0.0,
            out_world_w: 0.0,
            out_world_h: 0.0,
        }
    }
}

static mut ENGINE: EngineState = EngineState::new();

#[inline(always)]
fn set_px(
    rgba: &mut [u8],
    foam_tag: &mut [i32],
    buf_w: usize,
    buf_h: usize,
    px: i32,
    py: i32,
    r: u8,
    g: u8,
    b: u8,
    alpha: f32,
    tag: i32,
) {
    if px < 0 || py < 0 || (px as usize) >= buf_w || (py as usize) >= buf_h {
        return;
    }
    let idx = (py as usize) * buf_w + (px as usize);
    let o = idx << 2;
    if alpha >= 0.999 {
        rgba[o] = r;
        rgba[o + 1] = g;
        rgba[o + 2] = b;
        rgba[o + 3] = 255;
        foam_tag[idx] = tag;
    } else if alpha > 0.0 {
        if rgba[o + 3] == 0 {
            rgba[o] = r;
            rgba[o + 1] = g;
            rgba[o + 2] = b;
            rgba[o + 3] = (alpha * 255.0) as u8;
        } else {
            let inv = 1.0 - alpha;
            rgba[o] = ((r as f32) * alpha + (rgba[o] as f32) * inv) as u8;
            rgba[o + 1] = ((g as f32) * alpha + (rgba[o + 1] as f32) * inv) as u8;
            rgba[o + 2] = ((b as f32) * alpha + (rgba[o + 2] as f32) * inv) as u8;
            rgba[o + 3] = 255;
        }
        if alpha >= 0.5 && tag < 0 {
            foam_tag[idx] = -1;
        }
    }
}

fn stamp_tree(
    rgba: &mut [u8],
    foam_tag: &mut [i32],
    buf_w: usize,
    buf_h: usize,
    px_c: i32,
    py_c: i32,
    pal_idx: usize,
    size: i32,
    seed: i32,
) {
    let pal = &TREE_PALS[pal_idx & 3];
    let rad: i32 = if size == 2 { 4 } else if size == 1 { 3 } else { 2 };
    let rad_f = rad as f32;
    for dy in -1..=2 {
        for dx in 0..=(rad + 2) {
            let u = ((dx as f32) - 1.2) / (rad_f + 1.0);
            let v = (dy as f32) / 1.7;
            if u * u + v * v <= 1.0 {
                set_px(rgba, foam_tag, buf_w, buf_h, px_c + dx, py_c + dy, 22, 29, 26, 0.30, -1);
            }
        }
    }
    set_px(rgba, foam_tag, buf_w, buf_h, px_c, py_c, 48, 37, 29, 1.0, -1);
    if rad >= 3 {
        set_px(rgba, foam_tag, buf_w, buf_h, px_c, py_c - 1, 64, 50, 38, 1.0, -1);
    }
    let top_cy = py_c - rad - 1;
    for dy in (-rad - 1)..=rad {
        for dx in (-rad - 1)..=(rad + 1) {
            let wobble = (hash2d(px_c + dx, py_c + dy, seed) - 0.5) * 0.34;
            let nx = (dx as f32) / (rad_f + 0.35);
            let ny = ((dy as f32) * 1.15) / (rad_f + 0.2);
            let d = (nx * nx + ny * ny).sqrt() + wobble;
            if d <= 1.02 {
                let c = if d > 0.80 {
                    pal.out
                } else {
                    let lit = -(dx as f32) * 0.55 - (dy as f32) * 0.72;
                    if lit > 1.25 { pal.hi } else if lit > -0.35 { pal.mid } else { pal.dark }
                };
                set_px(rgba, foam_tag, buf_w, buf_h, px_c + dx, top_cy + dy, c[0], c[1], c[2], 1.0, -1);
            }
        }
    }
}

fn stamp_boulder(
    rgba: &mut [u8],
    foam_tag: &mut [i32],
    buf_w: usize,
    buf_h: usize,
    px_c: i32,
    py_c: i32,
    big: bool,
) {
    set_px(rgba, foam_tag, buf_w, buf_h, px_c - 1, py_c + 1, 30, 32, 30, 0.36, -1);
    set_px(rgba, foam_tag, buf_w, buf_h, px_c, py_c + 1, 30, 32, 30, 0.40, -1);
    set_px(rgba, foam_tag, buf_w, buf_h, px_c + 1, py_c + 1, 30, 32, 30, 0.36, -1);
    set_px(rgba, foam_tag, buf_w, buf_h, px_c - 1, py_c, 114, 110, 100, 1.0, -1);
    set_px(rgba, foam_tag, buf_w, buf_h, px_c, py_c, 94, 90, 82, 1.0, -1);
    set_px(rgba, foam_tag, buf_w, buf_h, px_c + 1, py_c, 68, 65, 60, 1.0, -1);
    set_px(rgba, foam_tag, buf_w, buf_h, px_c - 1, py_c - 1, 148, 144, 132, 1.0, -1);
    set_px(rgba, foam_tag, buf_w, buf_h, px_c, py_c - 1, 126, 122, 112, 1.0, -1);
    if big {
        set_px(rgba, foam_tag, buf_w, buf_h, px_c, py_c - 2, 158, 154, 142, 1.0, -1);
        set_px(rgba, foam_tag, buf_w, buf_h, px_c + 1, py_c - 1, 98, 94, 86, 1.0, -1);
    }
}

/// Hornea un chunk completo (64×64 vóxeles) en memoria lineal WASM y extrae los tramos exactos de espuma.
#[no_mangle]
pub extern "C" fn bake_chunk_wasm(lod_id: i32, cx: i32, cy: i32, seed: i32) {
    let (chunk_cells, sub, res, do_trees, do_micro): (i32, i32, f32, bool, bool) = match lod_id {
        0 => (64, 1, 0.25, false, false),
        1 => (32, 2, 0.50, true, false),
        _ => (16, 4, 1.00, true, true),
    };

    let n = (chunk_cells * sub) as usize; // Siempre 64
    let gx0 = (cx * chunk_cells) as f32;
    let gy0 = (cy * chunk_cells) as f32;
    let top_wx = (gx0 - gy0) * HALF_W;
    let top_wy = (gx0 + gy0) * HALF_H;

    let pad_x = (10.0 / res).ceil();
    let pad_top = (MAX_ELEV * ELEV_H + 22.0 / res).ceil();
    let pad_bot = (48.0 / res).ceil();

    let min_wx = top_wx - (chunk_cells as f32) * HALF_W - pad_x;
    let min_wy = top_wy - pad_top;
    let world_w = 2.0 * (chunk_cells as f32) * HALF_W + pad_x * 2.0;
    let world_h = 2.0 * (chunk_cells as f32) * HALF_H + pad_top + pad_bot;

    let buf_w = (world_w * res).round() as usize;
    let buf_h = (world_h * res).round() as usize;
    let total_px = buf_w * buf_h;

    let st = unsafe { &mut *core::ptr::addr_of_mut!(ENGINE) };
    st.out_w = buf_w as u32;
    st.out_h = buf_h as u32;
    st.out_min_wx = min_wx;
    st.out_min_wy = min_wy;
    st.out_world_w = world_w;
    st.out_world_h = world_h;

    st.rgba.clear();
    st.rgba.resize(total_px * 4, 0);
    st.foam_tag.clear();
    st.foam_tag.resize(total_px, -1);
    st.foam_meta.clear();
    st.foam_spans.clear();
    st.foliage.clear();

    let stride = n + 2;
    let mut samples = vec![
        Sample { is_water: 1, h: 0.0, depth: 0.5, shore_dist: 1.0, moisture: 0.5, meadow: 0.5, forest: 0.0 };
        stride * stride
    ];

    let inv_sub = 1.0 / (sub as f32);
    for ly in -1..=(n as i32) {
        let gy = gy0 + ((ly as f32) + 0.5) * inv_sub;
        let row_off = ((ly + 1) as usize) * stride;
        for lx in -1..=(n as i32) {
            let gx = gx0 + ((lx as f32) + 0.5) * inv_sub;
            samples[row_off + ((lx + 1) as usize)] = sample_terrain(gx, gy, seed);
        }
    }

    let elev_px_scale = ELEV_H * res;
    let stamp_half_w: i32 = 3;
    let stamp_rows: i32 = 4;
    let sub_f = sub as f32;

    for d in 0..=((n - 1) * 2) {
        let lx_min = if d > n - 1 { d - (n - 1) } else { 0 };
        let lx_max = if d < n - 1 { d } else { n - 1 };
        for lx in lx_min..=lx_max {
            let ly = d - lx;
            let idx = (ly + 1) * stride + (lx + 1);
            let s = samples[idx];

            let gx = gx0 + ((lx as f32) + 0.5) * inv_sub;
            let gy = gy0 + ((ly as f32) + 0.5) * inv_sub;
            let wx = (gx - gy) * HALF_W;
            let wy = (gx + gy) * HALF_H - s.h * ELEV_H;

            let bx = ((wx - min_wx) * res).round() as i32;
            let by = ((wy - min_wy) * res).round() as i32;
            let gpx = (wx * res).round() as i32;
            let gpy = (wy * res).round() as i32;
            let v_seed_x = cx * chunk_cells * sub + (lx as i32);
            let v_seed_y = cy * chunk_cells * sub + (ly as i32);

            if s.is_water != 0 {
                let cloud = fbm(gx * 0.045, gy * 0.045, seed + 811, 2);
                let cloud_boost = if cloud > 0.56 { (cloud - 0.56) * 0.48 } else { 0.0 };
                let wave = (smooth_noise(gx * 0.65, gy * 0.65, seed + 211) - 0.5) * 0.07;

                let h_back_l = samples[idx - 1].h;
                let h_back_u = samples[idx - stride].h;
                let max_back = if h_back_l > h_back_u { h_back_l } else { h_back_u };
                let coast_shadow = if max_back > 0.0 { clamp_f(max_back * 0.06, 0.0, 0.32) } else { 0.0 };

                let foam_thresh = if lod_id == 0 { 0.38 } else { 0.34 };
                let foam_rand = hash2d(v_seed_x, v_seed_y, seed + 909);
                let water_v = clamp_f((1.0 - s.depth) * 0.72 + wave + cloud_boost - coast_shadow, 0.03, 0.98);
                let water_col = pick_slice(&RAMP_OCEAN, water_v, gpx, gpy);

                let is_foam_zone = s.shore_dist < foam_thresh || (s.shore_dist < foam_thresh * 1.9 && foam_rand > 0.66);
                let mut tag_id: i32 = -1;
                if is_foam_zone {
                    tag_id = (st.foam_meta.len() / 3) as i32;
                    let coast_phase = smooth_noise(gx * 0.16, gy * 0.16, seed + 1013) * 6.283_185_5;
                    let norm_dist = clamp_f(s.shore_dist / (foam_thresh * 1.9), 0.0, 1.0);
                    st.foam_meta.push(norm_dist);
                    st.foam_meta.push(coast_phase);
                    st.foam_meta.push(foam_rand);
                }

                for dy in 0..stamp_rows {
                    let span = if dy == 0 || dy == stamp_rows - 1 { 1 } else { stamp_half_w };
                    for rx in -span..=span {
                        set_px(&mut st.rgba, &mut st.foam_tag, buf_w, buf_h, bx + rx, by + dy, water_col[0], water_col[1], water_col[2], 1.0, tag_id);
                    }
                }
                continue;
            }

            let h = s.h;
            let h_l = samples[idx - 1].h;
            let h_r = samples[idx + 1].h;
            let h_u = samples[idx - stride].h;
            let h_d = samples[idx + stride].h;

            let dhdx = (h_r - h_l) * (sub_f * 0.5);
            let dhdy = (h_d - h_u) * (sub_f * 0.5);
            let slope = (dhdx * dhdx + dhdy * dhdy).sqrt();
            let curv = (h - (h_l + h_r + h_u + h_d) * 0.25) * (sub_f * 0.72);

            let gx_n = dhdx * 1.5;
            let gy_n = dhdy * 1.5;
            let inv_len = 1.0 / (gx_n * gx_n + gy_n * gy_n + 1.0).sqrt();
            let ndotl = (-gx_n * -0.76 - gy_n * 0.34 + 0.55) * inv_len;

            let back_rise = (if h_l > h_u { h_l } else { h_u } - h).max(0.0);
            let valley_ao = clamp_f(back_rise * 0.14, 0.0, 0.30);
            let micro_tex = (hash2d(v_seed_x, v_seed_y, seed + 613) - 0.5) * 0.12;
            let shade = clamp_f(0.14 + ndotl * 0.84 + curv * 0.28 + micro_tex - valley_ao, 0.12, 0.99);

            let b_noise = (smooth_noise(gx * 0.28, gy * 0.28, seed + 401) - 0.5) * 1.3;
            let h_eff = h + b_noise;

            let ramp = if s.shore_dist < 0.65 && h < 1.4 {
                RampId::WetCoast
            } else if slope > 2.15 && h > 2.4 {
                RampId::Cliff
            } else if h_eff < 2.0 && s.shore_dist < 2.2 {
                RampId::Sand
            } else if h_eff < 5.5 && slope < 1.35 {
                let dry_meadow = s.meadow + (0.5 - s.moisture) * 0.35 + b_noise * 0.08;
                if dry_meadow > 0.60 {
                    RampId::Ochre
                } else if dry_meadow > 0.50 {
                    RampId::Amber
                } else {
                    RampId::Olive
                }
            } else if h_eff < 9.5 {
                if s.moisture < 0.35 && s.meadow > 0.56 && slope < 1.2 { RampId::Amber } else { RampId::Olive }
            } else if h_eff < 14.5 {
                RampId::Highland
            } else {
                RampId::Peak
            };

            let top_col = if lod_id == 0 && h >= 3.2 && h <= 14.0 && s.forest > 0.49 && slope < 1.55 {
                let col_noise = fbm(gx * 0.18, gy * 0.18, seed + 1721, 2);
                let c_roll = hash2d(v_seed_x, v_seed_y, seed + 1789);
                if col_noise > 0.60 && c_roll > 0.52 {
                    if c_roll > 0.80 { [154, 84, 52] } else { [178, 144, 60] }
                } else {
                    pick_ramp(RampId::Highland, clamp_f(shade * 0.86, 0.08, 0.88), gpx, gpy)
                }
            } else {
                pick_ramp(ramp, clamp_f(shade, 0.04, 0.98), gpx, gpy)
            };

            for dy in 0..stamp_rows {
                let span = if dy == 0 || dy == stamp_rows - 1 { 1 } else { stamp_half_w };
                for rx in -span..=span {
                    set_px(&mut st.rgba, &mut st.foam_tag, buf_w, buf_h, bx + rx, by + dy, top_col[0], top_col[1], top_col[2], 1.0, -1);
                }
            }

            if do_micro && slope < 1.25 && h >= 1.2 && h < 11.5 {
                let detail_r = hash2d(v_seed_x, v_seed_y, seed + 1237);
                if detail_r > 0.935 {
                    set_px(&mut st.rgba, &mut st.foam_tag, buf_w, buf_h, bx, by + 1, 44, 56, 36, 1.0, -1);
                    set_px(&mut st.rgba, &mut st.foam_tag, buf_w, buf_h, bx + 1, by, 134, 146, 94, 1.0, -1);
                } else if detail_r < 0.022 && h < 6.5 {
                    let fl = if detail_r < 0.008 { [196, 102, 74] } else if detail_r < 0.015 { [226, 214, 174] } else { [220, 176, 78] };
                    set_px(&mut st.rgba, &mut st.foam_tag, buf_w, buf_h, bx, by + 1, fl[0], fl[1], fl[2], 1.0, -1);
                }
            }

            // Paredes laterales 3D estratificadas + falso AO
            let min_front_h = if h_r < h_d { h_r } else { h_d };
            let raw_drop = ((h - min_front_h) * elev_px_scale).ceil() as i32 + 2;
            let max_drop = ((42.0 * res).round() as i32).max(10);
            let drop_px = raw_drop.clamp(2, max_drop);
            let is_cliff_wall = drop_px >= ((6.0 * res).round() as i32).max(3) || slope > 1.48;
            let wall_ramp = if is_cliff_wall { RampId::Cliff } else { ramp };
            let overhang_px = if is_cliff_wall && h < 15.5 && lod_id >= 1 { if lod_id == 2 { 2 } else { 1 } } else { 0 };
            let inv_drop = 1.0 / (drop_px.max(1) as f32);
            let band_scale = 0.42 / res.max(0.5);

            for dy in (stamp_rows - 1)..(stamp_rows - 1 + drop_px) {
                let py = by + dy;
                let wall_y = dy - (stamp_rows - 1);
                let frac_wall = (wall_y as f32) * inv_drop;

                if wall_y < overhang_px {
                    let lip_l = pick_ramp(ramp, clamp_f(shade * 0.72 - 0.08, 0.04, 0.85), gpx - 1, gpy + dy);
                    let lip_r = pick_ramp(ramp, clamp_f(shade * 0.44 - 0.10, 0.02, 0.72), gpx + 1, gpy + dy);
                    for rx in -stamp_half_w..0 {
                        set_px(&mut st.rgba, &mut st.foam_tag, buf_w, buf_h, bx + rx, py, lip_l[0], lip_l[1], lip_l[2], 1.0, -1);
                    }
                    for rx in 0..=stamp_half_w {
                        set_px(&mut st.rgba, &mut st.foam_tag, buf_w, buf_h, bx + rx, py, lip_r[0], lip_r[1], lip_r[2], 1.0, -1);
                    }
                    continue;
                }

                let elev_at_px = h * elev_px_scale - (dy as f32);
                let band = (elev_at_px * band_scale).floor() as i32;
                let strata = match band & 3 {
                    0 => -0.17,
                    2 => 0.09,
                    _ => -0.02,
                };
                let crevice = if lod_id == 2 && hash2d(v_seed_x, band, seed + 777) > 0.83 { -0.15 } else { 0.0 };
                let top_ao = if wall_y < overhang_px + 2 { 0.13 } else { 0.0 };
                let bottom_ao = if frac_wall > 0.68 { ((frac_wall - 0.68) / 0.32) * 0.28 } else { 0.0 };

                let left_col = pick_ramp(wall_ramp, clamp_f(shade * 0.68 + strata + crevice - top_ao - bottom_ao, 0.06, 0.94), gpx - 2, gpy + dy);
                let right_col = pick_ramp(wall_ramp, clamp_f(shade * 0.39 + strata + crevice - top_ao - bottom_ao, 0.03, 0.82), gpx + 2, gpy + dy);

                for rx in -stamp_half_w..0 {
                    set_px(&mut st.rgba, &mut st.foam_tag, buf_w, buf_h, bx + rx, py, left_col[0], left_col[1], left_col[2], 1.0, -1);
                }
                for rx in 0..=stamp_half_w {
                    set_px(&mut st.rgba, &mut st.foam_tag, buf_w, buf_h, bx + rx, py, right_col[0], right_col[1], right_col[2], 1.0, -1);
                }
            }

            if do_trees && slope < 1.50 {
                let step_ok = if lod_id == 2 { (v_seed_x & 1) == 0 && (v_seed_y & 1) == 0 } else { true };
                if step_ok {
                    let tree_roll = hash2d(v_seed_x, v_seed_y, seed + 1609);
                    let is_forest = (h >= 3.2 && h <= 14.2 && s.forest > 0.46)
                        || (h >= 1.6 && h < 3.5 && s.forest > 0.56);
                    let density_cut = if lod_id == 2 {
                        if h > 6.5 { 0.56 } else { 0.70 }
                    } else if h > 6.5 {
                        0.66
                    } else {
                        0.78
                    };
                    if is_forest && tree_roll > density_cut {
                        let col_noise = fbm(gx * 0.22, gy * 0.22, seed + 1721, 2);
                        let c_roll = hash2d(v_seed_x, v_seed_y, seed + 1789);
                        let pal_idx = if h > 9.6 {
                            if c_roll > 0.82 { 1 } else { 0 }
                        } else if col_noise > 0.60 && c_roll > 0.32 {
                            if c_roll > 0.78 { 3 } else { 2 }
                        } else if c_roll > 0.42 {
                            1
                        } else {
                            0
                        };
                        let size = if lod_id == 1 {
                            if tree_roll > 0.86 { 1 } else { 0 }
                        } else if h > 11.5 {
                            0
                        } else if tree_roll > 0.84 {
                            2
                        } else {
                            1
                        };
                        st.foliage.push(FoliageItem {
                            is_tree: true,
                            x: bx,
                            y: by + 1,
                            pal_idx,
                            size,
                            seed: v_seed_x.wrapping_mul(31).wrapping_add(v_seed_y.wrapping_mul(17)),
                        });
                    } else if lod_id == 2 && h >= 13.4 && tree_roll > 0.86 {
                        st.foliage.push(FoliageItem { is_tree: false, x: bx, y: by + 1, pal_idx: 0, size: if tree_roll > 0.94 { 1 } else { 0 }, seed: 0 });
                    } else if lod_id == 2 && s.shore_dist < 1.3 && h > 0.6 && tree_roll > 0.92 {
                        st.foliage.push(FoliageItem { is_tree: false, x: bx, y: by + 1, pal_idx: 0, size: 0, seed: 0 });
                    }
                }
            }
        }
    }

    // Estampar vegetación y rocas en orden pintor (limpiando foam_tag automáticamente si cubren agua!)
    for item in &st.foliage {
        if item.is_tree {
            stamp_tree(&mut st.rgba, &mut st.foam_tag, buf_w, buf_h, item.x, item.y, item.pal_idx, item.size, item.seed);
        } else {
            stamp_boulder(&mut st.rgba, &mut st.foam_tag, buf_w, buf_h, item.x, item.y, item.size > 0);
        }
    }

    // Extraer tramos exactos de espuma costera visible
    let ps = 1.0 / res;
    for py in 0..buf_h {
        let row_off = py * buf_w;
        let mut px = 0usize;
        while px < buf_w {
            let tag = st.foam_tag[row_off + px];
            if tag < 0 {
                px += 1;
                continue;
            }
            let start_x = px;
            while px < buf_w && st.foam_tag[row_off + px] == tag {
                px += 1;
            }
            let len = (px - start_x) as f32;
            let m_idx = (tag as usize) * 3;
            st.foam_spans.push(min_wx + (start_x as f32) * ps);
            st.foam_spans.push(min_wy + (py as f32) * ps);
            st.foam_spans.push(len * ps);
            st.foam_spans.push(st.foam_meta[m_idx]);
            st.foam_spans.push(st.foam_meta[m_idx + 1]);
            st.foam_spans.push(st.foam_meta[m_idx + 2]);
        }
    }
}

// Getters ligeros para leer los resultados desde JS sin copias innecesarias
#[no_mangle] pub extern "C" fn out_width() -> u32 { unsafe { (*core::ptr::addr_of!(ENGINE)).out_w } }
#[no_mangle] pub extern "C" fn out_height() -> u32 { unsafe { (*core::ptr::addr_of!(ENGINE)).out_h } }
#[no_mangle] pub extern "C" fn out_min_wx() -> f32 { unsafe { (*core::ptr::addr_of!(ENGINE)).out_min_wx } }
#[no_mangle] pub extern "C" fn out_min_wy() -> f32 { unsafe { (*core::ptr::addr_of!(ENGINE)).out_min_wy } }
#[no_mangle] pub extern "C" fn out_world_w() -> f32 { unsafe { (*core::ptr::addr_of!(ENGINE)).out_world_w } }
#[no_mangle] pub extern "C" fn out_world_h() -> f32 { unsafe { (*core::ptr::addr_of!(ENGINE)).out_world_h } }
#[no_mangle] pub extern "C" fn out_rgba_ptr() -> *const u8 { unsafe { (*core::ptr::addr_of!(ENGINE)).rgba.as_ptr() } }
#[no_mangle] pub extern "C" fn out_foam_ptr() -> *const f32 { unsafe { (*core::ptr::addr_of!(ENGINE)).foam_spans.as_ptr() } }
#[no_mangle] pub extern "C" fn out_foam_len() -> u32 { unsafe { (*core::ptr::addr_of!(ENGINE)).foam_spans.len() as u32 } }

/// Muestreo rápido de altura para picking 3D exacto desde JS (retorna < 0 si es agua)
#[no_mangle]
pub extern "C" fn sample_height_wasm(gx: f32, gy: f32, seed: i32) -> f32 {
    let s = sample_terrain(gx, gy, seed);
    if s.is_water != 0 { -1.0 } else { s.h }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[test]
    fn benchmark_and_validate_all_lods() {
        for lod in 0..=2 {
            let t0 = Instant::now();
            let iters = 10;
            for k in 0..iters {
                bake_chunk_wasm(lod, k, -k, 7391);
            }
            let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0 / (iters as f64);
            assert!(out_width() > 350 && out_height() > 200);
            println!(
                "Rust LOD {}: {}x{} px, foam_floats={}, avg {:.2} ms/chunk",
                lod,
                out_width(),
                out_height(),
                out_foam_len(),
                elapsed_ms
            );
        }
    }
}
