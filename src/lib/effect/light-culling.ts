import { ShaderChunk } from 'three'

const SHADE = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );'
const SHADOWED = '( directLight.visible && receiveShadow )'
const REACH = `
#if defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG )
	#define LIGHT_REACHES( light ) ( light.visible && max( dot( geometryNormal, light.direction ), dot( geometryClearcoatNormal, light.direction ) ) > 0.0 )
#else
	#define LIGHT_REACHES( light ) light.visible
#endif
IncidentLight directLight;`

export const cullUnlitFragments = (source: string): string => {
  if (source.includes('LIGHT_REACHES') || !source.includes(SHADE) || !source.includes('IncidentLight directLight;')) {
    return source
  }
  return source.replace('IncidentLight directLight;', REACH).replaceAll(SHADOWED, '( LIGHT_REACHES( directLight ) && receiveShadow )').replaceAll(SHADE, `if ( LIGHT_REACHES( directLight ) ) { ${SHADE} }`)
}

export const installLightCulling = (): void => {
  ShaderChunk.lights_fragment_begin = cullUnlitFragments(ShaderChunk.lights_fragment_begin)
}

installLightCulling()
