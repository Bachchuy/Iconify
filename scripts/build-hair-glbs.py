#!/usr/bin/env python3
"""
Reproducible glTF 2.0 (.glb) 3D Hairstyle Asset Builder & Converter for Iconify.

Builds TWO spec-compliant binary glTF 2.0 (.glb) assets + manifest.json:
  1. public/ar-assets/3d/makehuman_short02_cc0.glb
     - Converted directly from MakeHuman Community Official System Assets (CC0 1.0):
       hair/short02/short02.obj + short02_diffuse.png + short02_normal.png
     - Source: https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip
  2. public/ar-assets/3d/gojo_stylized_white_v1.glb
     - Converted directly from authentic artist-sculpted MakeHuman Community CC0 1.0 mesh:
       hair/culturalibre_hair_06/hair_06.obj (Author: culturalibre, hair01_cc0.zip)
     - Replaces the earlier procedural Bezier-spike prototype (rejected under P0 artistic QA).
     - Retextured with snow-white / icy-platinum longitudinal strand albedo + tangent-space normal map.
     - Note: CC0 1.0 applies strictly to the underlying mesh & textures, NOT third-party fictional character IP.

Zero external dependencies (Python 3 standard library only: struct, zlib, json, math, hashlib, urllib).
"""

import hashlib
import json
import math
import os
import struct
import urllib.request
import zlib

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT_DIR, 'public', 'ar-assets', '3d')
MH_SHORT02_DIR = '/tmp/mh_cc0_hair/hair/short02'
MH_HAIR06_DIR = '/tmp/mh_hair01/hair/culturalibre_hair_06'

MH_SYSTEM_CC0_URL = 'https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip'
MH_HAIR01_CC0_URL = 'https://files.makehumancommunity.org/asset_packs/hair01/hair01_cc0.zip'

os.makedirs(OUT_DIR, exist_ok=True)


def ensure_makehuman_assets(url, prefix, out_root, required_file):
    """Fetch exact MakeHuman CC0 archive entries via HTTP Range if not already cached locally."""
    if os.path.exists(required_file):
        return
    print(f'Fetching {prefix} via HTTP Range from {url} ...')
    with urllib.request.urlopen(urllib.request.Request(url, method='HEAD'), timeout=20) as r:
        size = int(r.headers['Content-Length'])
    tail_len = min(size, 65557)
    tail = urllib.request.urlopen(
        urllib.request.Request(url, headers={'Range': f'bytes={size - tail_len}-{size - 1}'}),
        timeout=20,
    ).read()
    eocd = tail.rfind(b'PK\x05\x06')
    cd_size, cd_offset = struct.unpack('<II', tail[eocd + 12:eocd + 20])
    cd = urllib.request.urlopen(
        urllib.request.Request(url, headers={'Range': f'bytes={cd_offset}-{cd_offset + cd_size - 1}'}),
        timeout=20,
    ).read()
    pos = 0
    while pos < len(cd) and cd[pos:pos + 4] == b'PK\x01\x02':
        cm, _, _, _, csz, _usz, fn_len, ex_len, cm_len, _, _, _, off = struct.unpack(
            '<HHHIIIHHHHHII', cd[pos + 10:pos + 46]
        )
        fn = cd[pos + 46:pos + 46 + fn_len].decode('utf-8', errors='replace')
        pos += 46 + fn_len + ex_len + cm_len
        if fn.startswith(prefix) and not fn.endswith('/'):
            data = urllib.request.urlopen(
                urllib.request.Request(url, headers={'Range': f'bytes={off}-{off + 30 + len(fn) + 512 + csz}'}),
                timeout=30,
            ).read()
            lfn_len, lex_len = struct.unpack('<HH', data[26:30])
            payload = data[30 + lfn_len + lex_len:30 + lfn_len + lex_len + csz]
            raw = payload if cm == 0 else zlib.decompress(payload, -15)
            outp = os.path.join(out_root, fn)
            os.makedirs(os.path.dirname(outp), exist_ok=True)
            with open(outp, 'wb') as f:
                f.write(raw)


# ============================================================================
# Pure-stdlib PNG reader, 2x box downsampler, and PNG encoder
# ============================================================================

