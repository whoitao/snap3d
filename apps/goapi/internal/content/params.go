package content

import (
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"strings"
	"unicode/utf8"
)

var (
	uuidPattern        = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
	hexColorPattern    = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
	catalogKeyPattern  = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9._-]*$`)
	projectCodePattern = regexp.MustCompile(`^[a-z][a-z0-9_-]*$`)
	assetTagPattern    = regexp.MustCompile(`^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$`)
	languageCodeSyntax = regexp.MustCompile(`^[a-z]{2}(-[A-Z]{2})?$`)
)

var toneMappings = map[string]bool{
	"ACESFilmic": true, "AgX": true, "Neutral": true, "Linear": true, "Reinhard": true, "Cineon": true,
}

var materialSides = map[string]bool{"front": true, "back": true, "double": true}

var lightKinds = map[string]bool{"ambient": true, "hemisphere": true, "directional": true, "point": true, "spot": true}

var defaultProjectTypeConfig = map[string]any{
	"assetCategories": []any{},
	"materialKeys":    []any{},
	"environmentKeys": []any{},
	"defaultCamera": map[string]any{
		"position": []any{2.4, 1.6, 3.2},
		"target":   []any{0.0, 0.9, 0.0},
		"fov":      35.0,
	},
	"exportDefaults": map[string]any{
		"format": "glb", "includeLights": true, "includeCameras": true, "unitScale": 1.0,
	},
	"sceneLimits": map[string]any{
		"maxNodes": 2000.0, "maxTriangles": 300000.0, "maxShadowLights": 8.0,
	},
}

var defaultMaterialParams = map[string]any{
	"baseColor": "#c9ced6", "metalness": 0.1, "roughness": 0.6, "opacity": 1.0,
	"emissive": "#000000", "emissiveIntensity": 0.0,
	"map": nil, "normalMap": nil, "roughnessMap": nil, "aoMap": nil,
	"metalnessMap": nil, "emissiveMap": nil, "alphaMap": nil,
	"mapRepeat": []any{1.0, 1.0}, "normalScale": []any{1.0, 1.0},
	"flatShading": false, "side": "double", "alphaTest": 0.0,
}

var defaultEnvironmentConfig = map[string]any{
	"background": map[string]any{
		"type": "color", "color": "#0d1420", "from": "#0d1420", "to": "#1c2a3a",
	},
	"exposure": 1.0, "toneMapping": "ACESFilmic", "ground": true, "environmentIntensity": 1.0,
	"lights": []any{
		map[string]any{"kind": "hemisphere", "color": "#ffffff", "intensity": 0.8, "position": []any{0.0, 5.0, 0.0}, "castShadow": false},
		map[string]any{"kind": "directional", "color": "#ffffff", "intensity": 2.4, "position": []any{3.0, 5.0, 4.0}, "castShadow": true},
	},
}

var defaultLightConfig = map[string]any{
	"color": "#ffffff", "intensity": 1.0, "castShadow": false,
	"distance": nil, "angle": nil, "penumbra": nil,
}

func objectValue(raw any, path string) (map[string]any, *BodyError) {
	object, ok := raw.(map[string]any)
	if !ok {
		return nil, pathError(path, "Invalid input: expected object, received "+typeName(raw))
	}
	return object, nil
}

func numberField(object map[string]any, key, path string, min, max float64, defaultValue float64, hasDefault bool) (float64, bool, *BodyError) {
	value, exists := object[key]
	if !exists {
		return defaultValue, hasDefault, nil
	}
	number, ok := value.(json.Number)
	if !ok {
		return 0, false, pathError(path+"."+key, "Invalid input: expected number, received "+typeName(value))
	}
	parsed, err := number.Float64()
	if err != nil || math.IsNaN(parsed) || math.IsInf(parsed, 0) {
		return 0, false, pathError(path+"."+key, "Invalid input: expected number, received NaN")
	}
	if !math.IsInf(min, 0) && parsed < min {
		return 0, false, pathError(path+"."+key, "Too small: expected number to be >="+formatNumber(min))
	}
	if !math.IsInf(max, 0) && parsed > max {
		return 0, false, pathError(path+"."+key, "Too big: expected number to be <="+formatNumber(max))
	}
	return parsed, true, nil
}

func intField(object map[string]any, key, path string, min, max float64, defaultValue int) (int, bool, *BodyError) {
	value, exists := object[key]
	if !exists {
		return defaultValue, false, nil
	}
	number, ok := value.(json.Number)
	if !ok || !isIntegerNumber(number) {
		return 0, false, pathError(path+"."+key, "Invalid input: expected int, received number")
	}
	parsed, err := number.Float64()
	if err != nil {
		return 0, false, pathError(path+"."+key, "Invalid input: expected int, received number")
	}
	if parsed < min {
		return 0, false, pathError(path+"."+key, "Too small: expected number to be >="+formatNumber(min))
	}
	if parsed > max {
		return 0, false, pathError(path+"."+key, "Too big: expected number to be <="+formatNumber(max))
	}
	return int(parsed), true, nil
}

func boolField(object map[string]any, key, path string, defaultValue bool) (bool, bool, *BodyError) {
	value, exists := object[key]
	if !exists {
		return defaultValue, false, nil
	}
	flag, ok := value.(bool)
	if !ok {
		return false, false, pathError(path+"."+key, "Invalid input: expected boolean, received "+typeName(value))
	}
	return flag, true, nil
}

func stringField(object map[string]any, key, path string, trim bool, min, max int, customMin, customMax string) (string, bool, *BodyError) {
	value, exists := object[key]
	if !exists {
		return "", false, nil
	}
	text, ok := value.(string)
	if !ok {
		return "", false, pathError(path+"."+key, "Invalid input: expected string, received "+typeName(value))
	}
	if trim {
		text = strings.TrimSpace(text)
	}
	length := utf8.RuneCountInString(text)
	if length < min {
		message := "Too small: expected string to have >=" + fmt.Sprint(min) + " characters"
		if customMin != "" {
			message = customMin
		}
		return "", false, pathError(path+"."+key, message)
	}
	if length > max {
		message := "Too big: expected string to have <=" + fmt.Sprint(max) + " characters"
		if customMax != "" {
			message = customMax
		}
		return "", false, pathError(path+"."+key, message)
	}
	return text, true, nil
}

func nullableStringField(object map[string]any, key, path string, max int) (*string, bool, *BodyError) {
	value, exists := object[key]
	if !exists {
		return nil, false, nil
	}
	if value == nil {
		return nil, true, nil
	}
	text, ok := value.(string)
	if !ok {
		return nil, false, pathError(path+"."+key, "Invalid input: expected string, received "+typeName(value))
	}
	text = strings.TrimSpace(text)
	if utf8.RuneCountInString(text) > max {
		return nil, false, pathError(path+"."+key, "Too big: expected string to have <="+fmt.Sprint(max)+" characters")
	}
	return &text, true, nil
}

func nullableUUIDField(object map[string]any, key, path string) (*string, bool, *BodyError) {
	value, exists := object[key]
	if !exists {
		return nil, false, nil
	}
	if value == nil {
		return nil, true, nil
	}
	text, ok := value.(string)
	if !ok || !uuidPattern.MatchString(text) {
		return nil, false, pathError(path+"."+key, "Invalid UUID")
	}
	return &text, true, nil
}

func validatedHex(value any, path string) (string, *BodyError) {
	text, ok := value.(string)
	if !ok {
		return "", pathError(path, "Invalid input: expected string, received "+typeName(value))
	}
	text = strings.TrimSpace(text)
	if !hexColorPattern.MatchString(text) {
		return "", pathError(path, "颜色必须是 #RRGGBB 格式")
	}
	return text, nil
}

func catalogKey(value any, path string) (string, *BodyError) {
	text, ok := value.(string)
	if !ok {
		return "", pathError(path, "Invalid input: expected string, received "+typeName(value))
	}
	text = strings.TrimSpace(text)
	if utf8.RuneCountInString(text) < 2 {
		return "", pathError(path, "键至少 2 个字符")
	}
	if utf8.RuneCountInString(text) > 80 {
		return "", pathError(path, "Too big: expected string to have <=80 characters")
	}
	if !catalogKeyPattern.MatchString(text) {
		return "", pathError(path, "键只能包含字母、数字、点、下划线与连字符")
	}
	return text, nil
}

func projectTypeCode(value any, path string) (string, *BodyError) {
	text, ok := value.(string)
	if !ok {
		return "", pathError(path, "Invalid input: expected string, received "+typeName(value))
	}
	text = strings.TrimSpace(text)
	if utf8.RuneCountInString(text) < 2 {
		return "", pathError(path, "代码至少 2 个字符")
	}
	if utf8.RuneCountInString(text) > 40 {
		return "", pathError(path, "Too big: expected string to have <=40 characters")
	}
	if !projectCodePattern.MatchString(text) {
		return "", pathError(path, "代码只能包含小写字母、数字、下划线与连字符")
	}
	return text, nil
}

func languageCode(value any, path string) (string, *BodyError) {
	text, ok := value.(string)
	if !ok {
		return "", pathError(path, "Invalid input: expected string, received "+typeName(value))
	}
	text = strings.TrimSpace(text)
	if utf8.RuneCountInString(text) < 2 {
		return "", pathError(path, "语言代码至少 2 个字符")
	}
	if utf8.RuneCountInString(text) > 15 {
		return "", pathError(path, "语言代码最多 15 个字符")
	}
	if !languageCodeSyntax.MatchString(text) {
		return "", pathError(path, "语言代码需形如 zh-CN")
	}
	return text, nil
}

func isIntegerNumber(number json.Number) bool {
	_, err := number.Int64()
	return err == nil
}

// normalizeMaterialParamsValue 校验材质参数；allowName 为组合节点内嵌材质保留名称字段。
func normalizeMaterialParamsValue(raw any, path string, allowName bool) (json.RawMessage, *BodyError) {
	object, bodyErr := objectValue(raw, path)
	if bodyErr != nil {
		return nil, bodyErr
	}
	allowed := map[string]bool{
		"baseColor": true, "metalness": true, "roughness": true, "opacity": true,
		"emissive": true, "emissiveIntensity": true,
		"map": true, "normalMap": true, "roughnessMap": true, "aoMap": true,
		"metalnessMap": true, "emissiveMap": true, "alphaMap": true,
		"mapRepeat": true, "normalScale": true, "flatShading": true, "side": true,
		"alphaTest": true, "textureTransforms": true,
		"clearcoat": true, "clearcoatRoughness": true, "transmission": true, "thickness": true,
		"ior": true, "sheen": true, "sheenRoughness": true, "sheenColor": true,
		"iridescence": true, "iridescenceIOR": true, "anisotropy": true, "anisotropyRotation": true,
	}
	if allowName {
		allowed["name"] = true
	}
	if unknown := unknownKeys(object, allowed); len(unknown) > 0 {
		return nil, pathError(path, unrecognizedMessage(unknown))
	}

	result := map[string]any{}
	for key, value := range defaultMaterialParams {
		result[key] = value
	}
	if allowName {
		if name, exists, err := stringField(object, "name", path, true, 1, 80, "名称不能为空", ""); err != nil {
			return nil, err
		} else if exists {
			result["name"] = name
		}
	}
	for _, key := range []string{"baseColor", "emissive"} {
		if value, exists := object[key]; exists {
			hex, err := validatedHex(value, path+"."+key)
			if err != nil {
				return nil, err
			}
			result[key] = hex
		}
	}
	rangeSpecs := []struct {
		key      string
		min, max float64
	}{
		{"metalness", 0, 1}, {"roughness", 0, 1}, {"opacity", 0, 1}, {"emissiveIntensity", 0, 20},
		{"alphaTest", 0, 1}, {"clearcoat", 0, 1}, {"clearcoatRoughness", 0, 1},
		{"transmission", 0, 1}, {"thickness", 0, 10}, {"ior", 1, 2.333},
		{"sheen", 0, 1}, {"sheenRoughness", 0, 1}, {"iridescence", 0, 1},
		{"iridescenceIOR", 1, 2.333}, {"anisotropy", 0, 1}, {"anisotropyRotation", -180, 180},
	}
	for _, spec := range rangeSpecs {
		value, exists, err := numberField(object, spec.key, path, spec.min, spec.max, 0, false)
		if err != nil {
			return nil, err
		}
		if exists {
			result[spec.key] = value
		}
	}
	if value, exists := object["sheenColor"]; exists {
		hex, err := validatedHex(value, path+".sheenColor")
		if err != nil {
			return nil, err
		}
		result["sheenColor"] = hex
	}
	for _, key := range []string{"map", "normalMap", "roughnessMap", "aoMap", "metalnessMap", "emissiveMap", "alphaMap"} {
		text, exists, err := nullableStringField(object, key, path, 2048)
		if err != nil {
			return nil, err
		}
		if exists {
			if text == nil {
				result[key] = nil
			} else {
				result[key] = *text
			}
		}
	}
	if value, exists := object["mapRepeat"]; exists {
		values, err := parseNumberTuple(value, 2, path+".mapRepeat")
		if err != nil {
			return nil, err
		}
		if values[0] < 0 || values[1] < 0 {
			return nil, pathError(path+".mapRepeat", "Too small: expected number to be >=0")
		}
		result["mapRepeat"] = []any{values[0], values[1]}
	}
	if value, exists := object["normalScale"]; exists {
		values, err := parseNumberTuple(value, 2, path+".normalScale")
		if err != nil {
			return nil, err
		}
		if values[0] < -10 || values[0] > 10 || values[1] < -10 || values[1] > 10 {
			return nil, pathError(path+".normalScale", "Too big: expected number to be <=10")
		}
		result["normalScale"] = []any{values[0], values[1]}
	}
	if flag, exists, err := boolField(object, "flatShading", path, false); err != nil {
		return nil, err
	} else if exists {
		result["flatShading"] = flag
	}
	if value, exists := object["side"]; exists {
		text, ok := value.(string)
		if !ok || !materialSides[text] {
			return nil, pathError(path+".side", `Invalid option: expected one of "front"|"back"|"double"`)
		}
		result["side"] = text
	}
	if value, exists := object["textureTransforms"]; exists {
		normalized, err := normalizeTextureTransforms(value, path+".textureTransforms")
		if err != nil {
			return nil, err
		}
		result["textureTransforms"] = normalized
	}
	encoded, err := json.Marshal(result)
	if err != nil {
		return nil, newBodyError("参数不合法", nil)
	}
	return encoded, nil
}

func normalizeTextureTransforms(raw any, path string) (map[string]any, *BodyError) {
	object, bodyErr := objectValue(raw, path)
	if bodyErr != nil {
		return nil, bodyErr
	}
	channels := map[string]bool{
		"map": true, "normalMap": true, "roughnessMap": true, "aoMap": true,
		"metalnessMap": true, "emissiveMap": true, "alphaMap": true,
	}
	if unknown := unknownKeys(object, channels); len(unknown) > 0 {
		return nil, pathError(path, unrecognizedMessage(unknown))
	}
	result := map[string]any{}
	for channel := range channels {
		value, exists := object[channel]
		if !exists {
			continue
		}
		transformObject, bodyErr := objectValue(value, path+"."+channel)
		if bodyErr != nil {
			return nil, bodyErr
		}
		if unknown := unknownKeys(transformObject, map[string]bool{"repeat": true, "offset": true, "rotation": true}); len(unknown) > 0 {
			return nil, pathError(path+"."+channel, unrecognizedMessage(unknown))
		}
		transform := map[string]any{"repeat": []any{1.0, 1.0}, "offset": []any{0.0, 0.0}, "rotation": 0.0}
		if value, exists := transformObject["repeat"]; exists {
			values, err := parseNumberTuple(value, 2, path+"."+channel+".repeat")
			if err != nil {
				return nil, err
			}
			if values[0] < 0 || values[0] > 1000 || values[1] < 0 || values[1] > 1000 {
				return nil, pathError(path+"."+channel+".repeat", "Too big: expected number to be <=1000")
			}
			transform["repeat"] = []any{values[0], values[1]}
		}
		if value, exists := transformObject["offset"]; exists {
			values, err := parseNumberTuple(value, 2, path+"."+channel+".offset")
			if err != nil {
				return nil, err
			}
			if values[0] < -100 || values[0] > 100 || values[1] < -100 || values[1] > 100 {
				return nil, pathError(path+"."+channel+".offset", "Too big: expected number to be <=100")
			}
			transform["offset"] = []any{values[0], values[1]}
		}
		if value, exists := transformObject["rotation"]; exists {
			rotation, _, err := numberField(map[string]any{"rotation": value}, "rotation", path+"."+channel, -360, 360, 0, false)
			if err != nil {
				return nil, err
			}
			transform["rotation"] = rotation
		}
		result[channel] = transform
	}
	return result, nil
}

func unknownKeys(object map[string]any, allowed map[string]bool) []string {
	keys := make([]string, 0)
	for key := range object {
		if !allowed[key] {
			keys = append(keys, key)
		}
	}
	return keys
}

// normalizeProjectTypeConfigValue 校验项目类型配置并补全默认值。
func normalizeProjectTypeConfigValue(raw any, path string) (json.RawMessage, *BodyError) {
	object := map[string]any{}
	if raw != nil {
		value, bodyErr := objectValue(raw, path)
		if bodyErr != nil {
			return nil, bodyErr
		}
		object = value
	}
	allowed := map[string]bool{
		"assetCategories": true, "materialKeys": true, "environmentKeys": true,
		"defaultCamera": true, "exportDefaults": true, "sceneLimits": true,
	}
	if unknown := unknownKeys(object, allowed); len(unknown) > 0 {
		return nil, pathError(path, unrecognizedMessage(unknown))
	}
	result := map[string]any{
		"assetCategories": []any{}, "materialKeys": []any{}, "environmentKeys": []any{},
		"defaultCamera": map[string]any{
			"position": []any{2.4, 1.6, 3.2}, "target": []any{0.0, 0.9, 0.0}, "fov": 35.0,
		},
		"exportDefaults": map[string]any{
			"format": "glb", "includeLights": true, "includeCameras": true, "unitScale": 1.0,
		},
		"sceneLimits": map[string]any{
			"maxNodes": 2000.0, "maxTriangles": 300000.0, "maxShadowLights": 8.0,
		},
	}

	if value, exists := object["assetCategories"]; exists {
		array, ok := value.([]any)
		if !ok {
			return nil, pathError(path+".assetCategories", "Invalid input: expected array, received "+typeName(value))
		}
		if len(array) > 24 {
			return nil, pathError(path+".assetCategories", "Too big: expected array to have <=24 items")
		}
		categories := make([]any, 0, len(array))
		for index, item := range array {
			itemPath := fmt.Sprintf("%s.assetCategories.%d", path, index)
			category, bodyErr := objectValue(item, itemPath)
			if bodyErr != nil {
				return nil, bodyErr
			}
			if unknown := unknownKeys(category, map[string]bool{"key": true, "name": true, "translations": true}); len(unknown) > 0 {
				return nil, pathError(itemPath, unrecognizedMessage(unknown))
			}
			key, err := catalogKey(category["key"], itemPath+".key")
			if err != nil {
				return nil, err
			}
			name, _, err := stringField(category, "name", itemPath, true, 1, 40, "分类名称不能为空", "")
			if err != nil {
				return nil, err
			}
			if name == "" {
				return nil, pathError(itemPath+".name", "分类名称不能为空")
			}
			normalized := map[string]any{"key": key, "name": name}
			if value, exists := category["translations"]; exists {
				translations, ok := value.(map[string]any)
				if !ok {
					return nil, pathError(itemPath+".translations", "Invalid input: expected record, received "+typeName(value))
				}
				entries := map[string]any{}
				for locale, text := range translations {
					if _, err := languageCode(locale, itemPath+".translations"); err != nil {
						return nil, err
					}
					label, ok := text.(string)
					label = strings.TrimSpace(label)
					if !ok || label == "" || utf8.RuneCountInString(label) > 40 {
						return nil, pathError(itemPath+".translations."+locale, "Invalid input: expected string")
					}
					entries[locale] = label
				}
				normalized["translations"] = entries
			}
			categories = append(categories, normalized)
		}
		result["assetCategories"] = categories
	}
	for _, field := range []string{"materialKeys", "environmentKeys"} {
		value, exists := object[field]
		if !exists {
			continue
		}
		array, ok := value.([]any)
		if !ok {
			return nil, pathError(path+"."+field, "Invalid input: expected array, received "+typeName(value))
		}
		maximum := 100
		if field == "environmentKeys" {
			maximum = 50
		}
		if len(array) > maximum {
			return nil, pathError(path+"."+field, fmt.Sprintf("Too big: expected array to have <=%d items", maximum))
		}
		keys := make([]any, 0, len(array))
		for index, item := range array {
			key, err := catalogKey(item, fmt.Sprintf("%s.%s.%d", path, field, index))
			if err != nil {
				return nil, err
			}
			keys = append(keys, key)
		}
		result[field] = keys
	}
	if value, exists := object["defaultCamera"]; exists {
		camera, bodyErr := objectValue(value, path+".defaultCamera")
		if bodyErr != nil {
			return nil, bodyErr
		}
		if unknown := unknownKeys(camera, map[string]bool{"position": true, "target": true, "fov": true}); len(unknown) > 0 {
			return nil, pathError(path+".defaultCamera", unrecognizedMessage(unknown))
		}
		normalized := result["defaultCamera"].(map[string]any)
		for _, field := range []string{"position", "target"} {
			if value, exists := camera[field]; exists {
				vector, err := parseNumberTuple(value, 3, path+".defaultCamera."+field)
				if err != nil {
					return nil, err
				}
				normalized[field] = []any{vector[0], vector[1], vector[2]}
			}
		}
		if fov, exists, err := numberField(camera, "fov", path+".defaultCamera", 10, 120, 35, false); err != nil {
			return nil, err
		} else if exists {
			normalized["fov"] = fov
		}
	}
	if value, exists := object["exportDefaults"]; exists {
		defaults, bodyErr := objectValue(value, path+".exportDefaults")
		if bodyErr != nil {
			return nil, bodyErr
		}
		if unknown := unknownKeys(defaults, map[string]bool{"format": true, "includeLights": true, "includeCameras": true, "unitScale": true}); len(unknown) > 0 {
			return nil, pathError(path+".exportDefaults", unrecognizedMessage(unknown))
		}
		normalized := result["exportDefaults"].(map[string]any)
		if value, exists := defaults["format"]; exists {
			text, ok := value.(string)
			if !ok || (text != "glb" && text != "gltf" && text != "obj" && text != "stl") {
				return nil, pathError(path+".exportDefaults.format", `Invalid option: expected one of "glb"|"gltf"|"obj"|"stl"`)
			}
			normalized["format"] = text
		}
		for _, field := range []string{"includeLights", "includeCameras"} {
			if flag, exists, err := boolField(defaults, field, path+".exportDefaults", true); err != nil {
				return nil, err
			} else if exists {
				normalized[field] = flag
			}
		}
		if scale, exists, err := numberField(defaults, "unitScale", path+".exportDefaults", 0, 1000, 1, false); err != nil {
			return nil, err
		} else if exists {
			if scale <= 0 {
				return nil, pathError(path+".exportDefaults.unitScale", "Too small: expected number to be >0")
			}
			normalized["unitScale"] = scale
		}
	}
	if value, exists := object["sceneLimits"]; exists {
		limits, bodyErr := objectValue(value, path+".sceneLimits")
		if bodyErr != nil {
			return nil, bodyErr
		}
		if unknown := unknownKeys(limits, map[string]bool{"maxNodes": true, "maxTriangles": true, "maxShadowLights": true}); len(unknown) > 0 {
			return nil, pathError(path+".sceneLimits", unrecognizedMessage(unknown))
		}
		normalized := result["sceneLimits"].(map[string]any)
		specs := []struct {
			key      string
			min, max float64
			fallback int
		}{{"maxNodes", 1, 2000, 2000}, {"maxTriangles", 1000, 300000, 300000}, {"maxShadowLights", 0, 8, 8}}
		for _, spec := range specs {
			if parsed, exists, err := intField(limits, spec.key, path+".sceneLimits", spec.min, spec.max, spec.fallback); err != nil {
				return nil, err
			} else if exists {
				normalized[spec.key] = float64(parsed)
			}
		}
	}
	encoded, err := json.Marshal(result)
	if err != nil {
		return nil, newBodyError("参数不合法", nil)
	}
	return encoded, nil
}

// normalizeDefaultSceneValue 校验默认场景顶层结构。
func normalizeDefaultSceneValue(raw any, path string) (json.RawMessage, *BodyError) {
	object := map[string]any{}
	if raw != nil {
		value, bodyErr := objectValue(raw, path)
		if bodyErr != nil {
			return nil, bodyErr
		}
		object = value
	}
	if value, exists := object["schemaVersion"]; exists {
		number, ok := value.(json.Number)
		parsed, err := number.Int64()
		if !ok || err != nil || (parsed != 1 && parsed != 2) {
			return nil, pathError(path+".schemaVersion", "defaultScene.schemaVersion 目前支持 1 或 2")
		}
		object["schemaVersion"] = parsed
	}
	encoded, err := json.Marshal(object)
	if err != nil {
		return nil, newBodyError("参数不合法", nil)
	}
	return encoded, nil
}

// normalizeEnvironmentConfigValue 校验环境预设配置并补全默认值。
func normalizeEnvironmentConfigValue(raw any, path string) (json.RawMessage, *BodyError) {
	object, bodyErr := objectValue(raw, path)
	if bodyErr != nil {
		return nil, bodyErr
	}
	allowed := map[string]bool{
		"background": true, "exposure": true, "toneMapping": true, "ground": true,
		"shadows": true, "groundSize": true, "environmentMap": true,
		"environmentIntensity": true, "fog": true, "lights": true,
	}
	if unknown := unknownKeys(object, allowed); len(unknown) > 0 {
		return nil, pathError(path, unrecognizedMessage(unknown))
	}
	result := map[string]any{
		"background": map[string]any{"type": "color", "color": "#0d1420", "from": "#0d1420", "to": "#1c2a3a"},
		"exposure":   1.0, "toneMapping": "ACESFilmic", "ground": true, "environmentIntensity": 1.0,
		"lights": defaultEnvironmentConfig["lights"],
	}
	if value, exists := object["background"]; exists {
		background, bodyErr := objectValue(value, path+".background")
		if bodyErr != nil {
			return nil, bodyErr
		}
		if unknown := unknownKeys(background, map[string]bool{"type": true, "color": true, "from": true, "to": true, "intensity": true}); len(unknown) > 0 {
			return nil, pathError(path+".background", unrecognizedMessage(unknown))
		}
		normalized := result["background"].(map[string]any)
		if value, exists := background["type"]; exists {
			text, ok := value.(string)
			if !ok || (text != "color" && text != "gradient") {
				return nil, pathError(path+".background.type", `Invalid option: expected one of "color"|"gradient"`)
			}
			normalized["type"] = text
		}
		for _, field := range []string{"color", "from", "to"} {
			if value, exists := background[field]; exists {
				hex, err := validatedHex(value, path+".background."+field)
				if err != nil {
					return nil, err
				}
				normalized[field] = hex
			}
		}
		if intensity, exists, err := numberField(background, "intensity", path+".background", 0.1, 4, 0, false); err != nil {
			return nil, err
		} else if exists {
			normalized["intensity"] = intensity
		}
	}
	if exposure, exists, err := numberField(object, "exposure", path, 0.1, 5, 1, false); err != nil {
		return nil, err
	} else if exists {
		result["exposure"] = exposure
	}
	if value, exists := object["toneMapping"]; exists {
		text, ok := value.(string)
		if !ok || !toneMappings[text] {
			return nil, pathError(path+".toneMapping", `Invalid option: expected one of "ACESFilmic"|"AgX"|"Neutral"|"Linear"|"Reinhard"|"Cineon"`)
		}
		result["toneMapping"] = text
	}
	if flag, exists, err := boolField(object, "ground", path, true); err != nil {
		return nil, err
	} else if exists {
		result["ground"] = flag
	}
	if value, exists := object["shadows"]; exists {
		shadows, bodyErr := objectValue(value, path+".shadows")
		if bodyErr != nil {
			return nil, bodyErr
		}
		if unknown := unknownKeys(shadows, map[string]bool{"enabled": true, "mapSize": true}); len(unknown) > 0 {
			return nil, pathError(path+".shadows", unrecognizedMessage(unknown))
		}
		normalized := map[string]any{"enabled": true, "mapSize": 1024.0}
		if flag, exists, err := boolField(shadows, "enabled", path+".shadows", true); err != nil {
			return nil, err
		} else if exists {
			normalized["enabled"] = flag
		}
		if value, exists := shadows["mapSize"]; exists {
			number, ok := value.(json.Number)
			parsed, err := number.Int64()
			if !ok || err != nil || (parsed != 512 && parsed != 1024 && parsed != 2048 && parsed != 4096) {
				return nil, pathError(path+".shadows.mapSize", "Invalid option: expected one of 512|1024|2048|4096")
			}
			normalized["mapSize"] = float64(parsed)
		}
		result["shadows"] = normalized
	}
	if size, exists, err := numberField(object, "groundSize", path, 0, 10000, 0, false); err != nil {
		return nil, err
	} else if exists {
		if size <= 0 {
			return nil, pathError(path+".groundSize", "Too small: expected number to be >0")
		}
		result["groundSize"] = size
	}
	if value, exists := object["environmentMap"]; exists {
		text, set, err := nullableStringField(map[string]any{"environmentMap": value}, "environmentMap", path, 500)
		if err != nil {
			return nil, err
		}
		if set {
			if text == nil {
				result["environmentMap"] = nil
			} else {
				result["environmentMap"] = *text
			}
		}
	}
	if intensity, exists, err := numberField(object, "environmentIntensity", path, 0, 4, 1, false); err != nil {
		return nil, err
	} else if exists {
		result["environmentIntensity"] = intensity
	}
	if value, exists := object["fog"]; exists {
		fog, bodyErr := objectValue(value, path+".fog")
		if bodyErr != nil {
			return nil, bodyErr
		}
		if unknown := unknownKeys(fog, map[string]bool{"enabled": true, "type": true, "color": true, "near": true, "far": true, "density": true}); len(unknown) > 0 {
			return nil, pathError(path+".fog", unrecognizedMessage(unknown))
		}
		normalized := map[string]any{
			"enabled": false, "type": "linear", "color": "#0d1420",
			"near": 10.0, "far": 100.0, "density": 0.02,
		}
		if flag, exists, err := boolField(fog, "enabled", path+".fog", false); err != nil {
			return nil, err
		} else if exists {
			normalized["enabled"] = flag
		}
		if value, exists := fog["type"]; exists {
			text, ok := value.(string)
			if !ok || (text != "linear" && text != "exponential") {
				return nil, pathError(path+".fog.type", `Invalid option: expected one of "linear"|"exponential"`)
			}
			normalized["type"] = text
		}
		if value, exists := fog["color"]; exists {
			hex, err := validatedHex(value, path+".fog.color")
			if err != nil {
				return nil, err
			}
			normalized["color"] = hex
		}
		specs := []struct {
			key      string
			min, max float64
			fallback float64
		}{{"near", 0, math.Inf(1), 10}, {"far", 0, math.Inf(1), 100}, {"density", 0, 1, 0.02}}
		for _, spec := range specs {
			if parsed, exists, err := numberField(fog, spec.key, path+".fog", spec.min, spec.max, spec.fallback, false); err != nil {
				return nil, err
			} else if exists {
				if spec.key == "far" && parsed <= 0 {
					return nil, pathError(path+".fog.far", "Too small: expected number to be >0")
				}
				normalized[spec.key] = parsed
			}
		}
		result["fog"] = normalized
	}
	if value, exists := object["lights"]; exists {
		array, ok := value.([]any)
		if !ok {
			return nil, pathError(path+".lights", "Invalid input: expected array, received "+typeName(value))
		}
		if len(array) == 0 {
			return nil, pathError(path+".lights", "至少需要 1 盏灯")
		}
		if len(array) > 12 {
			return nil, pathError(path+".lights", "Too big: expected array to have <=12 items")
		}
		lights := make([]any, 0, len(array))
		for index, item := range array {
			itemPath := fmt.Sprintf("%s.lights.%d", path, index)
			light, bodyErr := objectValue(item, itemPath)
			if bodyErr != nil {
				return nil, bodyErr
			}
			if unknown := unknownKeys(light, map[string]bool{"kind": true, "color": true, "intensity": true, "position": true, "castShadow": true}); len(unknown) > 0 {
				return nil, pathError(itemPath, unrecognizedMessage(unknown))
			}
			kind, _ := light["kind"].(string)
			if !lightKinds[kind] {
				return nil, pathError(itemPath+".kind", `Invalid option: expected one of "ambient"|"hemisphere"|"directional"|"point"|"spot"`)
			}
			color := "#ffffff"
			if value, exists := light["color"]; exists {
				hex, err := validatedHex(value, itemPath+".color")
				if err != nil {
					return nil, err
				}
				color = hex
			}
			intensity, _, err := numberField(light, "intensity", itemPath, 0, 50, 1, false)
			if err != nil {
				return nil, err
			}
			position := []any{3.0, 5.0, 4.0}
			if value, exists := light["position"]; exists {
				vector, err := parseNumberTuple(value, 3, itemPath+".position")
				if err != nil {
					return nil, err
				}
				position = []any{vector[0], vector[1], vector[2]}
			}
			castShadow, _, err := boolField(light, "castShadow", itemPath, false)
			if err != nil {
				return nil, err
			}
			lights = append(lights, map[string]any{
				"kind": kind, "color": color, "intensity": intensity,
				"position": position, "castShadow": castShadow,
			})
		}
		result["lights"] = lights
	}
	encoded, err := json.Marshal(result)
	if err != nil {
		return nil, newBodyError("参数不合法", nil)
	}
	return encoded, nil
}

// normalizeLightConfigValue 校验灯光配置并补全默认值。
func normalizeLightConfigValue(raw any, path string) (json.RawMessage, *BodyError) {
	object, bodyErr := objectValue(raw, path)
	if bodyErr != nil {
		return nil, bodyErr
	}
	if unknown := unknownKeys(object, map[string]bool{"color": true, "intensity": true, "castShadow": true, "distance": true, "angle": true, "penumbra": true}); len(unknown) > 0 {
		return nil, pathError(path, unrecognizedMessage(unknown))
	}
	result := map[string]any{"color": "#ffffff", "intensity": 1.0, "castShadow": false, "distance": nil, "angle": nil, "penumbra": nil}
	if value, exists := object["color"]; exists {
		hex, err := validatedHex(value, path+".color")
		if err != nil {
			return nil, err
		}
		result["color"] = hex
	}
	if intensity, exists, err := numberField(object, "intensity", path, 0, 50, 1, false); err != nil {
		return nil, err
	} else if exists {
		result["intensity"] = intensity
	}
	if flag, exists, err := boolField(object, "castShadow", path, false); err != nil {
		return nil, err
	} else if exists {
		result["castShadow"] = flag
	}
	nullableRanges := []struct {
		key      string
		min, max float64
	}{{"distance", 0.1, 1000}, {"angle", 0.01, math.Pi / 2}, {"penumbra", 0, 1}}
	for _, spec := range nullableRanges {
		value, exists := object[spec.key]
		if !exists {
			continue
		}
		if value == nil {
			result[spec.key] = nil
			continue
		}
		number, ok := value.(json.Number)
		if !ok {
			return nil, pathError(path+"."+spec.key, "Invalid input: expected number, received "+typeName(value))
		}
		parsed, err := number.Float64()
		if err != nil || math.IsNaN(parsed) || math.IsInf(parsed, 0) {
			return nil, pathError(path+"."+spec.key, "Invalid input: expected number, received NaN")
		}
		if parsed < spec.min {
			return nil, pathError(path+"."+spec.key, "Too small: expected number to be >="+formatNumber(spec.min))
		}
		if parsed > spec.max {
			return nil, pathError(path+"."+spec.key, "Too big: expected number to be <="+formatNumber(spec.max))
		}
		result[spec.key] = parsed
	}
	encoded, err := json.Marshal(result)
	if err != nil {
		return nil, newBodyError("参数不合法", nil)
	}
	return encoded, nil
}
