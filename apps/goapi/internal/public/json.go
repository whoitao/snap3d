package public

import (
	"bytes"
	"encoding/json"
	"time"
)

const (
	defaultProjectTypeConfig  = `{"assetCategories":[],"materialKeys":[],"environmentKeys":[],"defaultCamera":{"position":[2.4,1.6,3.2],"target":[0,0.9,0],"fov":35},"exportDefaults":{"format":"glb","includeLights":true,"includeCameras":true,"unitScale":1},"sceneLimits":{"maxNodes":1000,"maxTriangles":300000,"maxShadowLights":8}}`
	defaultMaterialParams     = `{"baseColor":"#c9ced6","metalness":0.1,"roughness":0.6,"opacity":1,"emissive":"#000000","emissiveIntensity":0,"map":null,"normalMap":null,"roughnessMap":null,"aoMap":null,"metalnessMap":null,"emissiveMap":null,"alphaMap":null,"mapRepeat":[1,1],"normalScale":[1,1],"flatShading":false,"side":"double","alphaTest":0}`
	defaultEnvironmentConfig  = `{"background":{"type":"color","color":"#0d1420","from":"#0d1420","to":"#1c2a3a"},"exposure":1,"toneMapping":"ACESFilmic","ground":true,"environmentIntensity":1,"lights":[{"kind":"hemisphere","color":"#ffffff","intensity":0.8,"position":[0,5,0],"castShadow":false},{"kind":"directional","color":"#ffffff","intensity":2.4,"position":[3,5,4],"castShadow":true}]}`
	defaultGeometry           = `{"kind":"primitive","shape":"box","params":{"width":1,"height":1,"depth":1}}`
	defaultAssetModelManifest = `{"format":"glb","triangleCount":0,"vertexCount":0,"meshCount":0,"nodes":[]}`
)

var defaultLightConfigs = map[string]string{
	"ambient":     `{"color":"#ffffff","intensity":0.6,"castShadow":false,"distance":null,"angle":null,"penumbra":null}`,
	"hemisphere":  `{"color":"#ffffff","intensity":0.8,"castShadow":false,"distance":null,"angle":null,"penumbra":null}`,
	"directional": `{"color":"#ffffff","intensity":2.4,"castShadow":true,"distance":null,"angle":null,"penumbra":null}`,
	"point":       `{"color":"#ffd7a8","intensity":4,"castShadow":true,"distance":20,"angle":null,"penumbra":null}`,
	"spot":        `{"color":"#ffffff","intensity":5,"castShadow":true,"distance":20,"angle":0.4487989505128276,"penumbra":0.35}`,
}

var defaultPrimitiveParams = map[string]string{
	"box":           `{"width":1,"height":1,"depth":1}`,
	"wedge":         `{"width":1,"height":1,"depth":1,"uvRotation":0}`,
	"sphere":        `{"radius":0.5,"widthSegments":32,"heightSegments":16}`,
	"cylinder":      `{"radiusTop":0.5,"radiusBottom":0.5,"height":1,"radialSegments":32}`,
	"cone":          `{"radius":0.5,"height":1,"arcAngle":360,"radialSegments":32}`,
	"torus":         `{"radius":0.5,"tube":0.2,"radialSegments":16,"tubularSegments":64}`,
	"plane":         `{"width":1,"height":1}`,
	"capsule":       `{"radius":0.3,"length":0.6,"capSegments":8,"radialSegments":16}`,
	"roundedBox":    `{"width":1,"height":1,"depth":1,"radius":0.08,"segments":4}`,
	"trapezoidWall": `{"width":4,"leftAngle":75,"rightAngle":75,"height":2.5,"depth":0.2,"uvRotation":0}`,
	"cylinderWall":  `{"radius":2.5,"height":2.5,"thickness":0.2,"arcAngle":360,"archSegments":16}`,
	"dome":          `{"radius":2.5,"height":1.5,"thickness":0.12,"topRadius":0,"arcAngle":360,"radialSegments":64}`,
}

func normalizeProjectTypeConfig(raw json.RawMessage) json.RawMessage {
	return mergeDefaults(raw, defaultProjectTypeConfig)
}

func normalizeDefaultScene(raw json.RawMessage) json.RawMessage {
	var value map[string]any
	if decodeJSON(raw, &value) != nil || value == nil {
		return json.RawMessage(`{}`)
	}
	if version, ok := value["schemaVersion"]; ok {
		number, ok := version.(json.Number)
		parsed, err := number.Float64()
		if !ok || err != nil || (parsed != 1 && parsed != 2) {
			return json.RawMessage(`{}`)
		}
	}
	return raw
}