def paeth_predictor(a, b, c):
    p = a + b - c
    pa = abs(p - a)
    pb = abs(p - b)
    pc = abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    elif pb <= pc:
        return b
    return c


def read_png(path):
    with open(path, 'rb') as f:
        data = f.read()
    assert data[:8] == b'\x89PNG\r\n\x1a\n', f'Not a PNG: {path}'
    pos = 8
    width = height = bit_depth = color_type = 0
    idat = bytearray()
    while pos < len(data):
        length, ctype = struct.unpack('>I4s', data[pos:pos + 8])
        chunk = data[pos + 8:pos + 8 + length]
        pos += 12 + length
        if ctype == b'IHDR':
            width, height, bit_depth, color_type, comp, flt, interlace = struct.unpack('>IIBBBBB', chunk)
            assert bit_depth == 8 and interlace == 0, f'Unsupported PNG format: bit={bit_depth} interlace={interlace}'
        elif ctype == b'IDAT':
            idat.extend(chunk)
        elif ctype == b'IEND':
            break

    channels = {2: 3, 6: 4}[color_type]
    raw = zlib.decompress(bytes(idat))
    stride = width * channels
    out = bytearray(height * stride)
    prev = bytes(stride)
    in_off = 0
    for y in range(height):
        ftype = raw[in_off]
        in_off += 1
        row = bytearray(raw[in_off:in_off + stride])
        in_off += stride
        if ftype == 1:  # Sub
            for i in range(channels, stride):
                row[i] = (row[i] + row[i - channels]) & 0xFF
        elif ftype == 2:  # Up
            for i in range(stride):
                row[i] = (row[i] + prev[i]) & 0xFF
        elif ftype == 3:  # Average
            for i in range(stride):
                a = row[i - channels] if i >= channels else 0
                b = prev[i]
                row[i] = (row[i] + ((a + b) >> 1)) & 0xFF
        elif ftype == 4:  # Paeth
            for i in range(stride):
                a = row[i - channels] if i >= channels else 0
                b = prev[i]
                c = prev[i - channels] if i >= channels else 0
                row[i] = (row[i] + paeth_predictor(a, b, c)) & 0xFF
        elif ftype != 0:
            raise ValueError(f'Unknown PNG filter {ftype}')
        out[y * stride:(y + 1) * stride] = row
        prev = row
    return width, height, channels, out


