"""The VideoQ orjson overlay must emit what native orjson 3.13.0 emits.

Expected bytes were generated with the native orjson 3.13.0 wheel on 2026-12-30.
check-vllm-runtime.py repeats this comparison against the image's native module.
"""
import importlib.util
import json
from pathlib import Path

import numpy as np
import pytest

SPEC = importlib.util.spec_from_file_location('orjson_overlay', Path(__file__).parents[1] / 'orjson_overlay.py')
orjson = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(orjson)
OPTION = orjson.OPT_NON_STR_KEYS | orjson.OPT_SERIALIZE_NUMPY

# Generated with the native orjson 3.13.0 (cp314 manylinux wheel) on 2026-12-30.
CASES = {
    'embedding_response': (lambda: {'id':'embd-1','object':'list','created':1,'model':'embeddinggemma-2-f9972ac','data':[{'index':i,'object':'embedding','embedding':np.linspace(-1,1,6,dtype=np.float32)*(i+1)} for i in range(2)],'usage':{'prompt_tokens':5,'total_tokens':5,'completion_tokens':0,'prompt_tokens_details':None}},
        b'{"id":"embd-1","object":"list","created":1,"model":"embeddinggemma-2-f9972ac","data":[{"index":0,"object":"embedding","embedding":[-1.0,-0.6,-0.2,0.2,0.6,1.0]},{"index":1,"object":"embedding","embedding":[-2.0,-1.2,-0.4,0.4,1.2,2.0]}],"usage":{"prompt_tokens":5,"total_tokens":5,"completion_tokens":0,"prompt_tokens_details":null}}'),
    'float_edges': (lambda: {'a':1.0,'b':1e-7,'c':float('nan'),'d':float('inf'),'e':1e20,'f':-0.0,'g':0.1+0.2,'h':123456789.125},
        b'{"a":1.0,"b":1e-7,"c":null,"d":null,"e":1e+20,"f":-0.0,"g":0.30000000000000004,"h":123456789.125}'),
    'strings': (lambda: {'d':'é\u2028"\\\n\t\x00','emoji':'\U0001f600'},
        b'{"d":"\xc3\xa9\xe2\x80\xa8\\"\\\\\\n\\t\\u0000","emoji":"\xf0\x9f\x98\x80"}'),
    'nested_arrays': (lambda: [[[[]]],[[1,[2,[3]]]],['s',1,'t',2.5,['u',3]]],
        b'[[[[]]],[[1,[2,[3]]]],["s",1,"t",2.5,["u",3]]]'),
    'non_str_keys': (lambda: {1:2,None:3,1.5:5,False:'x'},
        b'{"1":2,"null":3,"1.5":5,"false":"x"}'),
    'numpy_values': (lambda: [np.array([[0.1,1e-7],[3,np.nan]],dtype=np.float32), np.array([1/3,2.0]), np.arange(6,dtype=np.int64).reshape(2,3), np.array([True,False]), np.float32(0.1), np.float64(1/3), np.int32(-5), np.uint64(2**64-1), np.bool_(True), np.float16(0.333)],
        b'[[[0.1,1e-7],[3.0,null]],[0.3333333333333333,2.0],[[0,1,2],[3,4,5]],[true,false],0.1,0.3333333333333333,-5,18446744073709551615,true,0.3330078]'),
    'integer_bounds': (lambda: [2**64-1,-2**63],
        b'[18446744073709551615,-9223372036854775808]'),
}


@pytest.mark.parametrize('name', sorted(CASES))
def test_dumps_matches_native_orjson_3_13_0(name):
    build, expected = CASES[name]
    assert orjson.dumps(build(), option=OPTION) == expected


def test_out_of_range_integers_raise_type_error_for_vllm_fallback():
    # vLLM create_json_response() falls back to JSONResponse on TypeError.
    for value in (2**64, -2**63 - 1):
        with pytest.raises(TypeError, match='64-bit'):
            orjson.dumps({'x': value}, option=OPTION)
    assert orjson.JSONEncodeError is TypeError


def test_non_str_keys_require_the_option_and_unknown_types_fail():
    with pytest.raises(TypeError):
        orjson.dumps({1: 2})
    with pytest.raises(TypeError):
        orjson.dumps(object())
    with pytest.raises(TypeError):
        orjson.dumps(np.zeros(2), option=0)
    with pytest.raises(TypeError):
        orjson.dumps('\ud800')
    with pytest.raises(TypeError):
        orjson.dumps([], option=orjson.OPT_INDENT_2)


def test_fragment_and_default_and_depth_limit():
    assert orjson.dumps([orjson.Fragment(b'{"x":1}'), orjson.Fragment('2')]) == b'[{"x":1},2]'
    assert orjson.dumps({'v': frozenset()}, default=list) == b'{"v":[]}'
    nested = []
    for _ in range(300):
        nested = [nested]
    with pytest.raises(TypeError, match='Recursion'):
        orjson.dumps(nested)


def test_loads_matches_strict_json_and_rejects_invalid_input():
    for text in (b'{"a":[1,2,{"b":null}]}', '{"é":1}', bytearray(b'[1.5e3]'), memoryview(b'"x"')):
        assert orjson.loads(text) == json.loads(bytes(text) if not isinstance(text, str) else text)
    for bad in (b'NaN', b'[1,]', b'\xff', b'{"a":1', b'Infinity', 1):
        with pytest.raises(orjson.JSONDecodeError):
            orjson.loads(bad)
    assert issubclass(orjson.JSONDecodeError, ValueError)


def test_overlay_identity():
    assert orjson.__version__ == 'videoq-overlay-1'