func normalizeMaterialParams(raw json.RawMessage) json.RawMessage {
	return mergeDefaults(raw, defaultMaterialParams)
}

func normalizeEnvironmentConfig(raw json.RawMessage) json.RawMessage {
	return mergeDefaults(raw, defaultEnvironmentConfig)
}

func normalizeLightConfig(raw json.RawMessage, kind string) json.RawMessage {
	defaults, ok := defaultLightConfigs[kind]
	if !ok {
		defaults = defaultLightConfigs["ambient"]
	}
	return mergeDefaults(raw, defaults)
}

func normalizeGeometry(raw json.RawMessage) json.RawMessage {
	var value map[string]any
	if decodeJSON(raw, &value) != nil || value == nil {
		return json.RawMessage(defaultGeometry)
	}
	kind, _ := value["kind"].(string)
	shape, _ := value["shape"].(string)
	if kind == "" {
		if _, ok := defaultPrimitiveParams[shape]; ok {
			kind = "primitive"
			value["kind"] = kind
		}
	}
	if kind != "primitive" && kind != "procedural" && kind != "composite" {
		return json.RawMessage(defaultGeometry)
	}
	if kind != "primitive" {
		return raw
	}

	defaults, ok := defaultPrimitiveParams[shape]
	if !ok {
		return json.RawMessage(defaultGeometry)
	}
	params, ok := value["params"]
	if !ok {
		return json.RawMessage(defaultGeometry)
	}
	encodedParams, err := json.Marshal(params)
	if err != nil {
		return json.RawMessage(defaultGeometry)
	}
	var paramsObject map[string]any
	if decodeJSON(encodedParams, &paramsObject) != nil || paramsObject == nil {
		return json.RawMessage(defaultGeometry)
	}
	value["params"] = mergeDefaults(encodedParams, defaults)
	encoded, err := json.Marshal(value)
	if err != nil {
		return json.RawMessage(defaultGeometry)
	}
	return encoded
}

func normalizeVariantParams(raw json.RawMessage) json.RawMessage {
	var value map[string]any
	if decodeJSON(raw, &value) != nil || value == nil {
		return json.RawMessage(`{}`)
	}
	return raw
}

func normalizeAssetModelManifest(raw json.RawMessage) json.RawMessage {
	var value map[string]json.RawMessage
	if decodeJSON(raw, &value) != nil || value == nil {
		return json.RawMessage(defaultAssetModelManifest)
	}
	for _, key := range []string{"format", "triangleCount", "vertexCount", "meshCount", "nodes"} {
		if _, ok := value[key]; !ok {
			return json.RawMessage(defaultAssetModelManifest)
		}
	}
	return raw
}

func rawObject(raw json.RawMessage) json.RawMessage {
	var value map[string]any
	if decodeJSON(raw, &value) != nil || value == nil {
		return json.RawMessage(`{}`)
	}
	return raw
}

// mergeDefaults 处理 Zod 对“缺失字段”的默认值；已有有效字段保持原样。
func mergeDefaults(raw json.RawMessage, defaults string) json.RawMessage {
	var value any
	if decodeJSON(raw, &value) != nil {
		return json.RawMessage(defaults)
	}
	var defaultValue any
	if decodeJSON(json.RawMessage(defaults), &defaultValue) != nil {
		return json.RawMessage(defaults)
	}
	object, ok := value.(map[string]any)
	if !ok {
		return json.RawMessage(defaults)
	}
	merged, ok := applyDefaults(object, defaultValue).(map[string]any)
	if !ok {
		return json.RawMessage(defaults)
	}
	encoded, err := json.Marshal(merged)
	if err != nil {
		return json.RawMessage(defaults)
	}
	return encoded
}

func applyDefaults(value any, defaults any) any {
	object, ok := value.(map[string]any)
	if !ok {
		return value
	}
	defaultObject, ok := defaults.(map[string]any)
	if !ok {
		return value
	}
	for key, defaultValue := range defaultObject {
		current, exists := object[key]
		if !exists {
			object[key] = defaultValue
			continue
		}
		object[key] = applyDefaults(current, defaultValue)
	}
	return object
}

func decodeJSON(data []byte, target any) error {
	if len(data) == 0 {
		return &json.SyntaxError{}
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	return decoder.Decode(target)
}

func isoTime(value time.Time) string {
	return value.UTC().Format("2006-01-02T15:04:05.000Z")
}

func isoTimePtr(value *time.Time) *string {
	if value == nil {
		return nil
	}
	formatted := isoTime(*value)
	return &formatted
}