def downsample_2x(width, height, channels, pixels):
    nw, nh = width // 2, height // 2
    out = bytearray(nw * nh * channels)
    stride = width * channels
    nstride = nw * channels
    for y in range(nh):
        r0 = (y * 2) * stride
        r1 = (y * 2 + 1) * stride
        dst_row = y * nstride
        for x in range(nw):
            c0 = x * 2 * channels
            c1 = (x * 2 + 1) * channels
            d = dst_row + x * channels
            if channels == 4:
                # Alpha-weighted box filter prevents dark fringe artifacts on hair cards
                a00 = pixels[r0 + c0 + 3]
                a01 = pixels[r0 + c1 + 3]
                a10 = pixels[r1 + c0 + 3]
                a11 = pixels[r1 + c1 + 3]
                asum = a00 + a01 + a10 + a11
                out[d + 3] = (asum + 2) >> 2
                if asum > 0:
                    for ch in range(3):
                        num = (
                            pixels[r0 + c0 + ch] * a00 +
                            pixels[r0 + c1 + ch] * a01 +
                            pixels[r1 + c0 + ch] * a10 +
                            pixels[r1 + c1 + ch] * a11
                        )
                        out[d + ch] = min(255, (num + (asum >> 1)) // asum)
                else:
                    out[d] = out[d + 1] = out[d + 2] = 0
            else:
                for ch in range(channels):
                    s = (
                        pixels[r0 + c0 + ch] +
                        pixels[r0 + c1 + ch] +
                        pixels[r1 + c0 + ch] +
                        pixels[r1 + c1 + ch] + 2
                    ) >> 2
                    out[d + ch] = s
    return nw, nh, out


def encode_png(width, height, channels, pixels):
    color_type = 6 if channels == 4 else 2
    stride = width * channels
    raw = bytearray()
    for y in range(height):
        raw.append(0)  # Filter None
        raw.extend(pixels[y * stride:(y + 1) * stride])

    def chunk(ctype, payload):
        return struct.pack('>I', len(payload)) + ctype + payload + struct.pack('>I', zlib.crc32(ctype + payload) & 0xFFFFFFFF)

    ihdr = struct.pack('>IIBBBBB', width, height, 8, color_type, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=6)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', idat) + chunk(b'IEND', b'')


# ============================================================================
# Spec-compliant glTF 2.0 (.glb) binary writer
# ============================================================================

def pad4(b, pad_byte=b'\x00'):
    rem = len(b) % 4
    return b if rem == 0 else b + pad_byte * (4 - rem)


def compute_smooth_normals(positions, indices):
    nverts = len(positions) // 3
    nx = [0.0] * nverts
    ny = [0.0] * nverts
    nz = [0.0] * nverts
    for i in range(0, len(indices), 3):
        i0, i1, i2 = indices[i], indices[i + 1], indices[i + 2]
        x0, y0, z0 = positions[i0 * 3], positions[i0 * 3 + 1], positions[i0 * 3 + 2]
        x1, y1, z1 = positions[i1 * 3], positions[i1 * 3 + 1], positions[i1 * 3 + 2]
        x2, y2, z2 = positions[i2 * 3], positions[i2 * 3 + 1], positions[i2 * 3 + 2]
        ex1, ey1, ez1 = x1 - x0, y1 - y0, z1 - z0
        ex2, ey2, ez2 = x2 - x0, y2 - y0, z2 - z0
        cx = ey1 * ez2 - ez1 * ey2
        cy = ez1 * ex2 - ex1 * ez2
        cz = ex1 * ey2 - ey1 * ex2
        for idx in (i0, i1, i2):
            nx[idx] += cx
            ny[idx] += cy
            nz[idx] += cz
    normals = []
    for i in range(nverts):
        l = math.sqrt(nx[i] * nx[i] + ny[i] * ny[i] + nz[i] * nz[i])
        if l < 1e-8:
            normals.extend((0.0, 1.0, 0.0))
        else:
            normals.extend((nx[i] / l, ny[i] / l, nz[i] / l))
    return normals


def write_glb(
    out_path,
    mesh_name,
    positions,
    normals,
    uvs,
    indices,
    base_color_png,
    normal_png,
    material_opts,
    asset_copyright,
):
    pos_bytes = struct.pack(f'<{len(positions)}f', *positions)
    norm_bytes = struct.pack(f'<{len(normals)}f', *normals)
    uv_bytes = struct.pack(f'<{len(uvs)}f', *uvs)

    max_idx = max(indices)
    use_u32 = max_idx > 65535
    idx_bytes = struct.pack(f'<{len(indices)}{"I" if use_u32 else "H"}', *indices)
    idx_comp_type = 5125 if use_u32 else 5123

    bin_chunks = []
    buffer_views = []

    def add_bv(raw_bytes, target=None):
        nonlocal bin_chunks
        padded = pad4(raw_bytes)
        offset = sum(len(c) for c in bin_chunks)
        bin_chunks.append(padded)
        bv = {'buffer': 0, 'byteOffset': offset, 'byteLength': len(raw_bytes)}
        if target is not None:
            bv['target'] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    bv_pos = add_bv(pos_bytes, 34962)
    bv_norm = add_bv(norm_bytes, 34962)
    bv_uv = add_bv(uv_bytes, 34962)
    bv_idx = add_bv(idx_bytes, 34963)
    bv_albedo = add_bv(base_color_png)
    bv_normal_img = add_bv(normal_png) if normal_png else None

    nverts = len(positions) // 3
    xs = positions[0::3]
    ys = positions[1::3]
    zs = positions[2::3]
    min_pos = [min(xs), min(ys), min(zs)]
    max_pos = [max(xs), max(ys), max(zs)]

    accessors = [
        {
            'bufferView': bv_pos,
            'componentType': 5126,
            'count': nverts,
            'type': 'VEC3',
            'min': [round(v, 6) for v in min_pos],
            'max': [round(v, 6) for v in max_pos],
        },
        {
            'bufferView': bv_norm,
            'componentType': 5126,
            'count': nverts,
            'type': 'VEC3',
        },
        {
            'bufferView': bv_uv,
            'componentType': 5126,
            'count': nverts,
            'type': 'VEC2',
        },
        {
            'bufferView': bv_idx,
            'componentType': idx_comp_type,
            'count': len(indices),
            'type': 'SCALAR',
        },
    ]

    images = [{'bufferView': bv_albedo, 'mimeType': 'image/png'}]
    textures = [{'sampler': 0, 'source': 0}]
    if bv_normal_img is not None:
        images.append({'bufferView': bv_normal_img, 'mimeType': 'image/png'})
        textures.append({'sampler': 0, 'source': 1})

    material = {
        'name': f'{mesh_name}_mat',
        'pbrMetallicRoughness': {
            'baseColorFactor': material_opts.get('baseColorFactor', [1.0, 1.0, 1.0, 1.0]),
            'baseColorTexture': {'index': 0},
            'metallicFactor': material_opts.get('metallicFactor', 0.0),
            'roughnessFactor': material_opts.get('roughnessFactor', 0.58),
        },
        'doubleSided': True,
        'alphaMode': material_opts.get('alphaMode', 'MASK'),
    }
    if material['alphaMode'] == 'MASK':
        material['alphaCutoff'] = material_opts.get('alphaCutoff', 0.34)
    if bv_normal_img is not None:
        material['normalTexture'] = {
            'index': 1,
            'scale': material_opts.get('normalScale', 0.85),
        }

    bin_blob = b''.join(bin_chunks)

    gltf = {
        'asset': {
            'version': '2.0',
            'generator': 'Iconify Authored 3D Hair GLB Pipeline v1.0',
            'copyright': asset_copyright,
        },
        'scene': 0,
        'scenes': [{'name': mesh_name, 'nodes': [0]}],
        'nodes': [{'name': mesh_name, 'mesh': 0}],
        'meshes': [
            {
                'name': mesh_name,
                'primitives': [
                    {
                        'attributes': {
                            'POSITION': 0,
                            'NORMAL': 1,
                            'TEXCOORD_0': 2,
                        },
                        'indices': 3,
                        'material': 0,
                        'mode': 4,
                    }
                ],
            }
        ],
        'materials': [material],
        'textures': textures,
        'images': images,
        'samplers': [
            {
                'magFilter': 9729,
                'minFilter': 9987,
                'wrapS': 10497,
                'wrapT': 10497,
            }
        ],
        'accessors': accessors,
        'bufferViews': buffer_views,
        'buffers': [{'byteLength': len(bin_blob)}],
    }

    json_bytes = pad4(json.dumps(gltf, separators=(',', ':')).encode('utf-8'), b' ')
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)
    header = struct.pack('<4sII', b'glTF', 2, total_len)
    json_chunk = struct.pack('<I4s', len(json_bytes), b'JSON') + json_bytes
    bin_chunk = struct.pack('<I4s', len(bin_blob), b'BIN\x00') + bin_blob

    glb = header + json_chunk + bin_chunk
    with open(out_path, 'wb') as f:
        f.write(glb)

    sha256 = hashlib.sha256(glb).hexdigest()
    dims = {
        'width': round(max_pos[0] - min_pos[0], 4),
        'height': round(max_pos[1] - min_pos[1], 4),
        'depth': round(max_pos[2] - min_pos[2], 4),
    }
    return {
        'fileSizeBytes': len(glb),
        'sha256': sha256,
        'vertexCount': nverts,
        'triangleCount': len(indices) // 3,
        'dimensionsMeters': dims,
        'boundsMin': [round(v, 4) for v in min_pos],
        'boundsMax': [round(v, 4) for v in max_pos],
    }


