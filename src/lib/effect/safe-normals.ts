import { ShaderChunk } from 'three'

const UNSAFE_FRAGMENT = 'vec3 normal = normalize( vNormal );'
const SAFE_FRAGMENT = 'vec3 normal = dot( vNormal, vNormal ) > 0.0 ? normalize( vNormal ) : vec3( 0.0, 0.0, 1.0 );'
const UNSAFE_VERTEX = 'vNormal = normalize( transformedNormal );'
const SAFE_VERTEX = 'vNormal = dot( transformedNormal, transformedNormal ) > 0.0 ? normalize( transformedNormal ) : vec3( 0.0, 0.0, 1.0 );'

export const guardDegenerateNormals = (fragment: string): string => fragment.replace(UNSAFE_FRAGMENT, SAFE_FRAGMENT)

export const guardDegenerateVertexNormals = (vertex: string): string => vertex.replace(UNSAFE_VERTEX, SAFE_VERTEX)

ShaderChunk.normal_fragment_begin = guardDegenerateNormals(ShaderChunk.normal_fragment_begin)
ShaderChunk.normal_vertex = guardDegenerateVertexNormals(ShaderChunk.normal_vertex)
