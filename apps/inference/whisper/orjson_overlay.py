"""Pure-Python stand-in for orjson, installed as /opt/videoq-audio/orjson/__init__.py.

orjson 3.13.0 in the pinned vLLM v0.35.0 image is affected by CVE-2026-120506,
CVE-2026-111182 and CVE-2026-111186, and no fixed release exists. This module is
not a fixed orjson: it replaces the native serializer so that the vulnerable Rust
code is never imported by vLLM. It covers the API vLLM 0.35.0 uses (dumps, loads,
OPT_NON_STR_KEYS, OPT_SERIALIZE_NUMPY, Fragment) and produces the same JSON values;
check-vllm-runtime.py compares it with the image's native module on every scan.
"""
import dataclasses
import datetime
import enum
import json
import math
import uuid

__version__ = 'videoq-overlay-1'
__all__ = ['Fragment', 'JSONDecodeError', 'JSONEncodeError', 'dumps', 'loads']

OPT_APPEND_NEWLINE = 1 << 10
OPT_INDENT_2 = 1
OPT_NAIVE_UTC = 1 << 1
OPT_NON_STR_KEYS = 1 << 2
OPT_OMIT_MICROSECONDS = 1 << 3
OPT_SERIALIZE_DATACLASS = 0
OPT_SERIALIZE_NUMPY = 1 << 4
OPT_SERIALIZE_UUID = 0
OPT_SORT_KEYS = 1 << 5
OPT_STRICT_INTEGER = 1 << 6
OPT_UTC_Z = 1 << 7
OPT_PASSTHROUGH_SUBCLASS = 1 << 8
OPT_PASSTHROUGH_DATETIME = 1 << 9
OPT_PASSTHROUGH_DATACLASS = 1 << 11
_SUPPORTED = OPT_APPEND_NEWLINE | OPT_NON_STR_KEYS | OPT_SERIALIZE_NUMPY | OPT_SORT_KEYS | OPT_STRICT_INTEGER
_MAX_DEPTH = 254

JSONEncodeError = TypeError


class JSONDecodeError(json.JSONDecodeError):
    pass


class Fragment:
    """Already-serialized JSON inserted verbatim, as orjson.Fragment does."""
    __slots__ = ('contents',)

    def __init__(self, contents):
        if not isinstance(contents, (bytes, str)):
            raise TypeError('Fragment contents must be bytes or str')
        self.contents = contents


_string = json.encoder.encode_basestring  # compact, non-ASCII kept as UTF-8


def _float(value):
    if math.isnan(value) or math.isinf(value):
        return 'null'
    text = repr(float(value))
    mantissa, marker, exponent = text.partition('e')
    if marker:
        sign = exponent[0] if exponent[0] in '+-' else ''
        text = f"{mantissa}e{sign}{exponent.lstrip('+-').lstrip('0') or '0'}"
    return text


def _int(value, option):
    if option & OPT_STRICT_INTEGER:
        if not -(1 << 53) < value < (1 << 53):
            raise JSONEncodeError('Integer exceeds 53-bit range')
    elif not -(1 << 63) <= value < (1 << 64):
        raise JSONEncodeError('Integer exceeds 64-bit range')
    return str(value)


def _key(key, option):
    if isinstance(key, str):
        return _string(key)
    if not option & OPT_NON_STR_KEYS:
        raise JSONEncodeError('Dict key must be str')
    if key is None:
        return '"null"'
    if isinstance(key, bool):
        return '"true"' if key else '"false"'
    if isinstance(key, int):
        return '"' + str(key) + '"'
    if isinstance(key, float):
        return '"' + _float(key) + '"'
    if isinstance(key, enum.Enum):
        return _key(key.value, option)
    if isinstance(key, (datetime.datetime, datetime.date, datetime.time)):
        return _string(key.isoformat())
    if isinstance(key, uuid.UUID):
        return _string(str(key))
    raise JSONEncodeError('Dict key must a type serializable with OPT_NON_STR_KEYS')