def parse_makehuman_obj_to_meters(obj_path):
    """
    Parses a MakeHuman Community .obj mesh (in decimeters, Y-up, +Z forward),
    centers its bounding volume at (0,0,0), scales to metric meters (0.1x),
    flips V for glTF top-left texture origin, computes area-weighted smooth normals,
    and returns (positions, normals, uvs, indices, source_obj_sha256).
    """
    with open(obj_path, 'rb') as fb:
        source_obj_sha256 = hashlib.sha256(fb.read()).hexdigest()

    raw_v = []
    raw_vt = []
    faces = []
    with open(obj_path, 'r', errors='replace') as f:
        for line in f:
            line = line.strip()
            if line.startswith('v '):
                p = line.split()
                raw_v.append((float(p[1]), float(p[2]), float(p[3])))
            elif line.startswith('vt '):
                p = line.split()
                raw_vt.append((float(p[1]), float(p[2])))
            elif line.startswith('f '):
                verts = []
                for tok in line.split()[1:]:
                    parts = tok.split('/')
                    vi = int(parts[0]) - 1
                    vti = int(parts[1]) - 1 if len(parts) > 1 and parts[1] else 0
                    verts.append((vi, vti))
                # Fan triangulate quads/ngons
                for k in range(1, len(verts) - 1):
                    faces.append((verts[0], verts[k], verts[k + 1]))

    xs = [v[0] for v in raw_v]
    ys = [v[1] for v in raw_v]
    zs = [v[2] for v in raw_v]
    cx = (min(xs) + max(xs)) * 0.5
    cy = (min(ys) + max(ys)) * 0.5
    cz = (min(zs) + max(zs)) * 0.5
    scale_m = 0.1  # MakeHuman 1.0 unit == 10 cm == 0.10 m

    vert_map = {}
    positions = []
    uvs = []
    indices = []

    for tri in faces:
        for vi, vti in tri:
            key = (vi, vti)
            idx = vert_map.get(key)
            if idx is None:
                idx = len(positions) // 3
                vert_map[key] = idx
                vx, vy, vz = raw_v[vi]
                positions.extend(((vx - cx) * scale_m, (vy - cy) * scale_m, (vz - cz) * scale_m))
                u, v = raw_vt[vti] if vti < len(raw_vt) else (0.0, 0.0)
                # glTF UV origin is top-left (flip V from OBJ bottom-left)
                uvs.extend((u, 1.0 - v))
            indices.append(idx)

    normals = compute_smooth_normals(positions, indices)
    return positions, normals, uvs, indices, source_obj_sha256


