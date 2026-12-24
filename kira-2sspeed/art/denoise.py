"""Open Image Denoise, as it comes inside Blender, for pictures that Blender bakes and does not clean itself."""
import ctypes
from ctypes import c_bool, c_char_p, c_int, c_size_t, c_void_p
from pathlib import Path

import bpy
import numpy as np

FLOAT3, CPU = 3, 1


def library():
    root = Path(bpy.utils.resource_path('LOCAL')).parent
    lib = ctypes.CDLL(str(next(root.glob('lib/libOpenImageDenoise.so.*'))))
    for name, result, *args in (
            ('oidnNewDevice', c_void_p, c_int), ('oidnCommitDevice', None, c_void_p), ('oidnReleaseDevice', None, c_void_p),
            ('oidnGetDeviceError', c_int, c_void_p, ctypes.POINTER(c_char_p)),
            ('oidnNewFilter', c_void_p, c_void_p, c_char_p), ('oidnCommitFilter', None, c_void_p), ('oidnExecuteFilter', None, c_void_p), ('oidnReleaseFilter', None, c_void_p),
            ('oidnSetFilterBool', None, c_void_p, c_char_p, c_bool),
            ('oidnSetSharedFilterImage', None, c_void_p, c_char_p, c_void_p, c_int, c_size_t, c_size_t, c_size_t, c_size_t, c_size_t)):
        f = getattr(lib, name)
        f.restype, f.argtypes = result, args
    return lib


def denoise(px):
    """Takes the grain out of a linear float picture (height, width, 3) of any brightness."""
    lib = library()
    src = np.ascontiguousarray(px, np.float32)
    out = np.empty_like(src)
    h, w, _ = src.shape
    device = lib.oidnNewDevice(CPU)
    lib.oidnCommitDevice(device)
    f = lib.oidnNewFilter(device, b'RT')
    for name, image in ((b'color', src), (b'output', out)):
        lib.oidnSetSharedFilterImage(f, name, image.ctypes.data, FLOAT3, w, h, 0, 0, 0)
    lib.oidnSetFilterBool(f, b'hdr', True)
    lib.oidnCommitFilter(f)
    lib.oidnExecuteFilter(f)
    why = c_char_p()
    code = lib.oidnGetDeviceError(device, ctypes.byref(why))
    lib.oidnReleaseFilter(f)
    lib.oidnReleaseDevice(device)
    if code:
        raise RuntimeError(f'denoiser: {why.value.decode()}')
    return out