def _numpy(value, option):
    if not option & OPT_SERIALIZE_NUMPY:
        return None
    module = type(value).__module__
    if not module.startswith('numpy'):
        return None
    import numpy
    if isinstance(value, numpy.ndarray):
        if value.dtype.kind == 'f':
            if value.dtype.itemsize < 8:
                # orjson widens float16 to float32 and writes the shortest float32 text.
                cells = numpy.where(numpy.isfinite(value), value.astype(numpy.float32).astype(str), 'nan').tolist()
                return _nested_text(cells, lambda cell: 'null' if cell == 'nan' else _float(float(cell)))
            return _nested_text(value.tolist(), _float)
        if value.dtype.kind in 'iub':
            return _nested_text(value.tolist(), lambda cell: ('true' if cell else 'false') if isinstance(cell, bool) else str(cell))
        raise JSONEncodeError(f'unsupported datatype in numpy array: {value.dtype}')
    if isinstance(value, numpy.bool_):
        return 'true' if value else 'false'
    if isinstance(value, numpy.integer):
        return str(int(value))
    if isinstance(value, numpy.floating):
        if value.dtype.itemsize < 8:
            return 'null' if not numpy.isfinite(value) else _float(float(str(numpy.float32(value))))
        return _float(float(value))
    return None


def _nested_text(cells, scalar):
    if isinstance(cells, list):
        return '[' + ','.join(_nested_text(cell, scalar) for cell in cells) + ']'
    return scalar(cells)


def _encode(value, default, option, depth):
    if depth > _MAX_DEPTH:
        raise JSONEncodeError('Recursion limit reached')
    if value is None:
        return 'null'
    if value is True:
        return 'true'
    if value is False:
        return 'false'
    kind = type(value)
    if kind is str:
        return _string(value)
    if kind is int:
        return _int(value, option)
    if kind is float:
        return _float(value)
    if kind is dict:
        return _encode_dict(value, default, option, depth)
    if kind in (list, tuple):
        return '[' + ','.join(_encode(item, default, option, depth + 1) for item in value) + ']'
    if isinstance(value, Fragment):
        contents = value.contents
        return contents.decode() if isinstance(contents, bytes) else contents
    numpy_text = _numpy(value, option)
    if numpy_text is not None:
        return numpy_text
    if isinstance(value, enum.Enum):
        return _encode(value.value, default, option, depth)
    if isinstance(value, str):
        return _string(value)
    if isinstance(value, int) and not isinstance(value, bool):
        return _int(int(value), option)
    if isinstance(value, float):
        return _float(value)
    if isinstance(value, dict):
        return _encode_dict(value, default, option, depth)
    if isinstance(value, (list, tuple)):
        return '[' + ','.join(_encode(item, default, option, depth + 1) for item in value) + ']'
    if isinstance(value, datetime.datetime):
        return _string(value.isoformat())
    if isinstance(value, (datetime.date, datetime.time)):
        return _string(value.isoformat())
    if isinstance(value, uuid.UUID):
        return _string(str(value))
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        return _encode_dict({field.name: getattr(value, field.name) for field in dataclasses.fields(value)}, default, option, depth)
    if default is not None:
        return _encode(default(value), default, option, depth + 1)
    raise JSONEncodeError(f'Type is not JSON serializable: {kind.__name__}')


def _encode_dict(value, default, option, depth):
    items = [(_key(key, option), item) for key, item in value.items()]
    if option & OPT_SORT_KEYS:
        items.sort(key=lambda pair: pair[0])
    return '{' + ','.join(key + ':' + _encode(item, default, option, depth + 1) for key, item in items) + '}'


def dumps(obj, /, default=None, option=None):
    option = option or 0
    if option & ~_SUPPORTED:
        raise JSONEncodeError('Unsupported option in the VideoQ orjson overlay')
    text = _encode(obj, default, option, 0)
    if option & OPT_APPEND_NEWLINE:
        text += '\n'
    try:
        return text.encode('utf-8', 'strict')
    except UnicodeEncodeError:
        raise JSONEncodeError('str is not valid UTF-8: surrogates not allowed') from None


def _reject_constant(token):
    raise JSONDecodeError(f'Invalid JSON constant {token}', token, 0)


def loads(obj, /):
    if isinstance(obj, (bytes, bytearray, memoryview)):
        try:
            obj = bytes(obj).decode('utf-8')
        except UnicodeDecodeError as error:
            raise JSONDecodeError(str(error), '', 0) from None
    elif not isinstance(obj, str):
        raise JSONDecodeError(f'Input must be bytes, bytearray, memoryview, or str: {type(obj).__name__}', '', 0)
    try:
        return json.loads(obj, parse_constant=_reject_constant)
    except JSONDecodeError:
        raise
    except json.JSONDecodeError as error:
        raise JSONDecodeError(error.msg, error.doc, error.pos) from None
    except RecursionError:
        raise JSONDecodeError('Recursion limit reached', obj, 0) from None