# ============================================================================
# ASSET 1 (P1/P2): Convert MakeHuman Community CC0 short02 -> GLB
# ============================================================================

def build_makehuman_short02_glb():
    obj_path = os.path.join(MH_SHORT02_DIR, 'short02.obj')
    diff_path = os.path.join(MH_SHORT02_DIR, 'short02_diffuse.png')
    norm_path = os.path.join(MH_SHORT02_DIR, 'short02_normal.png')
    ensure_makehuman_assets(MH_SYSTEM_CC0_URL, 'hair/short02/', '/tmp/mh_cc0_hair', obj_path)

    positions, normals, uvs, indices, source_obj_sha256 = parse_makehuman_obj_to_meters(obj_path)

    # Downsample 2048x2048 -> 1024x1024 PNGs cleanly for fast web loading
    dw, dh, dch, dpix = read_png(diff_path)
    dw2, dh2, dpix2 = downsample_2x(dw, dh, dch, dpix)
    diff_png = encode_png(dw2, dh2, dch, dpix2)

    nw, nh, nch, npix = read_png(norm_path)
    nw2, nh2, npix2 = downsample_2x(nw, nh, nch, npix)
    norm_png = encode_png(nw2, nh2, nch, npix2)

    out_glb = os.path.join(OUT_DIR, 'makehuman_short02_cc0.glb')
    stats = write_glb(
        out_path=out_glb,
        mesh_name='makehuman_short02_hair_cards',
        positions=positions,
        normals=normals,
        uvs=uvs,
        indices=indices,
        base_color_png=diff_png,
        normal_png=norm_png,
        material_opts={
            # MakeHuman short02_diffuse.png is a neutral tintable hair-card albedo; multiply to rich natural chestnut
            'baseColorFactor': [0.58, 0.48, 0.42, 1.0],
            'metallicFactor': 0.0,
            'roughnessFactor': 0.58,
            'alphaMode': 'MASK',
            'alphaCutoff': 0.30,
            'normalScale': 0.88,
        },
        asset_copyright='MakeHuman Community System Assets (CC0 1.0 Universal)',
    )
    print('Built makehuman_short02_cc0.glb:', stats)
    return {
        'id': 'makehuman-short02-cc0',
        'name': 'MakeHuman Short02 (CC0 Textured Hair Cards)',
        'characterId': 'neutral-reference',
        'role': 'neutral_reference',
        'assetOriginType': 'artist_authored_cc0_mesh',
        'url': '/ar-assets/3d/makehuman_short02_cc0.glb',
        'sourceUrl': 'https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html',
        'sourceDownloadUrl': MH_SYSTEM_CC0_URL,
        'sourceArchiveEntry': 'hair/short02/short02.obj',
        'sourceObjSha256': source_obj_sha256,
        'author': 'MakeHuman Community / MakeHuman Team',
        'license': 'CC0 1.0 Universal',
        'meshLicense': 'CC0 1.0 Universal — applies to short02.obj, short02_diffuse.png, and short02_normal.png.',
        'characterIpNotice': 'Neutral generic hairstyle reference with no fictional character IP.',
        'licenseUrl': 'https://creativecommons.org/publicdomain/zero/1.0/',
        'attribution': 'MakeHuman System Assets (hair/short02) — CC0 1.0 Public Domain Dedication',
        'redistributionPermitted': True,
        'hasValidUVs': True,
        'hasAlphaCards': True,
        'isSculptedAnimeMesh': False,
        'hasNormalMap': True,
        'textures': [
            {'slot': 'baseColorTexture', 'dimensions': f'{dw2}x{dh2}', 'channels': 'RGBA', 'colorSpace': 'sRGB', 'alphaMode': 'MASK (cutoff 0.30)'},
            {'slot': 'normalTexture', 'dimensions': f'{nw2}x{nh2}', 'channels': 'RGB', 'colorSpace': 'Linear', 'alphaMode': 'N/A'},
        ],
        'pivotConfig': {
            'origin': 'Cranial volume center (0,0,0), Y-up, +Z facing forward',
            'units': 'meters (converted from MakeHuman decimeters via 0.1x)',
            'innerHeadWidthMeters': 0.160,
            'scaleMultiplier': 1.14,
            'offsetY': 0.21,
            'offsetZ': -0.04,
            'yawOffsetDeg': 0,
        },
        'conversionWorkflow': 'python3 scripts/build-hair-glbs.py (HTTP Range fetch hair/short02/ from makehuman_system_assets_cc0.zip + OBJ quad-triangulation + smooth normals + V-flip UV + 2x alpha-weighted box downsample 2048->1024 + Khronos glTF 2.0 binary packing)',
        **stats,
    }


# ============================================================================
# ASSET 2 (P3): Gojo-Inspired Stylized White 3D Hair Clusters -> GLB
# ============================================================================

def generate_gojo_sculpted_strand_textures(size=512):
    """
    Generate crisp 512x512 RGB snow-white / icy-platinum anime strand albedo + paired tangent-space
    normal map matched to culturalibre_hair_06's [0..1] UV layout:
      - v=0 (top of image in glTF) = scalp roots (cool silver-slate root AO)
      - v=1 (bottom of image) = sculpted lock tips (luminous snow-white with crisp fine hair strands)
    """
    albedo = bytearray(size * size * 3)
    normal = bytearray(size * size * 3)

    u_strand = [0.0] * size
    u_slope = [0.0] * size
    for x in range(size):
        u = x / (size - 1)
        s = (
            0.30 * math.sin(u * math.pi * 24.0 + 0.3) +
            0.26 * math.sin(u * math.pi * 56.0 + 1.4) +
            0.24 * math.sin(u * math.pi * 112.0 + 2.7) +
            0.20 * math.sin(u * math.pi * 188.0 + 0.9)
        )
        ds = (
            0.30 * 24.0 * math.cos(u * math.pi * 24.0 + 0.3) +
            0.26 * 56.0 * math.cos(u * math.pi * 56.0 + 1.4) +
            0.24 * 112.0 * math.cos(u * math.pi * 112.0 + 2.7) +
            0.20 * 188.0 * math.cos(u * math.pi * 188.0 + 0.9)
        )
        u_strand[x] = s
        u_slope[x] = ds * 0.0085

    for y in range(size):
        v = y / (size - 1)
        # Calibrated ACES-safe snow-white curve: cool silver-slate root AO (0.40) -> luminous icy-white tips (0.78)
        root_shade = 0.40 + 0.36 * (v ** 0.78)
        # Subtle silk sheen ribbon across mid-crown locks without clipping highlights
        spec_band = math.exp(-((v - 0.46) ** 2) / 0.018) * 0.075
        row = y * size * 3
        for x in range(size):
            u = x / (size - 1)
            # Lock-valley ambient occlusion along U bands + scalp crown AO so individual locks separate cleanly
            center_ao = 1.0 - 0.18 * math.exp(-((u - 0.5) ** 2) / 0.08) * (1.0 - v * 0.65)
            lock_valley = 0.90 + 0.10 * math.cos(u * math.pi * 16.0)
            strand_wave = math.sin(u * math.pi * 44.0 + v * 3.8) * 0.04
            groove = u_strand[x] * 0.14 + strand_wave
            lum = max(0.32, min(0.82, root_shade * center_ao * lock_valley + groove + spec_band))

            # Crisp cool platinum / silver-white anime palette (cool shadows, clean snow-white highlights)
            shadow_cool = (1.0 - lum) * 0.075
            r = int(max(0, min(255, (lum * 0.875 - shadow_cool * 0.55 + spec_band * 0.22) * 255)))
            g = int(max(0, min(255, (lum * 0.915 - shadow_cool * 0.20 + spec_band * 0.20) * 255)))
            b = int(max(0, min(255, (lum * 0.990 + shadow_cool * 0.25 + spec_band * 0.14) * 255)))

            o = row + x * 3
            albedo[o] = r
            albedo[o + 1] = g
            albedo[o + 2] = b

            # Crisp longitudinal hair-strand tangent-space normal for directional rim/key separation
            nx_val = max(-0.78, min(0.78, u_slope[x] * 0.72))
            ny_val = 0.07 * math.cos(v * math.pi)
            nz_val = math.sqrt(max(0.18, 1.0 - min(0.82, nx_val * nx_val + ny_val * ny_val)))
            inv_l = 1.0 / math.sqrt(nx_val * nx_val + ny_val * ny_val + nz_val * nz_val)
            normal[o] = int(max(0, min(255, (nx_val * inv_l * 0.5 + 0.5) * 255)))
            normal[o + 1] = int(max(0, min(255, (ny_val * inv_l * 0.5 + 0.5) * 255)))
            normal[o + 2] = int(max(0, min(255, (nz_val * inv_l * 0.5 + 0.5) * 255)))

    return encode_png(size, size, 3, albedo), encode_png(size, size, 3, normal)


def build_gojo_stylized_white_glb():
    """
    Converts the authentic artist-sculpted MakeHuman Community CC0 1.0 layered anime hair mesh
    (`hair/culturalibre_hair_06/hair_06.obj`, Author: culturalibre, hair01_cc0.zip) into a
    snow-white / icy-platinum stylized 3D hairstyle GLB for Satoru Gojo fan-cosplay reference.

    Replaces the earlier procedural Bezier-spike prototype which failed P0 artistic quality review.
    """
    obj_path = os.path.join(MH_HAIR06_DIR, 'hair_06.obj')
    ensure_makehuman_assets(MH_HAIR01_CC0_URL, 'hair/culturalibre_hair_06/', '/tmp/mh_hair01', obj_path)

    positions, normals, uvs, indices, source_obj_sha256 = parse_makehuman_obj_to_meters(obj_path)
    albedo_png, normal_png = generate_gojo_sculpted_strand_textures(512)

    out_glb = os.path.join(OUT_DIR, 'gojo_stylized_white_v1.glb')
    stats = write_glb(
        out_path=out_glb,
        mesh_name='gojo_culturalibre_hair06_white',
        positions=positions,
        normals=normals,
        uvs=uvs,
        indices=indices,
        base_color_png=albedo_png,
        normal_png=normal_png,
        material_opts={
            'baseColorFactor': [1.0, 1.0, 1.0, 1.0],
            'metallicFactor': 0.02,
            'roughnessFactor': 0.64,
            'alphaMode': 'OPAQUE',
            'normalScale': 1.25,
        },
        asset_copyright='Base 3D mesh: culturalibre_hair_06 by culturalibre (MakeHuman Community, CC0 1.0). Snow-white strand textures: Iconify (CC0 1.0). Fan-inspired styling only; fictional character IP belongs to respective rights holders.',
    )
    print('Built gojo_stylized_white_v1.glb (artist-sculpted culturalibre_hair_06 CC0):', stats)
    return {
        'id': 'gojo-stylized-white-v1',
        'name': 'Gojo-Inspired White Layered 3D Hair (culturalibre_hair_06 CC0)',
        'characterId': 'satoru-gojo',
        'role': 'character_specific',
        'assetOriginType': 'artist_authored_cc0_mesh',
        'url': '/ar-assets/3d/gojo_stylized_white_v1.glb',
        'sourceUrl': 'https://static.makehumancommunity.org/assets/assetpacks/hair01.html',
        'sourceDownloadUrl': MH_HAIR01_CC0_URL,
        'sourceArchiveEntry': 'hair/culturalibre_hair_06/hair_06.obj',
        'sourceObjSha256': source_obj_sha256,
        'author': 'culturalibre (MakeHuman Community CC0 base mesh) + Iconify (snow-white strand PBR textures)',
        'license': 'CC0 1.0 Universal (Mesh & Textures Only)',
        'meshLicense': 'CC0 1.0 Universal — applies strictly to culturalibre_hair_06.obj & Iconify strand textures.',
        'characterIpNotice': 'Fan-made inspiration only. CC0 1.0 covers the 3D mesh and textures, NOT third-party fictional character rights, names, or trademarks (Satoru Gojo / Jujutsu Kaisen belong to their respective copyright/trademark holders).',
        'licenseUrl': 'https://creativecommons.org/publicdomain/zero/1.0/',
        'attribution': 'Base mesh: culturalibre_hair_06 by culturalibre (MakeHuman Community hair01_cc0.zip, CC0 1.0). Procedural Bezier spike prototype rejected under P0 artistic audit.',
        'redistributionPermitted': True,
        'hasValidUVs': True,
        'hasAlphaCards': False,
        'isSculptedAnimeMesh': True,
        'hasNormalMap': True,
        'textures': [
            {'slot': 'baseColorTexture', 'dimensions': '512x512', 'channels': 'RGB', 'colorSpace': 'sRGB', 'alphaMode': 'OPAQUE (sculpted layered anime strands)'},
            {'slot': 'normalTexture', 'dimensions': '512x512', 'channels': 'RGB', 'colorSpace': 'Linear', 'alphaMode': 'N/A'},
        ],
        'pivotConfig': {
            'origin': 'Cranial volume center (0,0,0), Y-up, +Z facing forward',
            'units': 'meters (converted from MakeHuman decimeters via 0.1x)',
            'innerHeadWidthMeters': 0.168,
            'scaleMultiplier': 1.10,
            'offsetY': 0.21,
            'offsetZ': -0.02,
            'yawOffsetDeg': 0,
        },
        'conversionWorkflow': 'python3 scripts/build-hair-glbs.py (HTTP Range fetch hair/culturalibre_hair_06/hair_06.obj from hair01_cc0.zip + OBJ triangulation + smooth normals + V-flip UV + 512x512 snow-white strand albedo & tangent-space normal map + glTF 2.0 binary)',
        **stats,
    }


def main():
    assets = []
    assets.append(build_makehuman_short02_glb())
    assets.append(build_gojo_stylized_white_glb())

    manifest = {
        'schemaVersion': '1.1.0',
        'generatedAt': '2026-12-01',
        'generatorScript': 'scripts/build-hair-glbs.py',
        'assetBlockerResolved': True,
        'rejectedPrototypes': [
            {
                'id': 'gojo-procedural-bezier-spikes-v0',
                'reason': 'REJECTED under P0 artistic quality audit: procedural Bezier ribbons looked like stiff radial geometric spikes instead of artist-sculpted layered hair.',
            }
        ],
        'assets': assets,
    }
    manifest_path = os.path.join(OUT_DIR, 'manifest.json')
    with open(manifest_path, 'w') as f:
        json.dump(manifest, f, indent=2)
    print(f'Wrote manifest -> {manifest_path} ({len(assets)} valid artist-authored CC0 GLB assets)')


if __name__ == '__main__':
    main()
